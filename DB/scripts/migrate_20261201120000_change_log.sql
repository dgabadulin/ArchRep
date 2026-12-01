-- Аудит изменений (issue #77): журнал write-путей ядра.
-- Гибрид: BFF/withTransaction задают app.audit_*; row-триггеры пишут ar_change_log.
-- DDL не аудируется: история схемы — git + ar_schema_info.
-- Идемпотентно. После применения: перезапуск backend (bootstrap прав).

CREATE TABLE IF NOT EXISTS archrep.ar_change_log (
  id bigserial PRIMARY KEY,
  changed_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id bigint NULL,
  actor_login text NULL,
  actor_display_name text NULL,
  db_user text NOT NULL DEFAULT session_user,
  request_id uuid NULL,
  transaction_id uuid NULL,
  entity_type text NOT NULL,
  entity_id bigint NULL,
  entity_key jsonb NOT NULL DEFAULT '{}'::jsonb,
  entity_code text NULL,
  action text NOT NULL,
  source text NOT NULL,
  before jsonb NULL,
  after jsonb NULL,
  changed_fields text[] NOT NULL DEFAULT ARRAY[]::text[],
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  restorable boolean NOT NULL DEFAULT true,
  CONSTRAINT ar_change_log_action_chk CHECK (action IN ('insert', 'update', 'delete')),
  CONSTRAINT ar_change_log_source_chk CHECK (length(source) > 0)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ar_change_log_actor_fk'
  ) THEN
    ALTER TABLE archrep.ar_change_log
      ADD CONSTRAINT ar_change_log_actor_fk
      FOREIGN KEY (actor_user_id) REFERENCES archrep.ar_app_users(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS ar_change_log_changed_at_idx
  ON archrep.ar_change_log (changed_at DESC);
CREATE INDEX IF NOT EXISTS ar_change_log_entity_idx
  ON archrep.ar_change_log (entity_type, entity_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS ar_change_log_actor_idx
  ON archrep.ar_change_log (actor_user_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS ar_change_log_transaction_idx
  ON archrep.ar_change_log (transaction_id);
CREATE INDEX IF NOT EXISTS ar_change_log_source_idx
  ON archrep.ar_change_log (source, changed_at DESC);
CREATE INDEX IF NOT EXISTS ar_change_log_code_idx
  ON archrep.ar_change_log (entity_code);

COMMENT ON TABLE archrep.ar_change_log IS
  'Аудит изменений: append-only журнал write-путей (issue #77)';
COMMENT ON COLUMN archrep.ar_change_log.before IS
  'Для update — только изменённые поля (before), для delete — полная строка';
COMMENT ON COLUMN archrep.ar_change_log.after IS
  'Для update — только изменённые поля (after), для insert — полная строка';
COMMENT ON COLUMN archrep.ar_change_log.changed_fields IS
  'Список изменённых колонок (для update), пустой для delete/insert без полей';
COMMENT ON COLUMN archrep.ar_change_log.source IS
  'ui|bulk|import|adr|job|service_operation|migration|manual|bootstrap|direct_sql';

-- Контекст для ручных SQL/DBeaver и data-миграций.
-- ВАЖНО: вызывать внутри транзакции (set_config(..., true) живёт до COMMIT).
CREATE OR REPLACE FUNCTION archrep.set_audit_context(
  p_source text,
  p_actor_id bigint DEFAULT NULL,
  p_actor_login text DEFAULT NULL,
  p_context jsonb DEFAULT '{}'::jsonb,
  p_request_id text DEFAULT NULL,
  p_transaction_id text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM set_config('app.audit_source', COALESCE(NULLIF(p_source, ''), 'direct_sql'), true);
  PERFORM set_config('app.audit_actor_id', COALESCE(p_actor_id::text, ''), true);
  PERFORM set_config('app.audit_actor_login', COALESCE(p_actor_login, ''), true);
  PERFORM set_config('app.audit_request_id', COALESCE(p_request_id, ''), true);
  PERFORM set_config('app.audit_transaction_id', COALESCE(p_transaction_id, ''), true);
  PERFORM set_config('app.audit_context', COALESCE(p_context, '{}'::jsonb)::text, true);
  PERFORM set_config('app.audit_enabled', 'on', true);
END;
$$;

-- Единственный писатель журнала: row-триггер на всех archrep-таблицах.
-- Аргументы триггера: TG_ARGV[0] — PK-колонки через запятую, TG_ARGV[1] — code-колонка.
CREATE OR REPLACE FUNCTION archrep.audit_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = archrep, pg_temp
AS $$
DECLARE
  v_enabled text := current_setting('app.audit_enabled', true);
  v_source text;
  v_actor_raw text;
  v_actor_id bigint;
  v_actor_login text;
  v_actor_display text;
  v_request_raw text;
  v_tx_raw text;
  v_request_id uuid;
  v_transaction_id uuid;
  v_context_raw text;
  v_context jsonb := '{}'::jsonb;
  v_pk_cols text[] := string_to_array(NULLIF(TG_ARGV[0], ''), ',');
  v_code_col text := NULLIF(TG_ARGV[1], '');
  v_table text := TG_TABLE_NAME;
  v_before jsonb;
  v_after jsonb;
  v_before_changed jsonb := '{}'::jsonb;
  v_after_changed jsonb := '{}'::jsonb;
  v_changed text[] := ARRAY[]::text[];
  v_key text;
  v_old_val jsonb;
  v_new_val jsonb;
  v_entity_key jsonb := '{}'::jsonb;
  v_entity_id bigint;
  v_entity_code text;
  v_restorable boolean := true;
BEGIN
  IF lower(COALESCE(v_enabled, 'on')) IN ('off', 'false', '0') THEN
    RETURN NULL;
  END IF;

  v_source := COALESCE(NULLIF(current_setting('app.audit_source', true), ''), 'direct_sql');
  v_actor_raw := NULLIF(current_setting('app.audit_actor_id', true), '');
  IF v_actor_raw ~ '^[0-9]+$' THEN
    v_actor_id := v_actor_raw::bigint;
  END IF;
  v_actor_login := NULLIF(current_setting('app.audit_actor_login', true), '');
  v_actor_display := NULLIF(current_setting('app.audit_actor_display', true), '');
  v_request_raw := NULLIF(current_setting('app.audit_request_id', true), '');
  v_tx_raw := NULLIF(current_setting('app.audit_transaction_id', true), '');
  IF v_request_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_request_id := v_request_raw::uuid;
  END IF;
  IF v_tx_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_transaction_id := v_tx_raw::uuid;
  END IF;
  v_context_raw := NULLIF(current_setting('app.audit_context', true), '');
  IF v_context_raw IS NOT NULL THEN
    BEGIN
      v_context := v_context_raw::jsonb;
    EXCEPTION WHEN others THEN
      v_context := jsonb_build_object('raw_context', v_context_raw);
    END;
  END IF;

  IF v_source = 'direct_sql' THEN
    v_context := v_context || jsonb_build_object('db_user', session_user);
    IF v_actor_login IS NULL THEN
      v_actor_login := session_user;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_before := to_jsonb(OLD);
  ELSIF TG_OP = 'INSERT' THEN
    v_after := to_jsonb(NEW);
  ELSE
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
  END IF;

  -- Секреты маскируются после вычисления diff, чтобы факт изменения не терялся.

  IF v_pk_cols IS NOT NULL THEN
    FOREACH v_key IN ARRAY v_pk_cols LOOP
      IF v_key <> '' THEN
        v_entity_key := v_entity_key || jsonb_build_object(
          v_key,
          COALESCE(v_after -> v_key, v_before -> v_key)
        );
      END IF;
    END LOOP;
  END IF;

  IF (v_entity_key ->> 'id') ~ '^[0-9]+$' THEN
    v_entity_id := (v_entity_key ->> 'id')::bigint;
  END IF;

  IF v_code_col IS NOT NULL THEN
    v_entity_code := COALESCE(v_after ->> v_code_col, v_before ->> v_code_col);
  END IF;
  IF v_entity_code IS NULL THEN
    v_entity_code := COALESCE(
      v_after ->> 'code', v_after ->> 'name', v_after ->> 'display_name',
      v_after ->> 'short_name', v_after ->> 'task_name', v_after ->> 'login',
      v_before ->> 'code', v_before ->> 'name', v_before ->> 'display_name',
      v_before ->> 'short_name', v_before ->> 'task_name', v_before ->> 'login'
    );
  END IF;
  IF v_entity_code IS NULL THEN
    v_entity_code := v_entity_id::text;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    FOR v_key IN SELECT jsonb_object_keys(v_after) LOOP
      IF v_key IN ('created_at', 'updated_at') THEN
        CONTINUE;
      END IF;
      v_old_val := v_before -> v_key;
      v_new_val := v_after -> v_key;
      IF v_old_val IS DISTINCT FROM v_new_val THEN
        v_changed := array_append(v_changed, v_key);
        v_before_changed := jsonb_set(v_before_changed, ARRAY[v_key], COALESCE(v_old_val, 'null'::jsonb), true);
        v_after_changed := jsonb_set(v_after_changed, ARRAY[v_key], COALESCE(v_new_val, 'null'::jsonb), true);
      END IF;
    END LOOP;
    IF cardinality(v_changed) = 0 THEN
      RETURN NULL;
    END IF;
    v_before := v_before_changed;
    v_after := v_after_changed;
  ELSE
    v_changed := ARRAY(
      SELECT jsonb_object_keys(COALESCE(v_after, v_before))
      WHERE jsonb_object_keys(COALESCE(v_after, v_before)) NOT IN ('created_at', 'updated_at')
    );
  END IF;

  IF v_table = 'ar_app_users' THEN
    v_before := v_before - 'password_hash' - 'password_salt' - 'password';
    v_after := v_after - 'password_hash' - 'password_salt' - 'password';
    v_restorable := false;
  ELSIF v_table = 'ar_settings_parameters' THEN
    IF COALESCE((v_before->>'is_secret')::boolean, false) THEN
      v_before := jsonb_set(v_before, '{value}', '"[redacted]"'::jsonb);
    END IF;
    IF COALESCE((v_after->>'is_secret')::boolean, false) THEN
      v_after := jsonb_set(v_after, '{value}', '"[redacted]"'::jsonb);
    END IF;
    v_restorable := false;
  ELSIF v_table = 'ar_ai_messages' THEN
    v_before := v_before - 'content' - 'payload';
    v_after := v_after - 'content' - 'payload';
    v_restorable := false;
  END IF;

  INSERT INTO archrep.ar_change_log (
    actor_user_id, actor_login, actor_display_name, db_user,
    request_id, transaction_id, entity_type, entity_id, entity_key, entity_code,
    action, source, before, after, changed_fields, context, restorable
  ) VALUES (
    v_actor_id, v_actor_login, v_actor_display, session_user,
    v_request_id, v_transaction_id, v_table, v_entity_id, v_entity_key, v_entity_code,
    lower(TG_OP), v_source, v_before, v_after, v_changed, v_context, v_restorable
  );

  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION archrep.audit_row() IS
  'Row-триггер аудита: before/after, actor/source/context; единственный писатель ar_change_log';

-- Устанавливаем row-триггер на все базовые таблицы archrep.
-- Исключения: сам журнал и маркер версии схемы.
-- Новые таблицы должны добавляться отдельной миграцией (см. docs/github-issue-drafts/dev-changes-audit.md).
DO $$
DECLARE
  t record;
  pk_cols text;
  code_col text;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'archrep'
      AND c.relkind IN ('r', 'p')
      AND c.relname NOT IN ('ar_change_log', 'ar_schema_info')
    ORDER BY c.relname
  LOOP
    SELECT string_agg(a.attname, ',' ORDER BY array_position(string_to_array(i.indkey::text, ' ')::int2[], a.attnum))
      INTO pk_cols
    FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(string_to_array(i.indkey::text, ' ')::int2[])
    WHERE i.indrelid = format('archrep.%I', t.relname)::regclass
      AND i.indisprimary
      AND NOT a.attisdropped;

    SELECT column_name
      INTO code_col
    FROM information_schema.columns
    WHERE table_schema = 'archrep'
      AND table_name = t.relname
      AND column_name IN ('code', 'name', 'display_name', 'short_name', 'login', 'task_name')
    ORDER BY array_position(
      ARRAY['code', 'name', 'display_name', 'short_name', 'login', 'task_name']::text[],
      column_name
    )
    LIMIT 1;

    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_row ON archrep.%I', t.relname);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_row AFTER INSERT OR UPDATE OR DELETE ON archrep.%I '
      'FOR EACH ROW EXECUTE FUNCTION archrep.audit_row(%L, %L)',
      t.relname, COALESCE(pk_cols, ''), COALESCE(code_col, '')
    );
  END LOOP;
END $$;

-- Версия схемы (issue #77): этот скрипт — последняя применённая миграция.
INSERT INTO archrep.ar_schema_info (code, version, applied_at, applied_by)
VALUES ('core', '20261201120000', now(), current_user)
ON CONFLICT (code) DO UPDATE
  SET version = EXCLUDED.version,
      applied_at = now(),
      applied_by = EXCLUDED.applied_by
  WHERE archrep.ar_schema_info.version < EXCLUDED.version;

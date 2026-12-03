-- Непрерывность ИС (issue #156): справочник «Критичность ИС» и целевые показатели
-- восстановления в карточке системы — RTO/RPO/SLA, резервное копирование, последствия простоя.
-- Поля — атрибуты ИС, а не сущности/связи метамодели: версия «Метамодель ИСАР» не выпускается
-- (как в issue #129/#130).
-- Идемпотентно. После применения: перезапуск backend (запросы систем читают новые колонки).

-- 1. Справочник «Критичность ИС»
CREATE TABLE IF NOT EXISTS archrep.ar_system_criticalities (
    id bigserial NOT NULL,
    code varchar(64) NOT NULL,
    name varchar(255) NOT NULL,
    description text,
    sort_order integer NOT NULL DEFAULT 100,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ar_system_criticalities_pk PRIMARY KEY (id),
    CONSTRAINT ar_system_criticalities_code_uq UNIQUE (code),
    CONSTRAINT ar_system_criticalities_name_uq UNIQUE (name)
);

COMMENT ON TABLE archrep.ar_system_criticalities IS
  'Справочник «Критичность ИС» (Mission critical / Business critical / Business operational / Office productivity), issue #156';
COMMENT ON COLUMN archrep.ar_system_criticalities.code IS
  'Технический код класса критичности (устойчив к переименованию), уникален';
COMMENT ON COLUMN archrep.ar_system_criticalities.name IS
  'Наименование класса критичности для UI, уникально';
COMMENT ON COLUMN archrep.ar_system_criticalities.description IS
  'Пояснение: какие системы попадают в класс критичности';
COMMENT ON COLUMN archrep.ar_system_criticalities.sort_order IS
  'Порядок вывода: меньше — критичнее (10 = Mission critical … 40 = Office productivity)';

-- Предзаполнение: код — ключ идемпотентности, повторное применение не перезаписывает
-- пользовательские правки наименований и описаний.
INSERT INTO archrep.ar_system_criticalities (code, name, description, sort_order)
VALUES
    ('mission_critical', 'Mission critical', 'Критичность для бизнеса: остановка недопустима, последствия катастрофичны', 10),
    ('business_critical', 'Business critical', 'Критичность для бизнеса: остановка останавливает ключевые процессы', 20),
    ('business_operational', 'Business operational', 'Критичность для бизнеса: остановка заметно снижает операционную эффективность', 30),
    ('office_productivity', 'Office productivity', 'Критичность для бизнеса: остановка влияет на продуктивность сотрудников', 40)
ON CONFLICT (code) DO NOTHING;

-- 2. Поля непрерывности в карточке ИС (все — необязательные)
ALTER TABLE archrep.ar_systems
  ADD COLUMN IF NOT EXISTS ar_system_criticalities_id bigint NULL
    REFERENCES archrep.ar_system_criticalities (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS rto_hours numeric(6, 2) NULL,
  ADD COLUMN IF NOT EXISTS rpo_hours numeric(6, 2) NULL,
  ADD COLUMN IF NOT EXISTS sla_availability_pct numeric(5, 2) NULL,
  ADD COLUMN IF NOT EXISTS backup_configured boolean NULL,
  ADD COLUMN IF NOT EXISTS last_restore_test_date date NULL,
  ADD COLUMN IF NOT EXISTS downtime_consequences text NULL;

COMMENT ON COLUMN archrep.ar_systems.ar_system_criticalities_id IS
  'Критичность для бизнеса (справочник «Критичность ИС»); удаление используемого класса запрещено (RESTRICT)';
COMMENT ON COLUMN archrep.ar_systems.rto_hours IS
  'Допустимое время восстановления (RTO), часы; десятичное — допускаются доли часа';
COMMENT ON COLUMN archrep.ar_systems.rpo_hours IS
  'Допустимая потеря данных (RPO), часы; десятичное — допускаются доли часа';
COMMENT ON COLUMN archrep.ar_systems.sla_availability_pct IS
  'Доступность по SLA, % (0…100, два знака после запятой)';
COMMENT ON COLUMN archrep.ar_systems.backup_configured IS
  'Резервное копирование настроено: true — да, false — нет, NULL — не заполнено';
COMMENT ON COLUMN archrep.ar_systems.last_restore_test_date IS
  'Дата последнего теста восстановления из резервной копии';
COMMENT ON COLUMN archrep.ar_systems.downtime_consequences IS
  'Последствия простоя ИС (многострочный текст)';

-- Проверки диапазонов: DDL-ограничения не поддерживают IF NOT EXISTS — проверяем каталог.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'archrep.ar_systems'::regclass AND conname = 'ar_systems_rto_hours_chk'
  ) THEN
    ALTER TABLE archrep.ar_systems
      ADD CONSTRAINT ar_systems_rto_hours_chk CHECK (rto_hours IS NULL OR rto_hours >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'archrep.ar_systems'::regclass AND conname = 'ar_systems_rpo_hours_chk'
  ) THEN
    ALTER TABLE archrep.ar_systems
      ADD CONSTRAINT ar_systems_rpo_hours_chk CHECK (rpo_hours IS NULL OR rpo_hours >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'archrep.ar_systems'::regclass AND conname = 'ar_systems_sla_availability_pct_chk'
  ) THEN
    ALTER TABLE archrep.ar_systems
      ADD CONSTRAINT ar_systems_sla_availability_pct_chk
      CHECK (sla_availability_pct IS NULL OR (sla_availability_pct >= 0 AND sla_availability_pct <= 100));
  END IF;
END $$;

-- 3. Аудит (issue #77): триггеры журнала создавались разово по существующим таблицам,
-- новая таблица справочника получает trg_audit_row здесь же. Если журнал не установлен
-- (БД без миграции 20261201120000) — шаг пропускается.
DO $$
BEGIN
  IF to_regprocedure('archrep.audit_row()') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_audit_row ON archrep.ar_system_criticalities';
    EXECUTE 'CREATE TRIGGER trg_audit_row AFTER INSERT OR UPDATE OR DELETE '
         || 'ON archrep.ar_system_criticalities FOR EACH ROW '
         || 'EXECUTE FUNCTION archrep.audit_row(''id'', ''code'')';
  END IF;
END $$;

-- Версия схемы (issue #156): этот скрипт — последняя применённая миграция.
INSERT INTO archrep.ar_schema_info (code, version, applied_at, applied_by)
VALUES ('core', '20261203120000', now(), current_user)
ON CONFLICT (code) DO UPDATE
  SET version = EXCLUDED.version,
      applied_at = now(),
      applied_by = EXCLUDED.applied_by
  WHERE archrep.ar_schema_info.version < EXCLUDED.version;

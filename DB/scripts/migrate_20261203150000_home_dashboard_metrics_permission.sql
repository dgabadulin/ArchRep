-- Главная: мини-дашборды метрик каталога (issue #172) — право на сводку метрик.
-- Код по конвенции resource:action (одно двоеточие): dashboard_metrics:read.
-- Идемпотентно. После применения: перезапуск backend (кэш прав/маршрутов) — bootstrapAuth
-- при старте повторяет синхронизацию каталога прав, скрипт нужен для БД без немедленного рестарта.

-- 1. Убрать ошибочный код с двумя двоеточиями, если он успел синхронизироваться bootstrapAuth.
DELETE FROM archrep.ar_role_permissions rp
 USING archrep.ar_permissions p
 WHERE rp.permission_id = p.id
   AND p.code = 'dashboard:metrics:read';

DELETE FROM archrep.ar_permissions
 WHERE code = 'dashboard:metrics:read';

-- 2. Право и выдача ролям по умолчанию (VIEWER и наследующие его; SYSTEM_ADMIN — полный каталог).
INSERT INTO archrep.ar_permissions (code, description, is_active)
VALUES ('dashboard_metrics:read', 'Главная: сводка метрик каталога (мини-дашборды)', true)
ON CONFLICT (code) DO UPDATE
  SET description = EXCLUDED.description,
      is_active = true;

INSERT INTO archrep.ar_role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM archrep.ar_roles r
 CROSS JOIN archrep.ar_permissions p
 WHERE r.code IN ('VIEWER', 'ARCHITECT', 'REPOSITORY_ADMIN', 'SYSTEM_ADMIN')
   AND p.code = 'dashboard_metrics:read'
ON CONFLICT DO NOTHING;

-- Версия схемы (issue #172): этот скрипт — последняя применённая миграция.
INSERT INTO archrep.ar_schema_info (code, version, applied_at, applied_by)
VALUES ('core', '20261203150000', now(), current_user)
ON CONFLICT (code) DO UPDATE
  SET version = EXCLUDED.version,
      applied_at = now(),
      applied_by = EXCLUDED.applied_by
  WHERE archrep.ar_schema_info.version < EXCLUDED.version;

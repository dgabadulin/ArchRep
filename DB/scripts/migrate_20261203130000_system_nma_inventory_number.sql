-- Инвентарный номер НМА (issue #157): строка в карточке ИС, вкладка «Прочее».
-- Поле-атрибут ИС, а не сущность/связь метамодели: версия «Метамодель ИСАР» не выпускается.
-- Идемпотентно. После применения: перезапуск backend (запросы систем читают новую колонку).

ALTER TABLE archrep.ar_systems
  ADD COLUMN IF NOT EXISTS nma_inventory_number varchar(64) NULL;

COMMENT ON COLUMN archrep.ar_systems.nma_inventory_number IS
  'Инвентарный номер НМА (нематериального актива) для учёта ИС, issue #157';

-- Версия схемы (issue #157): этот скрипт — последняя применённая миграция.
INSERT INTO archrep.ar_schema_info (code, version, applied_at, applied_by)
VALUES ('core', '20261203130000', now(), current_user)
ON CONFLICT (code) DO UPDATE
  SET version = EXCLUDED.version,
      applied_at = now(),
      applied_by = EXCLUDED.applied_by
  WHERE archrep.ar_schema_info.version < EXCLUDED.version;

'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Непрерывность ИС (issue #156): справочник «Критичность ИС» + поля RTO/RPO/SLA,
 * резервное копирование и последствия простоя в ar_systems.
 * Единственный источник SQL:
 * DB/scripts/migrate_20261203120000_system_continuity.sql
 * (dual-миграция: psql -f для Прод ИСАР, node-pg-migrate — для Демо ИСАР).
 */
exports.up = (pgm) => {
  const sqlPath = path.join(
    __dirname,
    '..',
    'scripts',
    'migrate_20261203120000_system_continuity.sql',
  );
  pgm.sql(fs.readFileSync(sqlPath, 'utf8'));
};

exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE archrep.ar_systems
      DROP COLUMN IF EXISTS downtime_consequences,
      DROP COLUMN IF EXISTS last_restore_test_date,
      DROP COLUMN IF EXISTS backup_configured,
      DROP COLUMN IF EXISTS sla_availability_pct,
      DROP COLUMN IF EXISTS rpo_hours,
      DROP COLUMN IF EXISTS rto_hours,
      DROP COLUMN IF EXISTS ar_system_criticalities_id;
    DROP TABLE IF EXISTS archrep.ar_system_criticalities;
  `);
};

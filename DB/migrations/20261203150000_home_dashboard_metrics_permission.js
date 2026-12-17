'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Главная: мини-дашборды метрик каталога (issue #172): право dashboard_metrics:read.
 * Единственный источник SQL:
 * DB/scripts/migrate_20261203150000_home_dashboard_metrics_permission.sql
 * (dual-миграция: psql -f для развёрнутых БД, node-pg-migrate — для Демо ИСАР).
 */
exports.up = (pgm) => {
  const sqlPath = path.join(
    __dirname,
    '..',
    'scripts',
    'migrate_20261203150000_home_dashboard_metrics_permission.sql',
  );
  pgm.sql(fs.readFileSync(sqlPath, 'utf8'));
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM archrep.ar_role_permissions rp
     USING archrep.ar_permissions p
     WHERE rp.permission_id = p.id
       AND p.code = 'dashboard_metrics:read';
    DELETE FROM archrep.ar_permissions WHERE code = 'dashboard_metrics:read';
  `);
};

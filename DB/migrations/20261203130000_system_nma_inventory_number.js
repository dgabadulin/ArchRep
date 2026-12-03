'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Инвентарный номер НМА (issue #157): поле карточки ИС на вкладке «Прочее».
 * Единственный источник SQL:
 * DB/scripts/migrate_20261203130000_system_nma_inventory_number.sql
 * (dual-миграция: psql -f для развёрнутых БД, node-pg-migrate — для Демо ИСАР).
 */
exports.up = (pgm) => {
  const sqlPath = path.join(
    __dirname,
    '..',
    'scripts',
    'migrate_20261203130000_system_nma_inventory_number.sql',
  );
  pgm.sql(fs.readFileSync(sqlPath, 'utf8'));
};

exports.down = (pgm) => {
  pgm.sql('ALTER TABLE archrep.ar_systems DROP COLUMN IF EXISTS nma_inventory_number;');
};

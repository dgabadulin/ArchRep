'use strict';

const fs = require('fs');
const path = require('path');

exports.up = (pgm) => {
  const sqlPath = path.join(__dirname, '..', 'scripts', 'migrate_20261201130000_audit_row_srf_fix.sql');
  pgm.sql(fs.readFileSync(sqlPath, 'utf8'));
};

exports.down = () => {
  // Repair-миграция: предыдущая версия audit_row содержала ошибку SRF в WHERE.
  // Откатывать к ней нельзя; down намеренно ничего не делает.
};

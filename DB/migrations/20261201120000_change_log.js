'use strict';

const fs = require('fs');
const path = require('path');

exports.up = (pgm) => {
  const sqlPath = path.join(__dirname, '..', 'scripts', 'migrate_20261201120000_change_log.sql');
  pgm.sql(fs.readFileSync(sqlPath, 'utf8'));
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION IF EXISTS archrep.audit_row() CASCADE;
    DROP FUNCTION IF EXISTS archrep.set_audit_context(text, bigint, text, jsonb, text, text);
    DROP TABLE IF EXISTS archrep.ar_change_log;
  `);
};

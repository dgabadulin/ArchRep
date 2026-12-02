'use strict';

/**
 * Регрессия: поля шапки карточки ИС обязаны попадать в SQL сохранения.
 *
 * Причина появления теста — «Функциональная вертикаль» (`ar_system_owners_id`): форма
 * отправляла значение, а `systems_update` / `systems_insert` его не содержали, поэтому
 * после сохранения и повторного открытия карточки поле оказывалось пустым.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const queries = require('../queries');

/** Колонки шапки карточки ИС, которые обязаны сохраняться формой (SystemForm.vue). */
const SYSTEM_HEADER_COLUMNS = [
  'code',
  'name',
  'fullname',
  'parent_ar_systems_id',
  'ar_system_statuses_id',
  'vendor_ar_partners_id',
  'supplier_ar_partners_id',
  'supporter_ar_partners_id',
  'description',
  'ar_system_hosting_types_id',
  'it_lead_employee_id',
  'business_lead_employee_id',
  'owner_ar_organization_units_id',
  'ar_system_owners_id',
];

/** Номера плейсхолдеров $1..$N: пропуск означает рассинхрон параметров и запроса. */
function placeholderIndexes(sql) {
  const found = new Set([...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  const max = Math.max(...found);
  const missing = [];
  for (let i = 1; i <= max; i += 1) if (!found.has(i)) missing.push(i);
  return { max, missing };
}

test('systems_update: содержит все колонки шапки ИС (функциональная вертикаль в т.ч.)', () => {
  for (const column of SYSTEM_HEADER_COLUMNS) {
    assert.match(
      queries.systems_update,
      new RegExp(`\\b${column}\\s*=`),
      `systems_update не записывает ${column}: поле формы потеряется при сохранении`,
    );
  }
});

test('systems_insert: содержит все колонки шапки ИС (функциональная вертикаль в т.ч.)', () => {
  const columnsSql = queries.systems_insert.slice(0, queries.systems_insert.indexOf('VALUES'));
  for (const column of SYSTEM_HEADER_COLUMNS) {
    assert.match(
      columnsSql,
      new RegExp(`\\b${column}\\b`),
      `systems_insert не вставляет ${column}: поле формы потеряется при создании системы`,
    );
  }
});

test('systems_update: плейсхолдеры идут без пропусков, id — последний параметр', () => {
  const { max, missing } = placeholderIndexes(queries.systems_update);
  assert.deepEqual(missing, [], `в systems_update пропущены плейсхолдеры: ${missing.join(', ')}`);
  assert.equal(max, 18, 'systems_update ожидает 18 параметров ($1..$17 + id)');
  assert.match(queries.systems_update, /WHERE\s+id\s*=\s*\$18\b/);
});

test('systems_insert: плейсхолдеры идут без пропусков', () => {
  const { max, missing } = placeholderIndexes(queries.systems_insert);
  assert.deepEqual(missing, [], `в systems_insert пропущены плейсхолдеры: ${missing.join(', ')}`);
  assert.equal(max, 17, 'systems_insert ожидает 17 параметров ($1..$17)');
});

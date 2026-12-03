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
  'nma_inventory_number',
];

/**
 * Поля вкладки «Непрерывность» (issue #156). В `systems_update` их нет намеренно:
 * они пишутся частичным UPDATE (backend/systemContinuity.js + registryBulk.updateStatement),
 * чтобы старый клиент без этих ключей не затирал значения.
 */
const CONTINUITY_COLUMNS = [
  'ar_system_criticalities_id',
  'rto_hours',
  'rpo_hours',
  'sla_availability_pct',
  'backup_configured',
  'last_restore_test_date',
  'downtime_consequences',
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

test('systems_insert: содержит поля непрерывности ИС (issue #156)', () => {
  const columnsSql = queries.systems_insert.slice(0, queries.systems_insert.indexOf('VALUES'));
  for (const column of CONTINUITY_COLUMNS) {
    assert.match(
      columnsSql,
      new RegExp(`\\b${column}\\b`),
      `systems_insert не вставляет ${column}: поле вкладки «Непрерывность» потеряется при создании`,
    );
  }
});

test('чтение карточки: все поля непрерывности есть в запросах систем', () => {
  const selects = [
    queries.systems_select,
    queries.systems_select_search,
    queries.systems_get,
    queries.systems_get_by_code,
  ];
  for (const sql of selects) {
    for (const column of CONTINUITY_COLUMNS) {
      assert.match(sql, new RegExp(`\\b${column}\\b`), `в запросе систем нет ${column}`);
    }
    assert.match(sql, /ar_system_criticalities sc/, 'нет JOIN справочника «Критичность ИС»');
  }
});

test('запросы систем: блок непрерывности не склеивает колонки без запятой', () => {
  const selects = {
    systems_select: queries.systems_select,
    systems_select_search: queries.systems_select_search,
    systems_get: queries.systems_get,
    systems_get_by_code: queries.systems_get_by_code,
  };
  for (const [name, sql] of Object.entries(selects)) {
    // Блок заканчивается `downtime_consequences`: следующая колонка обязана идти через запятую,
    // иначе Postgres отвечает 42601 и карточка ИС отдаёт 500 (регрессия issue #156).
    assert.doesNotMatch(
      sql,
      /downtime_consequences\s+s\.\w/,
      `${name}: пропущена запятая после downtime_consequences`,
    );
    assert.match(sql, /downtime_consequences\s*\n\s*,/, `${name}: после блока нет запятой перед s.id`);
    // Список колонок не может начинаться с запятой (SELECT , x — синтаксическая ошибка).
    assert.doesNotMatch(sql, /SELECT\s*,/, `${name}: список колонок начинается с запятой`);
    // Порядок списка: s.code → nma_inventory_number → блок непрерывности; запятые обязательны
    // (пропуск даёт 42601 и 500 на карточке — регрессии issue #156/#157).
    assert.match(
      sql,
      /s\.code\s*\n\s*, s\.nma_inventory_number/,
      `${name}: нет колонки nma_inventory_number после s.code`,
    );
    assert.match(
      sql,
      /s\.nma_inventory_number\s*\n\s*, s\.ar_system_criticalities_id/,
      `${name}: блок непрерывности стоит не после nma_inventory_number`,
    );
  }
});

test('каталог полей непрерывности совпадает с колонками шапки (без рассинхрона)', () => {
  const { CONTINUITY_COLUMNS: moduleColumns } = require('../systemContinuity');
  assert.deepEqual(moduleColumns, CONTINUITY_COLUMNS);
});

test('systems_update: плейсхолдеры идут без пропусков, id — последний параметр', () => {
  const { max, missing } = placeholderIndexes(queries.systems_update);
  assert.deepEqual(missing, [], `в systems_update пропущены плейсхолдеры: ${missing.join(', ')}`);
  assert.equal(max, 19, 'systems_update ожидает 19 параметров ($1..$18 + id)');
  assert.match(queries.systems_update, /WHERE\s+id\s*=\s*\$19\b/);
});

test('systems_insert: плейсхолдеры идут без пропусков', () => {
  const { max, missing } = placeholderIndexes(queries.systems_insert);
  assert.deepEqual(missing, [], `в systems_insert пропущены плейсхолдеры: ${missing.join(', ')}`);
  assert.equal(max, 25, 'systems_insert ожидает 25 параметров ($1..$25: $18..$24 — непрерывность ИС, $25 — инв. номер НМА)');
});

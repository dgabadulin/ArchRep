'use strict';

/**
 * Непрерывность ИС (issue #156): разбор полей вкладки «Непрерывность» — RTO/RPO/SLA,
 * критичность, резервное копирование, дата теста восстановления и последствия простоя.
 * Без БД: проверяются нормализация значений и частичная семантика обновления.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  CONTINUITY_COLUMNS,
  continuityPatch,
  continuityInsertValues,
  parseDecimal,
  parseBool,
  parseDate,
} = require('../systemContinuity');

test('десятичные: запятая и точка, округление до двух знаков, границы', () => {
  const field = { label: 'SLA', min: 0, max: 100 };
  assert.equal(parseDecimal(field, '99,9'), 99.9);
  assert.equal(parseDecimal(field, '99.95'), 99.95);
  assert.equal(parseDecimal(field, ' 42 '), 42);
  assert.equal(parseDecimal(field, 12.345), 12.35);
  assert.equal(parseDecimal(field, ''), null);
  assert.equal(parseDecimal(field, null), null);
  assert.throws(() => parseDecimal(field, 'abc'), /ожидается число/);
  assert.throws(() => parseDecimal(field, '101'), /не больше 100/);
  assert.throws(() => parseDecimal(field, '-1'), /не меньше 0/);
});

test('резервное копирование: три состояния и текстовые формы Да/Нет', () => {
  const field = { label: 'Резервное копирование' };
  assert.equal(parseBool(field, true), true);
  assert.equal(parseBool(field, false), false);
  assert.equal(parseBool(field, 'да'), true);
  assert.equal(parseBool(field, 'Нет'), false);
  assert.equal(parseBool(field, ''), null);
  assert.equal(parseBool(field, null), null);
  assert.throws(() => parseBool(field, 'может быть'), /ожидается Да\/Нет/);
});

test('дата теста восстановления: ISO и ГГГГ-ММ-ДД, будущее не запрещено', () => {
  const field = { label: 'Дата' };
  assert.equal(parseDate(field, '2026-12-03'), '2026-12-03');
  assert.equal(parseDate(field, '2099-01-01T10:00:00.000Z'), '2099-01-01');
  assert.equal(parseDate(field, ''), null);
  assert.throws(() => parseDate(field, '03.12.2026'), /ГГГГ-ММ-ДД/);
});

test('continuityPatch: пишутся только присланные ключи (совместимость со старым клиентом)', () => {
  assert.deepEqual(continuityPatch({ code: 'SUD' }), {});
  assert.deepEqual(continuityPatch({ rto_hours: '2,5', sla_availability_pct: null }), {
    rto_hours: 2.5,
    sla_availability_pct: null,
  });
});

test('continuityPatch: пустое значение = «очистить» (API) или «не менять» (импорт)', () => {
  const body = { rto_hours: '', downtime_consequences: '  ' };
  assert.deepEqual(continuityPatch(body), { rto_hours: null, downtime_consequences: null });
  assert.deepEqual(continuityPatch(body, { skipEmpty: true }), {});
});

test('continuityInsertValues: значения в порядке колонок, отсутствующие — null', () => {
  const values = continuityInsertValues({
    ar_system_criticalities_id: '3',
    rto_hours: '4',
    backup_configured: 'да',
    last_restore_test_date: '2026-12-01',
  });
  assert.deepEqual(values, [3, 4, null, null, true, '2026-12-01', null]);
  assert.equal(values.length, CONTINUITY_COLUMNS.length);
});

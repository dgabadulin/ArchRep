'use strict';

/**
 * Массовая правка реестров (docs/registry-bulk-edit.md): каталог полей, валидация payload
 * и применение частичного обновления. Без БД: пул и клиент транзакции — стабы.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  getRegistryFields,
  normalizeUpdates,
  normalizeValue,
  updateStatement,
  friendlyError,
  applyBulkUpdates,
  MAX_ROWS,
} = require('../registryBulk.js');

function expectHttpError(fn, status) {
  try {
    fn();
  } catch (err) {
    assert.equal(err.statusCode, status);
    return err;
  }
  assert.fail('ожидалась HttpError ' + status);
}

test('каталог полей: ключи/колонки/лимиты, M:N не попадает в правку', () => {
  const res = getRegistryFields('system');
  assert.equal(res.entity, 'system');
  assert.deepEqual(res.limits, { maxRows: MAX_ROWS, maxFields: 20 });
  const byKey = new Map(res.fields.map((f) => [f.key, f]));
  assert.equal(byKey.get('status').column, 'ar_system_statuses_id');
  assert.equal(byKey.get('vendor').column, 'vendor_ar_partners_id');
  assert.equal(byKey.get('owner_organization_name').column, 'owner_ar_organization_units_id');
  assert.equal(byKey.get('code').maxLength, 32);
  assert.equal(byKey.has('interface_types'), false);
});

test('неизвестный реестр — 404', () => {
  const err = expectHttpError(() => getRegistryFields('unknown'), 404);
  assert.match(err.message, /не подключён/);
});

test('payload: пустой массив, дубль id, плохой patch, неизвестная колонка — 400', () => {
  expectHttpError(() => normalizeUpdates('system', []), 400);
  expectHttpError(() => normalizeUpdates('system', [{ id: 1, patch: { name: 'A' } }, { id: 1, patch: { name: 'B' } }]), 400);
  expectHttpError(() => normalizeUpdates('system', [{ id: 0, patch: { name: 'A' } }]), 400);
  expectHttpError(() => normalizeUpdates('system', [{ id: 1, patch: [] }]), 400);
  expectHttpError(() => normalizeUpdates('system', [{ id: 1, patch: {} }]), 400);
  expectHttpError(() => normalizeUpdates('system', [{ id: 1, patch: { interface_types: 'Web' } }]), 400);
  expectHttpError(() => normalizeUpdates('system', [{ id: 1, patch: { unknown_column: 1 } }]), 400);
});

test('лимит строк соблюдается', () => {
  const many = Array.from({ length: MAX_ROWS + 1 }, (_, i) => ({ id: i + 1, patch: { name: 'X' } }));
  expectHttpError(() => normalizeUpdates('system', many), 400);
});

test('значения: trim, обязательные, длина, типы', () => {
  assert.deepEqual(normalizeValue({ type: 'text', label: 'Код' }, '  SUD  '), { value: 'SUD' });
  assert.match(normalizeValue({ type: 'text', label: 'Код', required: true }, '   ').error, /обязательное/);
  assert.match(
    normalizeValue({ type: 'text', label: 'Код', maxLengthParam: 'SYS_CODE_MAXLEN' }, 'X'.repeat(33)).error,
    /не длиннее 32/,
  );
  assert.deepEqual(normalizeValue({ type: 'bool', label: 'Внешняя' }, 'true'), { value: true });
  assert.deepEqual(normalizeValue({ type: 'bool', label: 'Внешняя' }, false), { value: false });
  assert.match(normalizeValue({ type: 'bool', label: 'Внешняя' }, 'yes').error, /Да\/Нет/);
  assert.deepEqual(normalizeValue({ type: 'ref', label: 'Статус' }, ''), { value: null });
  assert.deepEqual(normalizeValue({ type: 'ref', label: 'Статус' }, '5'), { value: 5 });
  assert.match(normalizeValue({ type: 'ref', label: 'Статус' }, 'abc').error, /некорректная ссылка/);
});

test('значения: числа (запятая, границы) и nullable-логическое (issue #156)', () => {
  assert.deepEqual(normalizeValue({ type: 'number', label: 'RTO', min: 0, max: 9999.99 }, '2,5'), { value: 2.5 });
  assert.deepEqual(normalizeValue({ type: 'number', label: 'RTO' }, 12.345), { value: 12.35 });
  assert.deepEqual(normalizeValue({ type: 'number', label: 'SLA', min: 0, max: 100 }, ''), { value: null });
  assert.match(normalizeValue({ type: 'number', label: 'SLA', min: 0, max: 100 }, '101').error, /не больше 100/);
  assert.match(normalizeValue({ type: 'number', label: 'RTO' }, 'много').error, /ожидается число/);
  assert.deepEqual(
    normalizeValue({ type: 'bool', label: 'Резервное копирование', nullable: true }, ''),
    { value: null },
  );
  // `external_system` — NOT NULL: пустое значение остаётся ошибкой (поведение не менялось).
  assert.match(normalizeValue({ type: 'bool', label: 'Внешняя система' }, '').error, /Да\/Нет/);
});

test('каталог полей: непрерывность ИС в массовой правке (issue #156)', () => {
  const byKey = new Map(getRegistryFields('system').fields.map((f) => [f.key, f]));
  assert.equal(byKey.get('criticality').column, 'ar_system_criticalities_id');
  assert.equal(byKey.get('criticality').optionsPath, '/api/system-criticalities');
  assert.equal(byKey.get('rto_hours').type, 'number');
  assert.equal(byKey.get('rpo_hours').type, 'number');
  assert.equal(byKey.get('sla_availability_pct').max, 100);
  assert.equal(byKey.get('backup_configured').nullable, true);
  assert.equal(byKey.get('last_restore_test_date').type, 'date');
  assert.equal(byKey.get('downtime_consequences').type, 'textarea');
  // «Прочее» (issue #157).
  assert.equal(byKey.get('nma_inventory_number').column, 'nma_inventory_number');
  assert.equal(byKey.get('nma_inventory_number').maxLength, 64);
});

test('ошибки значений уходят в rowErrors, валидные строки остаются в updates', () => {
  const { updates, rowErrors } = normalizeUpdates('system', [
    { id: 10, patch: { name: 'Новое имя', external_system: 'true' } },
    { id: 11, patch: { code: '   ' } },
    { id: 12, patch: { vendor_ar_partners_id: 'nope' } },
  ]);
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0], { id: 10, patch: { name: 'Новое имя', external_system: true } });
  assert.match(rowErrors.get(11), /обязательное/);
  assert.match(rowErrors.get(12), /некорректная ссылка/);
});

test('UPDATE собирается только из присланных колонок, id — последним параметром', () => {
  const stmt = updateStatement('archrep.ar_systems', { ar_system_statuses_id: 5, name: 'A' }, 42);
  assert.equal(
    stmt.text,
    'UPDATE archrep.ar_systems SET ar_system_statuses_id = $1, name = $2 WHERE id = $3',
  );
  assert.deepEqual(stmt.values, [5, 'A', 42]);
});

test('каталог всех реестров: уникальные ключи/колонки, у ref есть справочник', () => {
  const { REGISTRIES } = require('../registryBulk.js');
  const codes = Object.keys(REGISTRIES);
  assert.ok(codes.length >= 16, `подключено реестров: ${codes.length}`);
  for (const code of codes) {
    const reg = REGISTRIES[code];
    assert.equal(reg.code, code);
    assert.match(reg.table, /^archrep\.ar_/);
    assert.ok(reg.readPermission && reg.writePermission && reg.bulkPermission);
    const keys = new Set();
    const columns = new Set();
    for (const field of reg.fields) {
      assert.ok(field.key && field.label && field.column, `${code}: поле без key/label/column`);
      assert.ok(!keys.has(field.key), `${code}: дубль key ${field.key}`);
      assert.ok(!columns.has(field.column), `${code}: дубль column ${field.column}`);
      keys.add(field.key);
      columns.add(field.column);
      if (field.type === 'ref') {
        assert.ok(field.refTable, `${code}.${field.key}: нет refTable`);
        assert.ok(field.optionsPath, `${code}.${field.key}: нет optionsPath`);
      }
    }
  }
});

test('значения: дата, lowerTrim, emptyAsNull, обязательная ссылка', () => {
  assert.deepEqual(normalizeValue({ type: 'date', label: 'Дата' }, '2026-12-01'), { value: '2026-12-01' });
  assert.deepEqual(normalizeValue({ type: 'date', label: 'Дата' }, ''), { value: null });
  assert.match(normalizeValue({ type: 'date', label: 'Дата' }, '01.12.2026').error, /ГГГГ-ММ-ДД/);
  assert.deepEqual(
    normalizeValue({ type: 'text', label: 'Домен', normalize: 'lowerTrim' }, '  EXAMPLE.RU '),
    { value: 'example.ru' },
  );
  assert.deepEqual(normalizeValue({ type: 'text', label: 'Описание', emptyAsNull: true }, '   '), { value: null });
  assert.match(
    normalizeValue({ type: 'ref', label: 'Статус', required: true }, '').error,
    /обязательное/,
  );
});

test('UPDATE добавляет updated_at только по флагу реестра', () => {
  const stmt = updateStatement('archrep.ar_actors', { name: 'A' }, 7, { touchUpdatedAt: true });
  assert.equal(
    stmt.text,
    'UPDATE archrep.ar_actors SET name = $1, updated_at = current_timestamp WHERE id = $2',
  );
  assert.deepEqual(stmt.values, ['A', 7]);
});

test('friendlyError: SQLSTATE → текст для пользователя', () => {
  assert.equal(friendlyError({ code: '23505' }), 'Код уже используется другой записью');
  assert.equal(friendlyError({ code: '23503' }), 'Связанная запись не найдена');
  assert.equal(friendlyError({ code: 'NOT_FOUND' }), 'Запись не найдена или удалена');
  assert.equal(friendlyError(null), 'Не удалось сохранить запись');
});

/** Стаб пула: проверки ссылок идут через pool.query, запись — через клиента транзакции. */
function fakePool({ refIds = [], failIds = [] } = {}) {
  const calls = [];
  const client = {
    async query(text, params) {
      calls.push({ text, params });
      if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') return { rowCount: 0, rows: [] };
      if (text.startsWith('SAVEPOINT') || text.startsWith('RELEASE') || text.startsWith('ROLLBACK TO')) {
        return { rowCount: 0, rows: [] };
      }
      if (text.startsWith('WITH RECURSIVE')) return { rowCount: 0, rows: [] };
      if (text.startsWith('UPDATE')) {
        const id = params[params.length - 1];
        if (failIds.includes(id)) {
          const err = new Error('duplicate key value violates unique constraint');
          err.code = '23505';
          throw err;
        }
        return { rowCount: 1, rows: [{ id }] };
      }
      return { rowCount: 0, rows: [] };
    },
    release() { calls.push({ text: 'CLIENT_RELEASE' }); },
  };
  return {
    calls,
    connect: async () => client,
    async query(text, params) {
      calls.push({ text, params });
      if (String(text).includes('ANY($1::bigint[])')) return { rows: refIds.map((id) => ({ id })) };
      return { rows: [] };
    },
  };
}

test('applyBulkUpdates: частичный успех, ошибка строки не откатывает остальные', async () => {
  const pool = fakePool({ refIds: [2, 3], failIds: [2] });
  const result = await applyBulkUpdates(pool, 'system', [
    { id: 1, patch: { ar_system_statuses_id: 2 } },
    { id: 2, patch: { vendor_ar_partners_id: 3 } },
  ]);
  assert.equal(result.applied, 1);
  assert.deepEqual(result.updated, [{ id: 1, patch: { ar_system_statuses_id: 2 } }]);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].id, 2);
  assert.match(result.failed[0].error, /Код уже используется/);

  const update = pool.calls.find((c) => c.text.startsWith('UPDATE'));
  assert.ok(update, 'UPDATE выполнен');
  assert.ok(!update.text.includes('updated_at'), 'в ar_systems нет updated_at');
  assert.ok(!update.text.includes('technologies'), 'в SET нет колонок вне patch');
  assert.ok(pool.calls.some((c) => c.text === 'ROLLBACK TO SAVEPOINT bulk_row'), 'ошибка откатывает только строку');
});

test('applyBulkUpdates: дата, пустой nullable-текст и updated_at для реестра', async () => {
  const pool = fakePool();
  const result = await applyBulkUpdates(pool, 'actor', [
    { id: 4, patch: { name: '  Новый актор ', description: '   ' } },
  ]);
  assert.equal(result.applied, 1);
  assert.deepEqual(result.updated[0].patch, { name: 'Новый актор', description: null });
  const update = pool.calls.find((c) => c.text.startsWith('UPDATE'));
  assert.ok(update.text.includes('updated_at = current_timestamp'), 'updated_at добавлен');
});

test('applyBulkUpdates: несуществующая ссылка — строка в failed, без UPDATE', async () => {
  const pool = fakePool({ refIds: [2] });
  const result = await applyBulkUpdates(pool, 'system', [
    { id: 1, patch: { ar_system_statuses_id: 99 } },
  ]);
  assert.equal(result.applied, 0);
  assert.equal(result.failed.length, 1);
  assert.match(result.failed[0].error, /связанная запись не найдена/);
  assert.equal(pool.calls.filter((c) => c.text.startsWith('UPDATE')).length, 0);
});


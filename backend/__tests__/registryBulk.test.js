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
  assert.ok(!update.text.includes('technologies'), 'в SET нет колонок вне patch');
  assert.ok(pool.calls.some((c) => c.text === 'ROLLBACK TO SAVEPOINT bulk_row'), 'ошибка откатывает только строку');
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


'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  auditContextFromRequest,
  setAuditContext,
  runWithAuditContext,
  getAuditContext,
} = require('../audit/context');
const { isWriteSql, installAuditedPool } = require('../audit/pool');
const { buildWhere, normLimit } = require('../audit/queries');
const { tableLabel, entityPermission } = require('../audit/meta');

test('audit context: actor/request/source из req', () => {
  const req = {
    user: { id: 7, login: 'ivanov', display_name: 'Иванов' },
    audit: { requestId: '11111111-1111-1111-1111-111111111111' },
  };
  const ctx = auditContextFromRequest(req, 'bulk', { registry: 'system' });
  assert.equal(ctx.actorId, 7);
  assert.equal(ctx.actorLogin, 'ivanov');
  assert.equal(ctx.source, 'bulk');
  assert.equal(ctx.requestId, '11111111-1111-1111-1111-111111111111');
  assert.deepEqual(ctx.context, { registry: 'system' });
});

test('audit context: set_config transaction-local', async () => {
  const calls = [];
  const client = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] }; } };
  await setAuditContext(client, {
    actorId: 2,
    actorLogin: 'petrov',
    source: 'ui',
    requestId: '11111111-1111-1111-1111-111111111111',
    context: { a: 1 },
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /set_config\('app\.audit_source'/);
  assert.equal(calls[0].params[0], 'ui');
  assert.equal(calls[0].params[1], '2');
  assert.equal(calls[0].params[6], '{"a":1}');
});

test('audit context: AsyncLocalStorage run/get', () => {
  assert.equal(getAuditContext(), null);
  const ctx = { source: 'job' };
  runWithAuditContext(ctx, () => {
    assert.equal(getAuditContext(), ctx);
  });
  assert.equal(getAuditContext(), null);
});

test('audit pool: write detection', () => {
  assert.equal(isWriteSql('UPDATE archrep.ar_systems SET name = $1'), true);
  assert.equal(isWriteSql('  insert into archrep.ar_systems ...'), true);
  assert.equal(isWriteSql('WITH x AS (SELECT 1) UPDATE archrep.ar_systems SET name=$1'), true);
  assert.equal(isWriteSql('SELECT * FROM archrep.ar_systems'), false);
  assert.equal(isWriteSql('-- comment\nSELECT 1'), false);
});

test('audit pool: write wraps in transaction and sets context', async () => {
  const calls = [];
  const client = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      return { rows: [], rowCount: 1 };
    },
    release() { calls.push({ sql: 'RELEASE' }); },
  };
  const pool = {
    async query(sql) { calls.push({ sql }); return { rows: [{ id: 1 }] }; },
    async connect() { return client; },
  };
  installAuditedPool(pool);
  const ctx = { source: 'ui', actorId: 1, actorLogin: 'u', requestId: '11111111-1111-1111-1111-111111111111' };
  await runWithAuditContext(ctx, () => pool.query('UPDATE archrep.ar_systems SET name = $1', ['A']));
  assert.equal(calls[0].sql, 'BEGIN');
  assert.match(calls[1].sql, /set_config\('app\.audit_source'/);
  assert.equal(calls[2].sql, 'UPDATE archrep.ar_systems SET name = $1');
  assert.equal(calls[3].sql, 'COMMIT');
});

test('audit filters: нормализация и пределы', () => {
  const { where, params } = buildWhere({
    entity_type: 'ar_systems',
    action: 'update',
    search: 'SUD',
  });
  assert.equal(where.length, 3);
  assert.equal(params[0], 'ar_systems');
  assert.equal(params[1], 'update');
  assert.equal(params[2], '%SUD%');
  assert.equal(normLimit(1000), 200);
  assert.equal(normLimit(0), 50);
});

test('audit filters: поиск по фамилии получает параметр во всех сравнениях', () => {
  const { where, params } = buildWhere({ search: 'Амбаров' });
  assert.equal(where.length, 1);
  const clause = where[0];
  // Ни одного «?» не осталось — иначе Postgres отвечает 42601 и журнал не читается (500).
  assert.doesNotMatch(clause, /\?/);
  const refs = [...clause.matchAll(/\$(\d+)/g)].map((m) => m[1]);
  assert.deepEqual(refs, ['1', '1', '1'], 'все три сравнения используют $1');
  assert.match(clause, /actor_display_name/);
  assert.deepEqual(params, ['%Амбаров%']);
});

test('audit filters: параметры нумеруются по порядку, поиск — один параметр', () => {
  const { where, params } = buildWhere({ entity_type: 'ar_systems', search: 'Амбаров', action: 'update' });
  assert.equal(params.length, 3);
  assert.doesNotMatch(where.join(' AND '), /\?/);
  assert.match(where[1], /action = \$2/);
  assert.match(where[2], /ILIKE \$3/);
});

test('audit meta: подписи и права сущности', () => {
  assert.match(tableLabel('ar_systems'), /Информационные системы/);
  assert.equal(entityPermission('ar_systems'), 'system:read');
  assert.equal(entityPermission('ar_unknown'), null);
});

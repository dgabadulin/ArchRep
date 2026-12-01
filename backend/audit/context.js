'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const crypto = require('node:crypto');

/** Контекст текущего HTTP-запроса/фоновой операции. */
const auditStore = new AsyncLocalStorage();

function newId() {
  return crypto.randomUUID();
}

/**
 * Контекст аудита из Express-запроса.
 * `source` задаёт маршрут/операция: ui, bulk, import, adr, job, bootstrap...
 */
function auditContextFromRequest(req, source = 'api', context = {}) {
  const user = (req && req.user) || {};
  const requestId = (req && req.audit && req.audit.requestId) || newId();
  return {
    actorId: user.id == null ? null : Number(user.id),
    actorLogin: user.login || user.email || null,
    actorDisplayName: user.display_name || null,
    requestId,
    transactionId: requestId,
    source,
    context: context && typeof context === 'object' ? context : {},
  };
}

function getAuditContext() {
  return auditStore.getStore() || null;
}

function runWithAuditContext(ctx, fn) {
  return auditStore.run(ctx, fn);
}

/**
 * Записать контекст в транзакцию. Только `set_config(..., true)` —
 * значения живут до COMMIT/ROLLBACK и не утекают между запросами пула.
 */
async function setAuditContext(client, ctx) {
  if (!client || !ctx) return;
  const transactionId = ctx.transactionId || ctx.requestId || newId();
  const context = ctx.context && typeof ctx.context === 'object' ? ctx.context : {};
  await client.query(
    `SELECT
       set_config('app.audit_enabled', 'on', true),
       set_config('app.audit_source', $1, true),
       set_config('app.audit_actor_id', $2, true),
       set_config('app.audit_actor_login', $3, true),
       set_config('app.audit_actor_display', $4, true),
       set_config('app.audit_request_id', $5, true),
       set_config('app.audit_transaction_id', $6, true),
       set_config('app.audit_context', $7, true)`,
    [
      String(ctx.source || 'api'),
      ctx.actorId == null ? '' : String(ctx.actorId),
      ctx.actorLogin || '',
      ctx.actorDisplayName || '',
      ctx.requestId || '',
      transactionId,
      JSON.stringify(context),
    ],
  );
}

/**
 * Session-level контекст для длинных операций на выделенном клиенте
 * (job runner, infrastructure sync): живёт до явного clear/reset.
 */
async function setAuditSessionContext(client, ctx) {
  if (!client || !ctx) return;
  const transactionId = ctx.transactionId || ctx.requestId || newId();
  const context = ctx.context && typeof ctx.context === 'object' ? ctx.context : {};
  await client.query(
    `SELECT
       set_config('app.audit_enabled', 'on', false),
       set_config('app.audit_source', $1, false),
       set_config('app.audit_actor_id', $2, false),
       set_config('app.audit_actor_login', $3, false),
       set_config('app.audit_actor_display', $4, false),
       set_config('app.audit_request_id', $5, false),
       set_config('app.audit_transaction_id', $6, false),
       set_config('app.audit_context', $7, false)`,
    [
      String(ctx.source || 'api'),
      ctx.actorId == null ? '' : String(ctx.actorId),
      ctx.actorLogin || '',
      ctx.actorDisplayName || '',
      ctx.requestId || '',
      transactionId,
      JSON.stringify(context),
    ],
  );
}

async function clearAuditSessionContext(client) {
  if (!client) return;
  await client.query(
    `SELECT
       set_config('app.audit_source', '', false),
       set_config('app.audit_actor_id', '', false),
       set_config('app.audit_actor_login', '', false),
       set_config('app.audit_actor_display', '', false),
       set_config('app.audit_request_id', '', false),
       set_config('app.audit_transaction_id', '', false),
       set_config('app.audit_context', '{}', false)`,
  );
}

module.exports = {
  auditStore,
  newId,
  auditContextFromRequest,
  getAuditContext,
  runWithAuditContext,
  setAuditContext,
  setAuditSessionContext,
  clearAuditSessionContext,
};

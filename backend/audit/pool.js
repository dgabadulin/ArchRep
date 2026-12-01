'use strict';

const { getAuditContext, setAuditContext } = require('./context');

const WRITE_RE = /^\s*(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE|COPY)\b/i;
const CTE_WRITE_RE = /^\s*WITH\b[\s\S]*\b(?:INSERT|UPDATE|DELETE|MERGE)\b/i;

function sqlText(query) {
  if (typeof query === 'string') return query;
  if (query && typeof query === 'object') return String(query.text || '');
  return '';
}

function isWriteSql(query) {
  const sql = sqlText(query);
  if (!sql) return false;
  return WRITE_RE.test(sql) || CTE_WRITE_RE.test(sql);
}

/**
 * Обёртка пула: все прямые write-запросы выполняются в транзакции с audit-контекстом.
 * Явные транзакции (withTransaction, import runner) используют client.query и
 * получают контекст отдельно; SELECT/DDL не оборачиваются.
 */
function installAuditedPool(pool) {
  if (!pool || pool.__auditInstalled) return pool;
  const originalQuery = pool.query.bind(pool);

  pool.query = async function auditedQuery(query, params) {
    const ctx = getAuditContext();
    if (!ctx || !isWriteSql(query)) return originalQuery(query, params);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await setAuditContext(client, ctx);
      const result = await client.query(query, params);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (_) { /* connection may be broken */ }
      throw err;
    } finally {
      client.release();
    }
  };

  pool.__auditInstalled = true;
  return pool;
}

module.exports = { installAuditedPool, isWriteSql };

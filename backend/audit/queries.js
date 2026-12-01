'use strict';

const MAX_LIMIT = 200;

/** Для старых записей без entity_id: таблица/колонка кода. */
const ENTITY_CODE_COLUMNS = {
  ar_systems: { table: 'archrep.ar_systems', column: 'code' },
  ar_technologies: { table: 'archrep.ar_technologies', column: 'name' },
  ar_actors: { table: 'archrep.ar_actors', column: 'name' },
  ar_business_functions: { table: 'archrep.ar_business_functions', column: 'name' },
  ar_business_services: { table: 'archrep.ar_business_services', column: 'name' },
  ar_organization_units: { table: 'archrep.ar_organization_units', column: 'name' },
  ar_principles: { table: 'archrep.ar_principles', column: 'name' },
  ar_adrs_principle: { table: 'archrep.ar_adrs_principle', column: 'code' },
  ar_adrs_applied: { table: 'archrep.ar_adrs_applied', column: 'code' },
  ar_gaps: { table: 'archrep.ar_gaps', column: 'code' },
  ar_domains: { table: 'archrep.ar_domains', column: 'name' },
  ar_certificates: { table: 'archrep.ar_certificates', column: 'code' },
  ar_web_resources: { table: 'archrep.ar_web_resources', column: 'code' },
  ar_system_functions: { table: 'archrep.ar_system_functions', column: 'name' },
  ar_metamodel_relations: { table: 'archrep.ar_metamodel_relations', column: 'name' },
};

function integerOrNull(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function uuidOrNull(value) {
  const s = String(value || '').trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s : null;
}

function buildWhere(filters = {}) {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };

  if (filters.from) add('changed_at >= ?::timestamptz', filters.from);
  if (filters.to) add('changed_at <= ?::timestamptz', filters.to);
  if (integerOrNull(filters.actor_id)) add('actor_user_id = ?', integerOrNull(filters.actor_id));
  if (filters.entity_type) add('entity_type = ?', String(filters.entity_type));
  if (integerOrNull(filters.entity_id)) add('entity_id = ?', integerOrNull(filters.entity_id));
  if (filters.action) add('action = ?', String(filters.action));
  if (filters.source) add('source = ?', String(filters.source));
  const tx = uuidOrNull(filters.transaction_id);
  if (tx) add('transaction_id = ?::uuid', tx);
  if (filters.search) add('(entity_code ILIKE ? OR actor_login ILIKE ?)', `%${filters.search}%`);
  return { where, params };
}

function normLimit(value, fallback = 50) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(n)));
}

async function listChanges(pool, filters = {}) {
  const { where, params } = buildWhere(filters);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = normLimit(filters.limit);
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));

  const countParams = [...params];
  const countSql = `SELECT count(*)::int AS total FROM archrep.ar_change_log ${whereSql}`;
  const countValues = countParams;

  const rowsParams = [...countValues, limit, offset];
  const rows = await pool.query(
    `SELECT id, changed_at, actor_user_id, actor_login, actor_display_name, db_user,
            request_id, transaction_id, entity_type, entity_id, entity_key, entity_code,
            action, source, before, after, changed_fields, context, restorable
       FROM archrep.ar_change_log
       ${whereSql}
      ORDER BY changed_at DESC, id DESC
      LIMIT $${countValues.length + 1} OFFSET $${countValues.length + 2}`,
    rowsParams,
  );
  const totalRes = await pool.query(countSql, countValues);
  return { rows: rows.rows, total: totalRes.rows[0]?.total || 0, limit, offset };
}

async function getChange(pool, id) {
  const n = integerOrNull(id);
  if (!n) return null;
  const r = await pool.query(
    `SELECT id, changed_at, actor_user_id, actor_login, actor_display_name, db_user,
            request_id, transaction_id, entity_type, entity_id, entity_key, entity_code,
            action, source, before, after, changed_fields, context, restorable
       FROM archrep.ar_change_log WHERE id = $1`,
    [n],
  );
  return r.rows[0] || null;
}

async function entityHistory(pool, entityType, entityId, limit = 50) {
  const id = integerOrNull(entityId);
  if (!entityType || !id) return [];
  const type = String(entityType).replace(/^archrep\./, '');
  const r = await pool.query(
    `SELECT id, changed_at, actor_user_id, actor_login, actor_display_name, db_user,
            request_id, transaction_id, entity_type, entity_id, entity_key, entity_code,
            action, source, before, after, changed_fields, context, restorable
       FROM archrep.ar_change_log
      WHERE (entity_type = $1 OR entity_type = 'archrep.' || $1)
        AND (entity_id = $2 OR entity_key->>'id' = $2::text)
      ORDER BY changed_at DESC, id DESC
      LIMIT $3`,
    [type, id, normLimit(limit, 50)],
  );
  if (r.rows.length) return r.rows;

  // Совместимость со старыми записями, где entity_id не заполнился: ищем по коду.
  const meta = ENTITY_CODE_COLUMNS[type];
  if (!meta) return [];
  const codeRes = await pool.query(
    `SELECT ${meta.column}::text AS code FROM ${meta.table} WHERE id = $1`,
    [id],
  );
  const code = codeRes.rows[0]?.code;
  if (!code) return [];
  const byCode = await pool.query(
    `SELECT id, changed_at, actor_user_id, actor_login, actor_display_name, db_user,
            request_id, transaction_id, entity_type, entity_id, entity_key, entity_code,
            action, source, before, after, changed_fields, context, restorable
       FROM archrep.ar_change_log
      WHERE (entity_type = $1 OR entity_type = 'archrep.' || $1)
        AND entity_code = $2
      ORDER BY changed_at DESC, id DESC
      LIMIT $3`,
    [type, code, normLimit(limit, 50)],
  );
  return byCode.rows;
}

async function exportChanges(pool, filters = {}) {
  const { where, params } = buildWhere(filters);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const r = await pool.query(
    `SELECT id, changed_at, actor_login, actor_display_name, db_user, entity_type,
            entity_id, entity_code, action, source, changed_fields, context
       FROM archrep.ar_change_log
       ${whereSql}
      ORDER BY changed_at DESC, id DESC
      LIMIT 10000`,
    params,
  );
  return r.rows;
}

module.exports = { listChanges, getChange, entityHistory, exportChanges, buildWhere, normLimit };

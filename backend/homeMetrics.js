'use strict';

/**
 * Главная страница: мини-дашборды метрик каталога (docs/home-dashboard-metrics.md, issue #172).
 *
 * Принципы:
 *  - состав дашбордов зафиксирован в коде (решение владельца);
 *  - охват расчёта (ИС компании) — ИС с указанной организацией-владельцем без модулей;
 *  - метрики считаются на сервере; право на сводку — dashboard_metrics:read;
 *  - дрилдаун — ссылка у каждого показателя; формируется здесь и только при наличии
 *    права соответствующего реестра (иначе href=null + lockReason).
 */

const EMPTY_LABEL = '(пусто)';
const OPERATIONAL_STATUSES = ['В промышленной эксплуатации', 'В опытной эксплуатации'];
const THRESHOLDS = { bad: 50, warn: 10 };

const COLORS = {
  green: '#2f8f5b',
  green2: '#4ba36b',
  lgreen: '#86c9a0',
  darkgreen: '#15803d',
  orange: '#d97706',
  yellow: '#e0a526',
  grey: '#b4b9c7',
  slate: '#cbd5e1',
};

/** Порог severity: bad > 50%, warn 10–50%, иначе ok. */
function severityFor(percent) {
  if (percent == null || !Number.isFinite(percent)) return 'ok';
  if (percent > THRESHOLDS.bad) return 'bad';
  if (percent >= THRESHOLDS.warn) return 'warn';
  return 'ok';
}

function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function normPerms(permissions) {
  if (!permissions) return new Set();
  if (permissions instanceof Set) return permissions;
  return new Set(Array.isArray(permissions) ? permissions : []);
}

/** Фильтр-состояние колонки реестра (тот же формат, что в cookie ar_filters_<tableId>). */
function subset(type, values) {
  return { type, mode: 'subset', selected: values };
}
function boolFilter(value) {
  return subset('bool', [value]);
}
function emptyEnum() {
  return subset('enum', [EMPTY_LABEL]);
}
function emptyText() {
  return { type: 'text', contains: EMPTY_LABEL };
}

function compactFilters(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v != null) out[k] = v;
  }
  return out;
}

/**
 * Собирает href перехода в реестр: путь + ?flt=<JSON filterState>.
 * Если права на реестр нет — href=null и lockReason.
 */
function buildHref(perms, path, permission, filterState) {
  if (!perms.has(permission)) {
    return { href: null, lockReason: `Нужно право ${permission}` };
  }
  const flt = compactFilters(filterState);
  const hasFlt = Object.keys(flt).length > 0;
  const url = hasFlt ? `${path}?flt=${encodeURIComponent(JSON.stringify(flt))}` : path;
  return { href: url, lockReason: null };
}

function item(key, label, value, extra = {}) {
  return { key, label, value, ...extra };
}
const SQL_SYSTEMS_PARTITION = `
  SELECT
    count(*)::int AS total,
    count(*) FILTER (WHERE s.parent_ar_systems_id IS NULL)::int AS roots,
    count(*) FILTER (WHERE s.parent_ar_systems_id IS NOT NULL)::int AS modules,
    count(*) FILTER (WHERE s.external_system IS TRUE)::int AS external,
    count(*) FILTER (WHERE s.parent_ar_systems_id IS NULL AND s.owner_ar_organization_units_id IS NOT NULL)::int AS base,
    count(*) FILTER (WHERE s.parent_ar_systems_id IS NULL AND s.owner_ar_organization_units_id IS NOT NULL
                       AND s.external_system IS NOT TRUE)::int AS base_company,
    count(*) FILTER (WHERE s.parent_ar_systems_id IS NOT NULL AND s.external_system IS NOT TRUE)::int AS modules_internal,
    count(*) FILTER (WHERE s.parent_ar_systems_id IS NULL AND s.owner_ar_organization_units_id IS NULL
                       AND s.external_system IS NOT TRUE)::int AS roots_no_owner_internal,
    count(*) FILTER (WHERE s.parent_ar_systems_id IS NULL AND s.owner_ar_organization_units_id IS NULL)::int AS roots_no_owner
  FROM archrep.ar_systems s
`;

const SQL_SYSTEMS_BASE = `
  SELECT
    s.id,
    COALESCE(st.name, '') AS status,
    COALESCE(cr.name, '') AS criticality,
    COALESCE(ht.name, '') AS hosting,
    COALESCE(ou.name, '') AS owner_org,
    (s.nma_inventory_number IS NULL OR btrim(s.nma_inventory_number) = '') AS no_nma,
    (s.rto_hours IS NULL OR s.rpo_hours IS NULL OR s.sla_availability_pct IS NULL) AS no_continuity,
    (s.rto_hours IS NULL AND s.rpo_hours IS NULL AND s.sla_availability_pct IS NULL) AS no_continuity_all,
    (s.backup_configured IS NOT TRUE) AS no_backup,
    (s.last_restore_test_date IS NULL) AS no_restore_date,
    (s.description IS NULL OR btrim(s.description) = '') AS no_description,
    (s.business_lead_employee_id IS NULL) AS no_business_lead,
    (s.it_lead_employee_id IS NULL) AS no_it_lead,
    EXISTS (SELECT 1 FROM archrep.ar_metamodel_relations r
             WHERE r.relation_type = 'system_business_service'
               AND r.from_entity_type = 'system' AND r.from_entity_id = s.id) AS has_business_services,
    EXISTS (SELECT 1 FROM archrep.ar_metamodel_relations r
             WHERE r.relation_type = 'system_business_function'
               AND r.from_entity_type = 'system' AND r.from_entity_id = s.id) AS has_business_functions,
    EXISTS (SELECT 1 FROM archrep.ar_integration_flows f
             WHERE f.source_ar_systems_id = s.id OR f.target_ar_systems_id = s.id) AS has_flows,
    EXISTS (SELECT 1 FROM archrep.ar_metamodel_relations r
             WHERE r.relation_type IN ('system_infrastructure', 'subsystem_infrastructure')
               AND r.from_entity_type IN ('system', 'subsystem') AND r.from_entity_id = s.id) AS has_infrastructure,
    (btrim(COALESCE(s.technologies, '')) <> ''
       OR EXISTS (SELECT 1 FROM archrep.ar_metamodel_relations r
                   WHERE r.to_entity_type = 'technology'
                     AND r.from_entity_id = s.id
                     AND r.from_entity_type IN ('system', 'subsystem')
                     AND r.relation_type IN ('system_technology', 'module_technology'))) AS has_technologies
  FROM archrep.ar_systems s
  LEFT JOIN archrep.ar_system_statuses st ON st.id = s.ar_system_statuses_id
  LEFT JOIN archrep.ar_system_criticalities cr ON cr.id = s.ar_system_criticalities_id
  LEFT JOIN archrep.ar_system_hosting_types ht ON ht.id = s.ar_system_hosting_types_id
  LEFT JOIN archrep.ar_organization_units ou ON ou.id = s.owner_ar_organization_units_id
  WHERE s.parent_ar_systems_id IS NULL AND s.owner_ar_organization_units_id IS NOT NULL
`;

const SQL_FLOWS = `
  SELECT
    (COALESCE(st_s.name, '') IN ('В промышленной эксплуатации', 'В опытной эксплуатации')) AS src_oper,
    (COALESCE(st_t.name, '') IN ('В промышленной эксплуатации', 'В опытной эксплуатации')) AS tgt_oper,
    COALESCE(s.external_system, false) AS src_ext,
    COALESCE(t.external_system, false) AS tgt_ext,
    (f.periodicity IS NULL OR btrim(f.periodicity) = '') AS no_periodicity,
    (f.transfer_method IS NULL OR btrim(f.transfer_method) = '') AS no_transfer_method,
    (f.ar_integration_flow_event_types_id IS NULL) AS no_event_type
  FROM archrep.ar_integration_flows f
  LEFT JOIN archrep.ar_systems s ON s.id = f.source_ar_systems_id
  LEFT JOIN archrep.ar_system_statuses st_s ON st_s.id = s.ar_system_statuses_id
  LEFT JOIN archrep.ar_systems t ON t.id = f.target_ar_systems_id
  LEFT JOIN archrep.ar_system_statuses st_t ON st_t.id = t.ar_system_statuses_id
`;

const SQL_TECHNOLOGIES = `
  SELECT
    COALESCE(tt.name, '') AS type_name,
    t.domestic_flag,
    COALESCE(t.radar_include_flag, false) AS radar,
    EXISTS (
      SELECT 1
        FROM archrep.ar_metamodel_relations r
        JOIN archrep.ar_systems ls ON ls.id = r.from_entity_id
        LEFT JOIN archrep.ar_systems lp ON lp.id = ls.parent_ar_systems_id
       WHERE r.to_entity_type = 'technology'
         AND r.to_entity_id = t.id
         AND r.from_entity_type IN ('system', 'subsystem')
         AND r.relation_type IN ('system_technology', 'module_technology')
         AND (
           (lp.id IS NOT NULL AND lp.parent_ar_systems_id IS NULL AND lp.owner_ar_organization_units_id IS NOT NULL)
           OR (lp.id IS NULL AND ls.parent_ar_systems_id IS NULL AND ls.owner_ar_organization_units_id IS NOT NULL)
         )
    ) AS used_base
  FROM archrep.ar_technologies t
  LEFT JOIN archrep.ar_technology_types tt ON tt.id = t.technology_types_id
`;

const SQL_WEB_RESOURCES = `
  SELECT COALESCE(st.code, '') AS stage_code, COALESCE(st.name, '') AS stage_name, count(*)::int AS c
  FROM archrep.ar_web_resources w
  LEFT JOIN archrep.ar_web_resource_stage_types st ON st.id = w.ar_web_resource_stage_types_id
  GROUP BY 1, 2
`;
const SQL_CERTIFICATES = `
  SELECT count(*)::int AS total,
    count(*) FILTER (WHERE expires_at IS NOT NULL AND expires_at < current_date)::int AS expired,
    count(*) FILTER (WHERE expires_at IS NOT NULL AND expires_at >= current_date AND expires_at <= current_date + 30)::int AS le30,
    count(*) FILTER (WHERE expires_at IS NOT NULL AND expires_at >= current_date AND expires_at <= current_date + 90)::int AS le90
  FROM archrep.ar_certificates
`;

const SQL_DOMAINS = `
  SELECT count(*)::int AS total,
    count(*) FILTER (WHERE expires_at IS NOT NULL AND expires_at < current_date)::int AS expired,
    count(*) FILTER (WHERE expires_at IS NOT NULL AND expires_at >= current_date AND expires_at <= current_date + 30)::int AS le30,
    count(*) FILTER (WHERE expires_at IS NOT NULL AND expires_at >= current_date AND expires_at <= current_date + 90)::int AS le90
  FROM archrep.ar_domains
`;

const SQL_GAPS = `
  SELECT count(*)::int AS total,
    count(*) FILTER (WHERE resolved_date IS NULL)::int AS open,
    count(*) FILTER (WHERE resolved_date IS NOT NULL)::int AS closed,
    count(*) FILTER (WHERE resolved_date IS NULL AND target_date IS NOT NULL AND target_date < current_date)::int AS overdue
  FROM archrep.ar_gaps
`;

const SQL_INFRASTRUCTURE = `
  SELECT count(*)::int AS total,
    count(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM archrep.ar_metamodel_relations r
       WHERE r.relation_type IN ('system_infrastructure', 'subsystem_infrastructure')
         AND r.from_entity_type IN ('system', 'subsystem')
         AND r.to_entity_type = 'infrastructure_object'
         AND r.to_entity_id = i.id
    ))::int AS with_systems
  FROM archrep.ar_infrastructure_objects i
`;

const SQL_AUDIT_AUTHORS = `
  SELECT COALESCE(NULLIF(btrim(actor_display_name), ''), NULLIF(btrim(actor_login), ''), 'система') AS label,
         count(*)::int AS c
  FROM archrep.ar_change_log
  WHERE changed_at >= now() - interval '7 days'
  GROUP BY 1
  ORDER BY c DESC, label
  LIMIT 8
`;

const SQL_AUDIT_ENTITIES = `
  SELECT COALESCE(et.name, l.entity_type, '—') AS label, l.entity_type AS code, count(*)::int AS c
  FROM archrep.ar_change_log l
  LEFT JOIN archrep.ar_metamodel_entity_types et ON et.code = l.entity_type
  WHERE l.changed_at >= now() - interval '7 days'
  GROUP BY 1, 2
  ORDER BY c DESC
  LIMIT 8
`;

/** Общее число изменений за 7 дней (знаменатель для №17–№18; строки по группам — с LIMIT). */
const SQL_AUDIT_TOTAL = `
  SELECT count(*)::int AS c
  FROM archrep.ar_change_log
  WHERE changed_at >= now() - interval '7 days'
`;

async function loadData(pool) {
  const rows = async (sql) => (await pool.query(sql)).rows;
  const [partition, baseSystems, flows, tech, web, certs, domains, gaps, infra, auditAuthors, auditEntities, auditTotal] = await Promise.all([
    rows(SQL_SYSTEMS_PARTITION),
    rows(SQL_SYSTEMS_BASE),
    rows(SQL_FLOWS),
    rows(SQL_TECHNOLOGIES),
    rows(SQL_WEB_RESOURCES),
    rows(SQL_CERTIFICATES),
    rows(SQL_DOMAINS),
    rows(SQL_GAPS),
    rows(SQL_INFRASTRUCTURE),
    rows(SQL_AUDIT_AUTHORS),
    rows(SQL_AUDIT_ENTITIES),
    rows(SQL_AUDIT_TOTAL),
  ]);
  return {
    part: partition[0] || {},
    baseSystems,
    flows,
    tech,
    web,
    certs: certs[0] || {},
    domains: domains[0] || {},
    gaps: gaps[0] || {},
    infra: infra[0] || {},
    auditAuthors,
    auditEntities,
    auditTotal: (auditTotal[0] || {}).c || 0,
  };
}
const REG = {
  systems: { path: '/systems', perm: 'system:read' },
  flows: { path: '/integrations', perm: 'integration_flow:read' },
  tech: { path: '/technologies', perm: 'technology:read' },
  web: { path: '/web-resources', perm: 'web_resource:read' },
  certs: { path: '/certificates', perm: 'certificate:read' },
  domains: { path: '/domains', perm: 'domain:read' },
  gaps: { path: '/architecture-debt', perm: 'gap:read' },
  infra: { path: '/infrastructure', perm: 'infrastructure:read' },
  audit: { path: '/settings/administration/audit', perm: 'audit:read' },
};

const PALETTE = [COLORS.green, COLORS.green2, COLORS.lgreen, COLORS.orange, COLORS.yellow, COLORS.grey, COLORS.slate];
const CRIT_COLORS = {
  'Office productivity': COLORS.lgreen,
  'Business operational': COLORS.green2,
  'Business critical': COLORS.darkgreen,
};

function drill(perms, reg, filters) {
  return buildHref(perms, reg.path, reg.perm, filters);
}

function countValues(list, pick) {
  const m = new Map();
  for (const x of list) {
    const k = pick(x);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'ru'));
}

function countFlag(list, flag) {
  let n = 0;
  for (const x of list) if (x[flag]) n += 1;
  return n;
}

function statusColor(name) {
  if (OPERATIONAL_STATUSES.includes(name)) return COLORS.green;
  if (/планир|процесс|проектир|опытн/i.test(name)) return COLORS.orange;
  return COLORS.grey;
}

function buildSystemsDonut(d, perms) {
  const p = d.part || {};
  const total = p.total || 0;
  const baseExternal = (p.base || 0) - (p.base_company || 0);
  const items = [
    item('base_company', 'ИС компании', p.base_company || 0, {
      color: COLORS.green,
      ...drill(perms, REG.systems, { is_company: boolFilter('Да') }),
    }),
    item('external', 'внешние ИС', p.external || 0, {
      color: COLORS.orange,
      ...drill(perms, REG.systems, { external_system: boolFilter('Да') }),
    }),
    item('modules_internal', 'модули ИС', p.modules_internal || 0, {
      color: COLORS.lgreen,
      ...drill(perms, REG.systems, { is_module: boolFilter('Да'), external_system: boolFilter('Нет') }),
    }),
    item('roots_no_owner', 'ИС без организации-владельца', p.roots_no_owner_internal || 0, {
      color: COLORS.grey,
      ...drill(perms, REG.systems, {
        is_module: boolFilter('Нет'),
        external_system: boolFilter('Нет'),
        owner_organization_name: emptyEnum(),
      }),
    }),
  ];
  return {
    number: 1,
    code: 'systems',
    kind: 'donut',
    title: 'Информационные системы',
    center: { value: total, caption: 'всего систем' },
    total,
    items,
    note: `Состав и качество считаются по ИС с указанной организацией-владельцем — ${p.base || 0}, включая ${baseExternal} внешних.`,
  };
}

function buildFlowsDonut(d, perms) {
  const oper = d.flows.filter((f) => f.src_oper && f.tgt_oper);
  const internal = oper.filter((f) => !f.src_ext && !f.tgt_ext).length;
  const withExt = oper.length - internal;
  return {
    number: 2,
    code: 'flows',
    kind: 'donut',
    title: 'Интеграционные потоки',
    center: { value: oper.length, caption: 'потоков в эксплуатации' },
    total: oper.length,
    items: [
      item('internal', 'между внутренними системами', internal, {
        color: COLORS.green,
        ...drill(perms, REG.flows, null),
      }),
      item('external', 'с внешними системами', withExt, {
        color: COLORS.orange,
        ...drill(perms, REG.flows, null),
      }),
    ],
    note: `Всего потоков в реестре — ${d.flows.length}; учтены потоки, у которых обе системы в промышленной или опытной эксплуатации.`,
  };
}

function buildTechDonut(d, perms) {
  const total = d.tech.length;
  const used = countFlag(d.tech, 'used_base');
  const unused = total - used;
  return {
    number: 3,
    code: 'technologies',
    kind: 'donut',
    title: 'Технологии',
    center: { value: total, caption: 'технологий' },
    total,
    items: [
      item('used', 'используются в ИС компании', used, {
        color: COLORS.green,
        ...drill(perms, REG.tech, null),
      }),
      item('unused', 'не используются в ИС компании', unused, {
        color: COLORS.grey,
        ...drill(perms, REG.tech, null),
      }),
    ],
    note: 'Связь «ИС ↔ технология» — в ar_metamodel_relations (system_technology / module_technology).',
  };
}

function buildStatusDonut(d, perms) {
  const total = d.baseSystems.length;
  const rows = countValues(d.baseSystems, (s) => (s.status || '').trim() || 'не указан');
  const top = rows.slice(0, 6);
  const rest = rows.slice(6);
  const items = top.map(([label, value]) =>
    item(label, label, value, {
      color: statusColor(label),
      ...drill(
        perms,
        REG.systems,
        label === 'не указан' ? { status: emptyEnum() } : { status: subset('enum', [label]) },
      ),
    }),
  );
  if (rest.length) {
    const sum = rest.reduce((acc, [, v]) => acc + v, 0);
    items.push(item('other', `прочие (${rest.length})`, sum, { color: COLORS.grey, ...drill(perms, REG.systems, null) }));
  }
  return {
    number: 4,
    code: 'systems_status',
    kind: 'donut',
    title: 'Статусы ИС компании',
    center: { value: total, caption: 'ИС компании' },
    total,
    items,
    note: 'Легенда: 6 крупнейших статусов + «прочие»; полный список — в реестре ИС.',
  };
}
function buildCriticalityDonut(d, perms) {
  const total = d.baseSystems.length;
  const rows = countValues(d.baseSystems, (s) => (s.criticality || '').trim() || 'не указана');
  const unknown = rows.find(([l]) => l === 'не указана')?.[1] || 0;
  return {
    number: 5,
    code: 'systems_criticality',
    kind: 'donut',
    title: 'Критичность ИС компании',
    center: { value: pct(unknown, total), suffix: '%', caption: 'без критичности' },
    total,
    items: rows.map(([label, value], i) =>
      item(label, label, value, {
        color: label === 'не указана' ? COLORS.slate : CRIT_COLORS[label] || PALETTE[i % PALETTE.length],
        ...drill(
          perms,
          REG.systems,
          label === 'не указана' ? { criticality: emptyEnum() } : { criticality: subset('enum', [label]) },
        ),
      }),
    ),
  };
}

function buildHostingDonut(d, perms) {
  const total = d.baseSystems.length;
  const rows = countValues(d.baseSystems, (s) => (s.hosting || '').trim() || 'не указан');
  return {
    number: 6,
    code: 'systems_hosting',
    kind: 'donut',
    title: 'Хостинг ИС компании',
    center: { value: total, caption: 'ИС компании' },
    total,
    items: rows.map(([label, value], i) =>
      item(label, label, value, {
        color: label === 'не указан' ? COLORS.slate : PALETTE[i % PALETTE.length],
        ...drill(
          perms,
          REG.systems,
          label === 'не указан' ? { hosting: emptyEnum() } : { hosting: subset('enum', [label]) },
        ),
      }),
    ),
  };
}

function buildOwnerDonut(d, perms) {
  const total = d.baseSystems.length;
  const rows = countValues(d.baseSystems, (s) => (s.owner_org || '').trim() || 'не указана');
  const top = rows.slice(0, 6);
  const rest = rows.slice(6);
  const items = top.map(([label, value], i) =>
    item(label, label, value, {
      color: label === 'не указана' ? COLORS.slate : PALETTE[i % PALETTE.length],
      ...drill(
        perms,
        REG.systems,
        label === 'не указана'
          ? { owner_organization_name: emptyEnum() }
          : { owner_organization_name: subset('enum', [label]) },
      ),
    }),
  );
  if (rest.length) {
    const sum = rest.reduce((acc, [, v]) => acc + v, 0);
    items.push(item('other', `прочие (${rest.length})`, sum, { color: COLORS.grey, ...drill(perms, REG.systems, null) }));
  }
  return {
    number: 7,
    code: 'systems_owner',
    kind: 'donut',
    title: 'Организация-владелец ИС',
    center: { value: rows.length, caption: 'организаций' },
    total,
    items,
  };
}

function buildSystemsQuality(d, perms) {
  const rows = d.baseSystems;
  const total = rows.length;
  const none = (flag) => rows.filter((s) => !s[flag]).length;
  const fullyEmptyContinuity = countFlag(rows, 'no_continuity_all');
  const noItLead = countFlag(rows, 'no_it_lead');
  const defs = [
    { key: 'no_nma', label: 'Без инвентарного номера НМА', value: countFlag(rows, 'no_nma'), filters: { nma_inventory_number: emptyText() } },
    {
      key: 'no_continuity',
      label: 'Без непрерывности (RTO/RPO/SLA)',
      value: countFlag(rows, 'no_continuity'),
      sub: `полностью пусто — ${fullyEmptyContinuity}`,
      filters: { has_continuity: boolFilter('Нет') },
    },
    { key: 'no_services', label: 'Без привязки к бизнес-сервисам (продуктам)', value: none('has_business_services'), filters: { has_business_services: boolFilter('Нет') } },
    { key: 'no_restore_test', label: 'Нет даты теста восстановления', value: countFlag(rows, 'no_restore_date'), filters: { last_restore_test_date: emptyText() } },
    {
      key: 'no_backup',
      label: 'Резервное копирование не настроено',
      value: countFlag(rows, 'no_backup'),
      filters: { backup_configured: subset('bool', ['Нет', EMPTY_LABEL]) },
    },
    { key: 'no_flows', label: 'Без единого интеграционного потока', value: none('has_flows'), filters: { has_flows: boolFilter('Нет') } },
    { key: 'no_bf', label: 'Без привязки к бизнес-функциям', value: none('has_business_functions'), filters: { has_business_functions: boolFilter('Нет') } },
    { key: 'no_tech', label: 'Без технологий', value: none('has_technologies'), sub: 'ни текстового поля, ни связей', filters: { has_technologies: boolFilter('Нет') } },
    { key: 'no_description', label: 'Нет описания', value: countFlag(rows, 'no_description'), filters: { description: emptyText() } },
    {
      key: 'no_business_lead',
      label: 'Нет бизнес-лида',
      value: countFlag(rows, 'no_business_lead'),
      sub: noItLead === 0 ? 'ИТ-лид заполнен у всех' : undefined,
      filters: { business_lead_employee_name: emptyEnum() },
    },
  ];
  const items = defs
    .map((def) => {
      const percent = pct(def.value, total);
      return item(def.key, def.label, def.value, {
        percent,
        severity: severityFor(percent),
        ...(def.sub ? { sub: def.sub } : {}),
        ...drill(perms, REG.systems, def.filters),
      });
    })
    .sort((a, b) => b.percent - a.percent);
  return {
    number: 8,
    code: 'systems_quality',
    kind: 'thresholds',
    title: 'Пробелы в карточке ИС компании',
    total,
    items,
    note: 'Порог: красный > 50 %, жёлтый 10–50 %, зелёный < 10 %.',
  };
}
function buildTechTypesBars(d, perms) {
  const total = d.tech.length;
  const rows = countValues(d.tech, (t) => (t.type_name || '').trim() || 'не указан');
  const unknownCount = rows.find(([l]) => l === 'не указан')?.[1] || 0;
  return {
    number: 9,
    code: 'tech_types',
    kind: 'bars',
    title: 'Типы технологий',
    total,
    items: rows.map(([label, value], i) =>
      item(label, label, value, {
        color: label === 'не указан' ? COLORS.slate : PALETTE[i % PALETTE.length],
        ...drill(
          perms,
          REG.tech,
          label === 'не указан'
            ? { technology_type_name: emptyEnum() }
            : { technology_type_name: subset('enum', [label]) },
        ),
      }),
    ),
    note: `Всего ${total} технологии; «не указан» — ${pct(unknownCount, total)} % (тип не заполнен).`,
  };
}

function buildTechOriginStack(d, perms) {
  const total = d.tech.length;
  const domestic = d.tech.filter((t) => t.domestic_flag === true).length;
  const foreign = d.tech.filter((t) => t.domestic_flag === false).length;
  const unknown = total - domestic - foreign;
  return {
    number: 10,
    code: 'tech_origin',
    kind: 'stack',
    title: 'Происхождение технологий',
    total,
    items: [
      item('domestic', 'отечественные', domestic, {
        color: COLORS.green,
        ...drill(perms, REG.tech, { domestic_flag: subset('bool', ['Да']) }),
      }),
      item('foreign', 'иностранные', foreign, {
        color: COLORS.orange,
        ...drill(perms, REG.tech, { domestic_flag: subset('bool', ['Нет']) }),
      }),
      item('unknown', 'не указано', unknown, {
        color: COLORS.slate,
        ...drill(perms, REG.tech, { domestic_flag: subset('bool', [EMPTY_LABEL]) }),
      }),
    ],
    note: `В техрадаре — ${countFlag(d.tech, 'radar')} из ${total}.`,
  };
}

function buildInfrastructureThresholds(d, perms) {
  const baseTotal = d.baseSystems.length;
  const baseWithout = d.baseSystems.filter((s) => !s.has_infrastructure).length;
  const infraTotal = d.infra.total || 0;
  const infraWithout = infraTotal - (d.infra.with_systems || 0);
  const mk = (key, label, value, total, reg, filters, sub) => {
    const percent = pct(value, total);
    return item(key, label, value, {
      percent,
      total,
      sub,
      severity: severityFor(percent),
      ...drill(perms, reg, filters),
    });
  };
  return {
    number: 11,
    code: 'infrastructure',
    kind: 'thresholds',
    title: 'Инфраструктура (NetBox): связь с ИС',
    total: baseTotal,
    items: [
      mk(
        'base_without_infra',
        'ИС компании без инфраструктуры',
        baseWithout,
        baseTotal,
        REG.systems,
        { has_infrastructure: boolFilter('Нет') },
        'нет ни одного объекта',
      ),
      mk(
        'infra_without_systems',
        'Инфраструктура без систем',
        infraWithout,
        infraTotal,
        REG.infra,
        null,
        'объект не привязан ни к одной ИС',
      ),
    ],
  };
}

function buildFlowsQuality(d, perms) {
  const oper = d.flows.filter((f) => f.src_oper && f.tgt_oper);
  const total = oper.length;
  const defs = [
    {
      key: 'no_event_type',
      label: 'Не заполнен тип инициирующего события',
      value: countFlag(oper, 'no_event_type'),
      filters: { event_type_name: emptyEnum() },
    },
    {
      key: 'no_periodicity',
      label: 'Не заполнена периодичность',
      value: countFlag(oper, 'no_periodicity'),
      filters: { periodicity: emptyEnum() },
    },
    {
      key: 'no_transfer_method',
      label: 'Не заполнен способ передачи',
      value: countFlag(oper, 'no_transfer_method'),
      filters: { transfer_method: emptyEnum() },
    },
  ];
  const items = defs
    .map((def) => {
      const percent = pct(def.value, total);
      return item(def.key, def.label, def.value, {
        percent,
        total,
        severity: severityFor(percent),
        ...drill(perms, REG.flows, def.filters),
      });
    })
    .sort((a, b) => b.percent - a.percent);
  return {
    number: 12,
    code: 'flows_quality',
    kind: 'thresholds',
    title: 'Интеграционные потоки: незаполненные атрибуты',
    total,
    items,
    note: `Учтены потоки в эксплуатации — ${total} (всего в реестре ${d.flows.length}). Поля «протокол» в модели нет: есть периодичность, способ передачи, тип инициирующего события, передаваемые данные.`,
  };
}
function buildWebResourcesTiles(d, perms) {
  const rows = d.web || [];
  const total = rows.reduce((acc, r) => acc + (r.c || 0), 0);
  const items = rows
    .map((r) => {
      const raw = `${r.stage_code || ''} ${r.stage_name || ''}`.toLowerCase();
      const isTest = /test|stage|тест|стэнд|стенд/.test(raw);
      const label = isTest ? 'тест/стэйдж' : /prod|прод/.test(raw) ? 'прод' : r.stage_name || r.stage_code || 'не указан';
      const stageValue = r.stage_name || r.stage_code;
      return item(r.stage_code || label, label, r.c || 0, {
        tone: isTest ? 'warn' : 'ok',
        ...drill(perms, REG.web, stageValue ? { stage_type_name: subset('enum', [stageValue]) } : null),
      });
    })
    .sort((a, b) => b.value - a.value);
  items.push(item('all', 'всего', total, { tone: 'grey', ...drill(perms, REG.web, null) }));
  return {
    number: 13,
    code: 'web_resources',
    kind: 'tiles',
    title: 'Веб-ресурсы',
    value: total,
    total,
    items,
  };
}

function buildExpiryTiles(data, perms, number, code, title, reg) {
  const total = data.total || 0;
  const le30 = data.le30 || 0;
  const le90 = data.le90 || 0;
  const expired = data.expired || 0;
  return {
    number,
    code,
    kind: 'tiles',
    title,
    value: total,
    total,
    items: [
      item('le30', '≤30 дн', le30, { tone: le30 > 0 ? 'bad' : 'ok', ...drill(perms, reg, null) }),
      item('le90', '≤90 дн', le90, { tone: le90 > 0 ? 'warn' : 'ok', ...drill(perms, reg, null) }),
      item('expired', 'истекли', expired, { tone: expired > 0 ? 'bad' : 'ok', ...drill(perms, reg, null) }),
      item('all', 'всего', total, { tone: 'grey', ...drill(perms, reg, null) }),
    ],
  };
}

function buildGapsTiles(d, perms) {
  const g = d.gaps || {};
  const total = g.total || 0;
  const overdue = g.overdue || 0;
  return {
    number: 16,
    code: 'gaps',
    kind: 'tiles',
    title: 'Архитектурный долг (разрывы)',
    value: total,
    total,
    items: [
      item('open', 'открытые', g.open || 0, {
        tone: 'warn',
        ...drill(perms, REG.gaps, { resolved_date: emptyText() }),
      }),
      item('overdue', 'просроченные', overdue, { tone: overdue > 0 ? 'bad' : 'ok', ...drill(perms, REG.gaps, null) }),
      item('closed', 'закрытые', g.closed || 0, { tone: 'ok', ...drill(perms, REG.gaps, null) }),
    ],
  };
}

/**
 * Ссылка в журнал аудита: данные №17–№18 считаются при dashboard_metrics:read,
 * а переход в журнал — только при audit:read (иначе замок).
 */
function auditHref(perms, query) {
  if (!perms.has(REG.audit.perm)) {
    return { href: null, lockReason: `Нужно право ${REG.audit.perm}` };
  }
  return { href: query ? `${REG.audit.path}?${query}` : REG.audit.path, lockReason: null };
}

/** Легенда донатов аудита: топ-6 + «прочие» (в сумму прочих входит всё, что не попало в топ). */
function auditItems(rows, total, perms, toItem) {
  const top = rows.slice(0, 6);
  const items = top.map((r, i) => toItem(r, i));
  const shown = top.reduce((acc, r) => acc + (r.c || 0), 0);
  const rest = total - shown;
  if (rows.length > 0 && rest > 0) {
    items.push(item('other', 'прочие', rest, { color: COLORS.grey, ...auditHref(perms, '') }));
  }
  return items;
}

function buildAuditAuthors(d, perms) {
  const rows = d.auditAuthors || [];
  const total = d.auditTotal || rows.reduce((acc, r) => acc + (r.c || 0), 0);
  return {
    number: 17,
    code: 'audit_authors',
    kind: 'donut',
    title: 'Изменения за 7 дней: авторы',
    center: { value: total, caption: 'изменений за 7 дней' },
    total,
    items: auditItems(rows, total, perms, (r, i) =>
      item(r.label, r.label, r.c || 0, {
        color: PALETTE[i % PALETTE.length],
        ...auditHref(perms, `search=${encodeURIComponent(r.label)}`),
      }),
    ),
    note: rows.length
      ? 'Числа показаны по праву dashboard_metrics:read; переход в журнал — только при audit:read.'
      : 'За последние 7 дней изменений в журнале нет.',
  };
}

function buildAuditEntities(d, perms) {
  const rows = d.auditEntities || [];
  const total = d.auditTotal || rows.reduce((acc, r) => acc + (r.c || 0), 0);
  return {
    number: 18,
    code: 'audit_entities',
    kind: 'donut',
    title: 'Изменения за 7 дней: типы сущностей',
    center: { value: total, caption: 'изменений за 7 дней' },
    total,
    items: auditItems(rows, total, perms, (r, i) =>
      item(r.code || r.label, r.label, r.c || 0, {
        color: PALETTE[i % PALETTE.length],
        ...auditHref(perms, `entity_type=${encodeURIComponent(r.code || '')}`),
      }),
    ),
    note: rows.length
      ? 'Числа показаны по праву dashboard_metrics:read; переход в журнал — только при audit:read.'
      : 'За последние 7 дней изменений в журнале нет.',
  };
}
/** Ширина карточки в 12-колоночной сетке главной (docs/home-dashboard-metrics.md §7, вариант A). */
const DASH_SPANS = {
  systems: 4,
  flows: 4,
  technologies: 4,
  systems_status: 3,
  systems_criticality: 3,
  systems_hosting: 3,
  systems_owner: 3,
  systems_quality: 12,
  flows_quality: 6,
  infrastructure: 6,
  tech_types: 6,
  tech_origin: 6,
  web_resources: 3,
  certificates: 3,
  domains: 3,
  gaps: 3,
  audit_authors: 6,
  audit_entities: 6,
};

/** Секции главной: в каждом ряду — карточки одного типа (донаты / пороги / бары / плитки). */
const SECTIONS = [
  { title: 'Объём каталога', codes: ['systems', 'flows', 'technologies'] },
  {
    title: 'Информационные системы компании',
    codes: ['systems_status', 'systems_criticality', 'systems_hosting', 'systems_owner'],
  },
  { title: 'Качество данных ИС компании', codes: ['systems_quality'] },
  { title: 'Потоки и инфраструктура', codes: ['flows_quality', 'infrastructure'] },
  { title: 'Технологии', codes: ['tech_types', 'tech_origin'] },
  { title: 'Реестры и сроки', codes: ['web_resources', 'certificates', 'domains', 'gaps'] },
  { title: 'Активность журнала изменений', codes: ['audit_authors', 'audit_entities'] },
];

function buildDashboards(data, perms) {
  const dashboards = [
    buildSystemsDonut(data, perms),
    buildFlowsDonut(data, perms),
    buildTechDonut(data, perms),
    buildStatusDonut(data, perms),
    buildCriticalityDonut(data, perms),
    buildHostingDonut(data, perms),
    buildOwnerDonut(data, perms),
    buildSystemsQuality(data, perms),
    buildTechTypesBars(data, perms),
    buildTechOriginStack(data, perms),
    buildInfrastructureThresholds(data, perms),
    buildFlowsQuality(data, perms),
    buildWebResourcesTiles(data, perms),
    buildExpiryTiles(data.certs, perms, 14, 'certificates', 'Сертификаты', REG.certs),
    buildExpiryTiles(data.domains, perms, 15, 'domains', 'Домены', REG.domains),
    buildGapsTiles(data, perms),
    buildAuditAuthors(data, perms),
    buildAuditEntities(data, perms),
  ];
  for (const d of dashboards) d.span = DASH_SPANS[d.code] || 12;
  const byCode = new Map(dashboards.map((d) => [d.code, d]));
  const sections = SECTIONS.map((s) => ({
    title: s.title,
    dashboards: s.codes.map((c) => byCode.get(c)).filter(Boolean),
  }));
  return { dashboards, sections };
}

function finalize(dashboards) {
  for (const d of dashboards) {
    const total = d.total || 0;
    for (const it of d.items || []) {
      if (it.percent == null) it.percent = pct(it.value, total);
    }
  }
  return dashboards;
}

/**
 * Сводка главной страницы: 18 мини-дашбордов (docs/home-dashboard-metrics.md).
 * @param {import('pg').Pool} pool
 * @param {string[]|Set<string>} permissions права текущего пользователя
 */
async function buildHomeMetrics(pool, permissions) {
  const perms = normPerms(permissions);
  const data = await loadData(pool);
  const { dashboards, sections } = buildDashboards(data, perms);
  finalize(dashboards);
  return { generatedAt: new Date().toISOString(), dashboards, sections };
}

module.exports = {
  buildHomeMetrics,
  severityFor,
  pct,
  buildHref,
  subset,
  boolFilter,
  emptyEnum,
  emptyText,
  EMPTY_LABEL,
  THRESHOLDS,
};

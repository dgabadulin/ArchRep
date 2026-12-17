'use strict';

/**
 * Тесты сводки главной страницы (docs/home-dashboard-metrics.md, issue #172).
 * БД не нужна: pool подменяется заглушкой, SQL узнаётся по характерным маркерам.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const hm = require('../homeMetrics');

function baseRow(over = {}) {
  return {
    id: 1,
    status: 'В промышленной эксплуатации',
    criticality: '',
    hosting: '',
    owner_org: 'Орг А',
    no_nma: false,
    no_continuity: false,
    no_continuity_all: false,
    no_backup: false,
    no_restore_date: false,
    no_description: false,
    no_business_lead: false,
    no_it_lead: false,
    has_business_services: true,
    has_business_functions: true,
    has_flows: true,
    has_infrastructure: true,
    has_technologies: true,
    ...over,
  };
}

function fakePool() {
  const base = [
    baseRow({ id: 1 }),
    baseRow({ id: 2, no_nma: true, has_infrastructure: false }),
    baseRow({ id: 3, status: '', no_continuity: true, no_continuity_all: true, has_business_services: false }),
    baseRow({ id: 4, criticality: 'Business critical', hosting: 'Собственный ЦОД', owner_org: 'Орг Б' }),
  ];
  const rowsFor = (sql) => {
    if (sql.includes('count(*) FILTER (WHERE s.parent_ar_systems_id IS NULL)')) {
      return [{ total: 10, roots: 6, modules: 4, external: 2, base: 4, base_company: 3, modules_internal: 2, roots_no_owner_internal: 1, roots_no_owner: 2 }];
    }
    if (sql.includes('no_nma')) return base;
    if (sql.includes('src_oper')) {
      return [
        { src_oper: true, tgt_oper: true, src_ext: false, tgt_ext: false, no_periodicity: false, no_transfer_method: true, no_event_type: true },
        { src_oper: true, tgt_oper: true, src_ext: false, tgt_ext: true, no_periodicity: true, no_transfer_method: false, no_event_type: false },
        { src_oper: true, tgt_oper: false, src_ext: false, tgt_ext: false, no_periodicity: true, no_transfer_method: true, no_event_type: true },
      ];
    }
    if (sql.includes('used_base')) {
      return [
        { type_name: 'ЯП', domestic_flag: true, radar: true, used_base: true },
        { type_name: '', domestic_flag: null, radar: false, used_base: false },
      ];
    }
    if (sql.includes('ar_web_resources')) {
      return [
        { stage_code: 'prod', stage_name: 'prod', c: 2 },
        { stage_code: 'test', stage_name: 'test/stage', c: 1 },
      ];
    }
    if (sql.includes('ar_certificates')) return [{ total: 5, expired: 1, le30: 1, le90: 2 }];
    if (sql.includes('ar_domains')) return [{ total: 3, expired: 0, le30: 0, le90: 1 }];
    if (sql.includes('ar_gaps')) return [{ total: 4, open: 2, closed: 2, overdue: 1 }];
    if (sql.includes('ar_infrastructure_objects')) return [{ total: 5, with_systems: 2 }];
    if (sql.includes('actor_display_name')) return [{ label: 'Иванов И.И.', c: 3 }];
    if (sql.includes('ar_change_log l')) return [{ label: 'Информационные системы', code: 'system', c: 5 }];
    if (sql.includes('ar_change_log')) return [{ c: 5 }];
    return [];
  };
  return { query: async (sql) => ({ rows: rowsFor(sql) }) };
}

test('severityFor: пороги 10% и 50%', () => {
  assert.equal(hm.severityFor(0), 'ok');
  assert.equal(hm.severityFor(9.9), 'ok');
  assert.equal(hm.severityFor(10), 'warn');
  assert.equal(hm.severityFor(50), 'warn');
  assert.equal(hm.severityFor(50.1), 'bad');
  assert.equal(hm.severityFor(null), 'ok');
});

test('pct: доля в процентах с одним знаком', () => {
  assert.equal(hm.pct(63, 223), 28.3);
  assert.equal(hm.pct(1, 0), 0);
});

test('buildHref: без права — замок, с правом — flt в URL', () => {
  const none = hm.buildHref(new Set(), '/systems', 'system:read', { is_company: hm.boolFilter('Да') });
  assert.equal(none.href, null);
  assert.equal(none.lockReason, 'Нужно право system:read');

  const ok = hm.buildHref(new Set(['system:read']), '/systems', 'system:read', { is_company: hm.boolFilter('Да') });
  assert.ok(ok.href.startsWith('/systems?flt='));
  assert.equal(ok.lockReason, null);
  const decoded = JSON.parse(decodeURIComponent(ok.href.split('flt=')[1]));
  assert.deepEqual(decoded, { is_company: { type: 'bool', mode: 'subset', selected: ['Да'] } });
});

test('фильтры-хелперы: пустое значение и bool', () => {
  assert.deepEqual(hm.emptyEnum(), { type: 'enum', mode: 'subset', selected: ['(пусто)'] });
  assert.deepEqual(hm.emptyText(), { type: 'text', contains: '(пусто)' });
});
test('buildHomeMetrics: 18 дашбордов, нумерация и секции', async () => {
  const res = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read']);
  assert.equal(res.dashboards.length, 18);
  assert.deepEqual(
    res.dashboards.map((d) => d.number),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18],
  );
  assert.equal(res.sections.length, 7);
  assert.equal(res.sections.flatMap((s) => s.dashboards).length, 18);
});

test('№1 системы: партиция и проценты', async () => {
  const res = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read']);
  const d = res.dashboards[0];
  assert.equal(d.center.value, 10);
  assert.deepEqual(d.items.map((i) => i.value), [3, 2, 2, 1]);
  assert.equal(d.items[0].percent, 30);
});

test('№2 потоки: только «обе системы в эксплуатации»', async () => {
  const res = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read']);
  const d = res.dashboards[1];
  assert.equal(d.center.value, 2);
  assert.deepEqual(d.items.map((i) => i.value), [1, 1]);
});

test('№8 качество ИС: пробелы и severity', async () => {
  const res = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read']);
  const d = res.dashboards[7];
  assert.equal(d.total, 4);
  const nma = d.items.find((i) => i.key === 'no_nma');
  assert.equal(nma.value, 1);
  assert.equal(nma.severity, 'warn');
  assert.equal(nma.percent, 25);
  const cont = d.items.find((i) => i.key === 'no_continuity');
  assert.equal(cont.value, 1);
  assert.equal(cont.sub, 'полностью пусто — 1');
});

test('секции и ширина карточек (вариант A)', async () => {
  const res = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read']);
  for (const d of res.dashboards) assert.ok(typeof d.span === 'number' && d.span > 0, d.code);
  for (const s of res.sections) {
    assert.equal(
      s.dashboards.reduce((acc, d) => acc + d.span, 0),
      12,
      `сумма span в ряду «${s.title}» должна быть 12`,
    );
  }
  assert.equal(res.dashboards[3].kind, 'donut', '№4 статусы — донат');
});

test('№17–№18: данные есть без audit:read, но переход закрыт', async () => {
  const res = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read']);
  const authors = res.dashboards[16];
  const entities = res.dashboards[17];
  assert.equal(authors.items[0].value, 3);
  assert.equal(authors.items[0].href, null);
  assert.equal(authors.items[0].lockReason, 'Нужно право audit:read');
  assert.equal(entities.items[0].value, 5);
  assert.equal(entities.items[0].href, null);
  assert.equal(entities.items[0].lockReason, 'Нужно право audit:read');
});

test('№17–№18: с audit:read — ссылки в журнал с фильтром', async () => {
  const res = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read', 'audit:read']);
  const authors = res.dashboards[16];
  const entities = res.dashboards[17];
  assert.ok(authors.items[0].href.startsWith('/settings/administration/audit?search='));
  assert.equal(entities.items[0].href, '/settings/administration/audit?entity_type=system');
});

test('дрилдаун: ссылки только при правах реестров', async () => {
  const noPerm = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read']);
  assert.equal(noPerm.dashboards[0].items[0].href, null);
  assert.equal(noPerm.dashboards[0].items[0].lockReason, 'Нужно право system:read');

  const withPerm = await hm.buildHomeMetrics(fakePool(), ['dashboard_metrics:read', 'system:read']);
  const href = withPerm.dashboards[0].items[0].href;
  assert.ok(href.startsWith('/systems?flt='));
  assert.deepEqual(JSON.parse(decodeURIComponent(href.split('flt=')[1])), {
    is_company: { type: 'bool', mode: 'subset', selected: ['Да'] },
  });
});

test('каталог прав: dashboard_metrics:read и конвенция resource:action', () => {
  const catalog = require('../auth/permissionsCatalog');
  assert.ok(catalog.ALL_PERMISSIONS.includes('dashboard_metrics:read'));
  assert.ok(!catalog.ALL_PERMISSIONS.includes('dashboard:metrics:read'));
  for (const role of ['VIEWER', 'ARCHITECT', 'REPOSITORY_ADMIN', 'SYSTEM_ADMIN']) {
    assert.ok(catalog.ROLE_PERMISSIONS[role].includes('dashboard_metrics:read'), role);
  }
  const bad = catalog.ALL_PERMISSIONS.filter((code) => (code.match(/:/g) || []).length !== 1);
  assert.deepEqual(bad, [], 'код права должен быть resource:action (ровно одно двоеточие)');
});

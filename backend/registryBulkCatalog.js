'use strict';

/**
 * Каталог реестров для массовой правки (docs/registry-bulk-edit.md).
 *
 * Здесь только данные: таблица, права и поля. Логика (валидация, PATCH, транзакция) —
 * в registryBulk.js. `key` совпадает с ключом колонки во фронте, `column` — колонка БД.
 *
 * Правила для новых полей:
 *  • M:N-связи и вычисляемые поля не включаются;
 *  • обязательные поля БД помечаются `required: true`;
 *  • для nullable-текста ставится `emptyAsNull: true` (NULL, а не пустая строка);
 *  • списочные поля используют существующие lookup-эндпоинты (`optionsPath`).
 */

/** Текстовая колонка; по умолчанию пустое значение пишется как NULL. */
function text(key, label, column, extra = {}) {
  return { key, label, column, type: 'text', emptyAsNull: true, ...extra };
}

function textarea(key, label, column, extra = {}) {
  return { key, label, column, type: 'textarea', emptyAsNull: true, ...extra };
}

function date(key, label, column, extra = {}) {
  return { key, label, column, type: 'date', ...extra };
}

function bool(key, label, column) {
  return { key, label, column, type: 'bool' };
}

/** Списочное поле: id + существующий справочник (label — обычно name). */
function ref(key, label, column, refTable, optionsPath, extra = {}) {
  return {
    key,
    label,
    column,
    type: 'ref',
    refTable,
    optionsPath,
    optionLabel: 'name',
    ...extra,
  };
}

const ACTOR_FIELDS = [
  text('name', 'Наименование', 'name', { required: true }),
  textarea('description', 'Описание', 'description'),
  ref('organization_unit_name', 'Орг. единица', 'organization_unit_id',
    'archrep.ar_organization_units', '/api/togaf/organization-units', { search: true }),
  ref('actor_type_name', 'Тип заинтересованного лица', 'actor_type_id',
    'archrep.ar_actor_types', '/api/togaf/refs/actor-types'),
];

const BUSINESS_FUNCTION_FIELDS = [
  text('name', 'Наименование', 'name', { required: true }),
  textarea('description', 'Описание', 'description'),
  ref('owner_name', 'Владелец', 'ar_organization_units_id',
    'archrep.ar_organization_units', '/api/togaf/organization-units', { search: true }),
  ref('parent_name', 'Родитель', 'parent_id',
    'archrep.ar_business_functions', '/api/togaf/business-functions', { search: true }),
  text('category', 'Категория', 'category'),
];

const BUSINESS_SERVICE_FIELDS = [
  text('name', 'Наименование', 'name', { required: true }),
  text('fullname', 'Полное наименование', 'fullname'),
  textarea('description', 'Описание', 'description'),
  ref('owner_name', 'Владелец', 'ar_organization_units_id',
    'archrep.ar_organization_units', '/api/togaf/organization-units', { search: true }),
  ref('status_name', 'Статус', 'ar_business_service_statuses_id',
    'archrep.ar_business_service_statuses', '/api/togaf/refs/business-service-statuses'),
  text('category', 'Категория', 'category'),
];

const ORGANIZATION_UNIT_FIELDS = [
  text('name', 'Наименование', 'name', { required: true }),
  text('fullname', 'Полное наименование', 'fullname'),
  ref('category_name', 'Категория', 'organization_unit_categories_id',
    'archrep.ar_organization_unit_categories', '/api/togaf/refs/organization-unit-categories'),
  ref('parent_name', 'Родитель', 'parent_id',
    'archrep.ar_organization_units', '/api/togaf/organization-units', { search: true }),
  textarea('description', 'Описание', 'description'),
  text('leader', 'Руководитель', 'leader'),
];

const PRINCIPLE_FIELDS = [
  text('name', 'Наименование', 'name', { required: true }),
  text('statement', 'Утверждение', 'statement'),
  text('rationale', 'Обоснование', 'rationale'),
  text('implications', 'Применение', 'implications'),
  bool('is_approved', 'Утверждён', 'is_approved'),
  text('approve_document', 'Документ утверждения', 'approve_document'),
];

const ADR_PRINCIPLE_FIELDS = [
  text('name', 'Наименование', 'name', { required: true }),
  textarea('context', 'Контекст', 'context'),
  textarea('decision', 'Решение', 'decision'),
  textarea('consequences', 'Последствия', 'consequences'),
  ref('status_name', 'Статус', 'ar_adr_statuses_id',
    'archrep.ar_adr_statuses', '/api/adr-statuses'),
  text('author', 'Автор', 'author'),
];

const ADR_APPLIED_FIELDS = [
  text('task_name', 'Наименование задачи', 'task_name'),
  text('task_link', 'Ссылка на задачу', 'task_link'),
  textarea('conclusion', 'Заключение', 'conclusion'),
  ref('status_name', 'Статус', 'ar_adr_statuses_id',
    'archrep.ar_adr_statuses', '/api/adr-statuses'),
  text('author', 'Автор', 'author'),
];

const GAP_FIELDS = [
  text('name', 'Название', 'name', { required: true }),
  textarea('description', 'Описание', 'description'),
  textarea('consequences', 'Последствия', 'consequences'),
  ref('impact_level_name', 'Влияние', 'ar_impact_level_types_id',
    'archrep.ar_impact_level_types', '/api/ar-impact-level-types'),
  text('remediation_effort', 'Трудоёмкость', 'remediation_effort'),
  date('target_date', 'Целевая дата', 'target_date'),
  ref('gap_state_name', 'Состояние', 'ar_gap_states_id',
    'archrep.ar_gap_states', '/api/ar-gap-states'),
  date('resolved_date', 'Дата устранения', 'resolved_date'),
  ref('adr_status_name', 'Статус утверждения', 'ar_adr_statuses_id',
    'archrep.ar_adr_statuses', '/api/adr-statuses'),
  ref('gap_type_name', 'Тип долга', 'ar_gap_types_id',
    'archrep.ar_gap_types', '/api/ar-gap-types'),
  text('source', 'Источник', 'source'),
  text('responsible_person', 'Ответственное лицо', 'responsible_person'),
];

const DOMAIN_FIELDS = [
  text('name', 'Домен', 'name', { required: true, normalize: 'lowerTrim' }),
  ref('registrar_name', 'Регистратор', 'registrar_ar_partners_id',
    'archrep.ar_partners', '/api/partners', { search: true }),
  date('registered_at', 'Дата регистрации', 'registered_at'),
  date('expires_at', 'Дата окончания', 'expires_at'),
  ref('status_name', 'Статус', 'ar_domain_statuses_id',
    'archrep.ar_domain_statuses', '/api/togaf/domain-statuses', { required: true }),
  textarea('purpose', 'Назначение', 'purpose'),
  ref('company_name', 'Компания', 'company_ar_organization_units_id',
    'archrep.ar_organization_units', '/api/togaf/organization-units',
    { search: true, optionFilter: 'organization' }),
  ref('business_owner_name', 'Владелец от бизнеса', 'business_owner_ar_employees_id',
    'archrep.ar_employees', '/api/ar-employees', { search: true, optionLabel: 'full_name' }),
];

const CERTIFICATE_FIELDS = [
  ref('domain_name', 'Домен', 'ar_domains_id',
    'archrep.ar_domains', '/api/togaf/domains', { required: true, search: true }),
  ref('ca_name', 'Сертификационный центр', 'ca_ar_partners_id',
    'archrep.ar_partners', '/api/partners', { search: true }),
  date('issued_at', 'Дата выпуска', 'issued_at', { required: true }),
  date('expires_at', 'Дата окончания', 'expires_at', { required: true }),
  bool('wildcard_flag', 'Wildcard', 'wildcard_flag'),
  textarea('placement_url', 'Ссылка на размещение', 'placement_url'),
  ref('responsible_name', 'Ответственный', 'responsible_ar_employees_id',
    'archrep.ar_employees', '/api/ar-employees', { search: true, optionLabel: 'full_name' }),
];

const WEB_RESOURCE_FIELDS = [
  text('short_name', 'Краткое наименование', 'short_name', { required: true }),
  textarea('purpose', 'Назначение', 'purpose'),
  text('publication_url', 'Адрес публикации (URL)', 'publication_url'),
  ref('domain_name', 'Домен', 'ar_domains_id',
    'archrep.ar_domains', '/api/togaf/domains', { search: true }),
  ref('category_name', 'Категория', 'ar_web_resource_categories_id',
    'archrep.ar_web_resource_categories', '/api/togaf/web-resource-categories', { required: true }),
  ref('stage_type_name', 'Тип стенда', 'ar_web_resource_stage_types_id',
    'archrep.ar_web_resource_stage_types', '/api/togaf/web-resource-stage-types', { required: true }),
  ref('system_display_name', 'Информационная система или модуль', 'ar_systems_id',
    'archrep.ar_systems', '/api/ar-systems', { required: true, search: true }),
  text('publication_request_number', 'Номер заявки на публикацию', 'publication_request_number'),
  date('publication_date', 'Дата публикации', 'publication_date'),
  ref('status_name', 'Статус', 'ar_web_resource_statuses_id',
    'archrep.ar_web_resource_statuses', '/api/togaf/web-resource-statuses', { required: true }),
];

const INTEGRATION_FLOW_FIELDS = [
  ref('source', 'Система источник', 'source_ar_systems_id',
    'archrep.ar_systems', '/api/ar-systems', { required: true, search: true }),
  ref('target', 'Система получатель', 'target_ar_systems_id',
    'archrep.ar_systems', '/api/ar-systems', { required: true, search: true }),
  ref('event_type_name', 'Тип инициирующего события', 'ar_integration_flow_event_types_id',
    'archrep.ar_integration_flow_event_types', '/api/integration-flow-event-types'),
  textarea('periodicity', 'Периодичность', 'periodicity'),
  textarea('transferred_data', 'Передаваемые данные', 'transferred_data'),
  textarea('transfer_method', 'Способ передачи', 'transfer_method'),
  ref('status_name', 'Статус потока', 'ar_integration_flow_statuses_id',
    'archrep.ar_integration_flow_statuses', '/api/integration-flow-statuses'),
];

const SYSTEM_FUNCTION_FIELDS = [
  text('name', 'Функция', 'name', { required: true }),
  ref('system_name', 'Система', 'ar_systems_id',
    'archrep.ar_systems', '/api/ar-systems', { required: true, search: true }),
  ref('status_name', 'Статус в реестре', 'ar_system_function_statuses_id',
    'archrep.ar_system_function_statuses', '/api/system-function-statuses'),
  textarea('description', 'Примечание', 'description'),
];

const METAMODEL_RELATION_FIELDS = [
  text('name', 'Название', 'name'),
  textarea('description', 'Описание', 'description'),
];

/**
 * Реестры, подключённые к массовой правке.
 * `updatedAt: false` — у таблицы нет колонки updated_at (не добавляем её в UPDATE).
 * `parent` — самоссылка для проверки цикла (родитель не может быть потомком).
 */
const REGISTRIES = {
  technology: {
    code: 'technology',
    table: 'archrep.ar_technologies',
    readPermission: 'technology:read',
    writePermission: 'technology:write',
    bulkPermission: 'technology:bulkwrite',
    updatedAt: false,
    fields: [
      text('name', 'Название', 'name', { required: true }),
      ref('vendor_name', 'Вендор', 'vendor_ar_partners_id',
        'archrep.ar_partners', '/api/partners', { search: true }),
      ref('technology_class_name', 'Класс', 'technology_classes_id',
        'archrep.ar_technology_classes', '/api/technology-classes'),
      ref('technology_type_name', 'Тип', 'technology_types_id',
        'archrep.ar_technology_types', '/api/technology-types'),
      ref('technology_status_name', 'Статус', 'technology_statuses_id',
        'archrep.ar_technology_statuses', '/api/technology-statuses'),
      textarea('description', 'Описание', 'description'),
      text('approve_document', 'Основание для каталога', 'approve_document'),
      bool('radar_include_flag', 'В техрадаре', 'radar_include_flag'),
      bool('domestic_flag', 'Отечественное', 'domestic_flag'),
    ],
  },

  actor: {
    code: 'actor',
    table: 'archrep.ar_actors',
    readPermission: 'actor:read',
    writePermission: 'actor:write',
    bulkPermission: 'actor:bulkwrite',
    fields: ACTOR_FIELDS,
  },

  business_function: {
    code: 'business_function',
    table: 'archrep.ar_business_functions',
    readPermission: 'business_function:read',
    writePermission: 'business_function:write',
    bulkPermission: 'business_function:bulkwrite',
    parent: { column: 'parent_id', label: 'Родитель' },
    fields: BUSINESS_FUNCTION_FIELDS,
  },

  business_service: {
    code: 'business_service',
    table: 'archrep.ar_business_services',
    readPermission: 'business_service:read',
    writePermission: 'business_service:write',
    bulkPermission: 'business_service:bulkwrite',
    fields: BUSINESS_SERVICE_FIELDS,
  },

  organization_unit: {
    code: 'organization_unit',
    table: 'archrep.ar_organization_units',
    readPermission: 'organization_unit:read',
    writePermission: 'organization_unit:write',
    bulkPermission: 'organization_unit:bulkwrite',
    parent: { column: 'parent_id', label: 'Родитель' },
    fields: ORGANIZATION_UNIT_FIELDS,
  },

  principle: {
    code: 'principle',
    table: 'archrep.ar_principles',
    readPermission: 'principle:read',
    writePermission: 'principle:write',
    bulkPermission: 'principle:bulkwrite',
    updatedAt: false,
    fields: PRINCIPLE_FIELDS,
  },

  adr_principle: {
    code: 'adr_principle',
    table: 'archrep.ar_adrs_principle',
    readPermission: 'adr_principle:read',
    writePermission: 'adr_principle:write',
    bulkPermission: 'adr_principle:bulkwrite',
    fields: ADR_PRINCIPLE_FIELDS,
  },

  adr_applied: {
    code: 'adr_applied',
    table: 'archrep.ar_adrs_applied',
    readPermission: 'adr_applied:read',
    writePermission: 'adr_applied:write',
    bulkPermission: 'adr_applied:bulkwrite',
    fields: ADR_APPLIED_FIELDS,
  },

  gap: {
    code: 'gap',
    table: 'archrep.ar_gaps',
    readPermission: 'gap:read',
    writePermission: 'gap:write',
    bulkPermission: 'gap:bulkwrite',
    fields: GAP_FIELDS,
  },

  domain: {
    code: 'domain',
    table: 'archrep.ar_domains',
    readPermission: 'domain:read',
    writePermission: 'domain:write',
    bulkPermission: 'domain:bulkwrite',
    fields: DOMAIN_FIELDS,
  },

  certificate: {
    code: 'certificate',
    table: 'archrep.ar_certificates',
    readPermission: 'certificate:read',
    writePermission: 'certificate:write',
    bulkPermission: 'certificate:bulkwrite',
    fields: CERTIFICATE_FIELDS,
  },

  web_resource: {
    code: 'web_resource',
    table: 'archrep.ar_web_resources',
    readPermission: 'web_resource:read',
    writePermission: 'web_resource:write',
    bulkPermission: 'web_resource:bulkwrite',
    fields: WEB_RESOURCE_FIELDS,
  },

  integration_flow: {
    code: 'integration_flow',
    table: 'archrep.ar_integration_flows',
    readPermission: 'integration_flow:read',
    writePermission: 'integration_flow:write',
    bulkPermission: 'integration_flow:bulkwrite',
    fields: INTEGRATION_FLOW_FIELDS,
  },

  system_function: {
    code: 'system_function',
    table: 'archrep.ar_system_functions',
    readPermission: 'system_function:read',
    writePermission: 'system_function:write',
    bulkPermission: 'system_function:bulkwrite',
    fields: SYSTEM_FUNCTION_FIELDS,
  },

  /**
   * Связи метамодели: в массовую правку входят только название и описание.
   * Тип связи и концы ребра меняются в карточке — от них зависят проекции и граф.
   */
  metamodel_relation: {
    code: 'metamodel_relation',
    table: 'archrep.ar_metamodel_relations',
    readPermission: 'metamodel_relation:read',
    writePermission: 'metamodel_relation:write',
    bulkPermission: 'metamodel_relation:bulkwrite',
    fields: METAMODEL_RELATION_FIELDS,
  },
};

/** Поля реестра «Каталог ИС» остаются в registryBulk.js (пилот). */
module.exports = { REGISTRIES };

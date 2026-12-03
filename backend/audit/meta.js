'use strict';

const { REGISTRIES } = require('../registryBulk');

/** Подписи таблиц, которые чаще всего видны в аудите. */
const EXTRA_LABELS = {
  ar_change_log: 'Журнал изменений',
  ar_adr_increments: 'Инкременты ADR',
  ar_adr_increment_systems: 'Системы в инкременте ADR',
  ar_adr_increment_system_functions: 'Функции в инкременте ADR',
  ar_adr_increment_relations: 'Связи в инкременте ADR',
  ar_adrs_applied: 'Архитектурные заключения',
  ar_adrs_principle: 'Архитектурные решения',
  ar_app_users: 'Пользователи',
  ar_roles: 'Роли',
  ar_permissions: 'Права',
  ar_role_permissions: 'Права ролей',
  ar_user_roles: 'Роли пользователей',
  ar_settings_parameters: 'Параметры',
  ar_jobs: 'Задания',
  ar_job_runs: 'Запуски заданий',
  ar_organization_units: 'Организационные единицы',
  ar_business_functions: 'Бизнес-способности',
  ar_business_services: 'Продукты',
  ar_actors: 'Заинтересованные лица',
  ar_systems: 'Информационные системы',
  ar_system_functions: 'Функции ИС',
  ar_technologies: 'Технологии',
  ar_technology_classes: 'Классы технологий',
  ar_technology_types: 'Типы технологий',
  ar_technology_statuses: 'Статусы технологий',
  ar_integration_flows: 'Интеграционные потоки',
  ar_web_resources: 'Веб-ресурсы',
  ar_domains: 'Домены',
  ar_certificates: 'Сертификаты',
  ar_gaps: 'Архитектурный долг',
  ar_principles: 'Архитектурные принципы',
  ar_metamodel_relations: 'Связи метамодели',
  ar_partners: 'Партнёры',
  ar_system_criticalities: 'Критичность ИС (справочник)',
  ar_employees: 'Сотрудники',
};

const TABLE_FIELD_LABELS = {
  name: 'Наименование',
  fullname: 'Полное наименование',
  code: 'Код',
  description: 'Описание',
  comment: 'Примечание',
  source: 'Источник',
  status_name: 'Статус',
  ar_system_statuses_id: 'Статус',
  ar_system_function_statuses_id: 'Статус',
  ar_integration_flow_statuses_id: 'Статус',
  ar_adr_statuses_id: 'Статус',
  ar_gap_states_id: 'Состояние',
  ar_gap_types_id: 'Тип долга',
  ar_impact_level_types_id: 'Влияние',
  ar_web_resource_statuses_id: 'Статус веб-ресурса',
  ar_web_resource_categories_id: 'Категория веб-ресурса',
  ar_web_resource_stage_types_id: 'Тип стенда',
  ar_domain_statuses_id: 'Статус домена',
  vendor_ar_partners_id: 'Вендор',
  supplier_ar_partners_id: 'Поставщик',
  supporter_ar_partners_id: 'Партнёр по поддержке',
  owner_ar_organization_units_id: 'Организация-владелец',
  ar_organization_units_id: 'Владелец',
  ar_systems_id: 'Информационная система',
  ar_domains_id: 'Домен',
  ar_employees_id: 'Сотрудник',
  ar_partners_id: 'Партнёр',
  parent_id: 'Родитель',
  parent_ar_systems_id: 'Родитель',
  ar_system_hosting_types_id: 'Тип хостинга',
  ar_system_owners_id: 'Функциональная вертикаль',
  ar_system_criticalities_id: 'Критичность ИС',
  rto_hours: 'RTO, ч',
  rpo_hours: 'RPO, ч',
  sla_availability_pct: 'Доступность по SLA, %',
  backup_configured: 'Резервное копирование настроено',
  last_restore_test_date: 'Дата последнего теста восстановления',
  downtime_consequences: 'Последствия простоя',
  nma_inventory_number: 'Инвентарный номер НМА',
  external_system: 'Внешняя система',
  radar_include_flag: 'В техрадаре',
  domestic_flag: 'Отечественное',
  is_approved: 'Утверждён',
  is_active: 'Активен',
  is_secret: 'Секрет',
  value: 'Значение',
  target_date: 'Целевая дата',
  resolved_date: 'Дата устранения',
  registered_at: 'Дата регистрации',
  expires_at: 'Дата окончания',
  issued_at: 'Дата выпуска',
  publication_date: 'Дата публикации',
  changed_at: 'Время изменения',
  actor_login: 'Пользователь',
  action: 'Действие',
};

function tableLabel(tableName) {
  return EXTRA_LABELS[tableName] || String(tableName || '').replace(/^ar_/, '').replace(/_/g, ' ');
}

function registryByTable(tableName) {
  const name = String(tableName || '');
  const full = name.startsWith('archrep.') ? name : `archrep.${name}`;
  return Object.values(REGISTRIES).find((reg) => reg.table === full) || null;
}

function entityPermission(tableName) {
  const reg = registryByTable(tableName);
  return reg ? reg.readPermission : null;
}

function fieldLabel(_tableName, column) {
  return TABLE_FIELD_LABELS[column] || String(column || '');
}

function entityMeta() {
  const entities = Object.entries(EXTRA_LABELS).map(([table, label]) => ({
    table,
    label,
    permission: entityPermission(table),
  }));
  return { entities, field_labels: { ...TABLE_FIELD_LABELS } };
}

module.exports = { entityMeta, tableLabel, entityPermission, fieldLabel };

// Структура меню по docs/togaf-metamodel-implementation_gdi.md
// RBAC: docs/access-control-design.md — «Администрирование» на одном уровне с «Настройки».
export const menuItems = [
  {
    label: 'Управление архитектурой',
    icon: 'compass',
    children: [
      { label: 'Архитектурные принципы', path: '/principles', icon: 'alert', requiredPermission: 'principle:read' },
      { label: 'Архитектурные решения (ADR)', path: '/decisions/principle', icon: 'file', requiredPermission: 'adr_principle:read' },
      { label: 'Архитектурные заключения', path: '/decisions/applied', icon: 'file-text', requiredPermission: 'adr_applied:read' },
      { label: 'Архитектурный долг', path: '/architecture-debt', icon: 'debt', requiredPermission: 'gap:read' },
    ],
  },
  {
    label: 'Бизнес-архитектура',
    icon: 'briefcase',
    children: [
      { label: 'Организационные единицы', path: '/organization-units', icon: 'org', requiredPermission: 'organization_unit:read' },
      { label: 'Заинтересованные лица', path: '/actors', icon: 'user', requiredPermission: 'actor:read' },
      { label: 'Продукты', path: '/business-services', icon: 'service', requiredPermission: 'business_service:read' },
      { label: 'Бизнес-способности', path: '/business-functions', icon: 'function', requiredPermission: 'business_function:read' },
      { label: 'Цели и задачи', path: '/goals', icon: 'target', requiredPermission: 'goals:read' },
    ],
  },
  {
    label: 'Информационные системы',
    icon: 'desktop',
    children: [
      { label: 'Каталог ИС', path: '/systems', icon: 'list', requiredPermission: 'system:read' },
      { label: 'Реестр функций ИС', path: '/system-functions', icon: 'function', requiredPermission: 'system_function:read' },
      { label: 'Реестр интеграций', path: '/integrations', icon: 'share', requiredPermission: 'integration_flow:read' },
      { label: 'Реестр веб-ресурсов', path: '/web-resources', icon: 'globe', requiredPermission: 'web_resource:read' },
      { label: 'Реестр доменов', path: '/domains', icon: 'globe', requiredPermission: 'domain:read' },
      { label: 'Реестр сертификатов', path: '/certificates', icon: 'shield', requiredPermission: 'certificate:read' },
    ],
  },
  {
    label: 'Технологии',
    icon: 'gear',
    children: [
      { label: 'Каталог технологий', path: '/technologies', icon: 'gears', requiredPermission: 'technology:read' },
      { label: 'Тех.радар', path: '/tech-radar', icon: 'radar', requiredPermission: 'tech_radar:read' },
    ],
  },
  {
    label: 'Инфраструктура',
    icon: 'server',
    children: [
      { label: 'Каталог инфраструктуры', path: '/infrastructure', icon: 'server', requiredPermission: 'infrastructure:read' },
    ],
  },
  {
    label: 'Аналитика',
    icon: 'chart',
    children: [
      { label: 'Анализ зависимостей', path: '/analytics', icon: 'chart', requiredPermission: 'analytics:read' },
      { label: 'Дашборды', path: '/dashboards', icon: 'chart', requiredPermission: 'dashboard:read' },
      { label: 'Связи объектов управления', path: '/metamodel-relations', icon: 'link', requiredPermission: 'metamodel_relation:read' },
    ],
  },
  {
    label: 'Настройки',
    icon: 'settings',
    children: [
      { label: 'Справочники', path: '/references', icon: 'book', requiredPermission: 'references:read' },
      { label: 'Параметры', path: '/settings/parameters', icon: 'settings', requiredPermission: 'settings_parameters:read' },
      { label: 'Управление заданиями', path: '/settings/jobs', icon: 'clock', requiredPermission: 'jobs:read' },
      { label: 'Сервисные операции', path: '/settings/service-operations', icon: 'wrench', requiredPermission: 'service_operations:execute' },
    ],
  },
  {
    label: 'Администрирование',
    icon: 'shield',
    children: [
      { label: 'Пользователи', path: '/settings/administration/users', icon: 'user', requiredPermission: 'users:read' },
      { label: 'Роли', path: '/settings/administration/roles', icon: 'book', requiredPermission: 'roles:read' },
      { label: 'Аудит изменений', path: '/settings/administration/audit', icon: 'history', requiredPermission: 'audit:read' },
    ],
  },
  {
    label: 'Справка',
    icon: 'book',
    children: [
      { label: 'О системе', path: '/about', icon: 'book' },
    ],
  },
]

/** Рекурсивная фильтрация меню по permissions (open mode — всё видно). */
export function filterMenuItems(items, hasPermission) {
  return (items || [])
    .map((item) => {
      if (item.children?.length) {
        const children = filterMenuItems(item.children, hasPermission)
        if (!children.length) return null
        return { ...item, children }
      }
      if (item.requiredPermission && !hasPermission(item.requiredPermission)) return null
      return item
    })
    .filter(Boolean)
}

/**
 * Ключ иконки раздела по его пути (`/metamodel-relations` → `link`).
 *
 * Единый источник иконок для меню и для карточек действий ИИ-архитектора (`AiActionCard.vue`):
 * реестр берёт иконку раздела со своим `listPath`, поэтому при добавлении новой сущности
 * не нужно дублировать соответствие «тип → иконка» в других файлах.
 * Пустой результат — раздела нет в меню (карточка подставит нейтральную иконку).
 */
export function menuIconKeyByPath(path) {
  const target = String(path || '').trim()
  if (!target) return ''
  const stack = [...menuItems]
  while (stack.length) {
    const item = stack.shift()
    if (item.path === target) return item.icon || ''
    if (item.children?.length) stack.push(...item.children)
  }
  return ''
}

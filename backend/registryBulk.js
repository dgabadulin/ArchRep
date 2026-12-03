'use strict';

/**
 * Массовая правка реестров (вариант A, инлайн-правка в гриде).
 *
 * Каталог полей — единственное место, где описано соответствие «ключ колонки грида →
 * колонка БД + тип + справочник + правила». Из него собираются:
 *   • GET /api/registries/<entity>/fields — метаданные для редакторов на фронте;
 *   • белый список колонок и валидация PATCH /api/ar-systems/bulk.
 *
 * Неизвестная колонка или M:N-связь в patch → 400 (нарушение контракта), ошибка значения
 * (пустое обязательное поле, длина, ссылка) → ошибка строки: остальные строки сохраняются.
 *
 * RBAC: PATCH требует <entity>:write и <entity>:bulkwrite (routePermissions.js).
 * Подробности и макет — docs/registry-bulk-edit.md.
 */

const { HttpError, withTransaction } = require('./dbTx');
const { getParam } = require('./settingsParams');
const { REGISTRIES: OTHER_REGISTRIES } = require('./registryBulkCatalog');

/** За один запрос: строк и полей в строке. Больше — фронт дробит на части. */
const MAX_ROWS = 500;
const MAX_FIELDS = 20;

/**
 * Поля Каталога ИС для массовой правки.
 * `key` совпадает с ключом колонки в SystemsList.vue, `column` — куда писать в ar_systems.
 * `refTable` нужен для проверки существования FK, `optionsPath` — для выпадающего списка.
 * M:N (тип интерфейса) и связи «технологии» в плоскую правку не входят — этап 2.
 */
const SYSTEM_FIELDS = [
  { key: 'code', label: 'Код', column: 'code', type: 'text', required: true, maxLengthParam: 'SYS_CODE_MAXLEN' },
  { key: 'name', label: 'Наименование', column: 'name', type: 'text', required: true },
  { key: 'fullname', label: 'Полное наименование', column: 'fullname', type: 'text' },
  {
    key: 'parent_name', label: 'Родитель', column: 'parent_ar_systems_id', type: 'ref',
    refTable: 'archrep.ar_systems', optionsPath: '/api/parent-systems', optionLabel: 'name', search: true,
  },
  { key: 'external_system', label: 'Внешняя система', column: 'external_system', type: 'bool' },
  {
    key: 'status', label: 'Статус', column: 'ar_system_statuses_id', type: 'ref',
    refTable: 'archrep.ar_system_statuses', optionsPath: '/api/system-statuses', optionLabel: 'name',
  },
  {
    key: 'vendor', label: 'Вендор', column: 'vendor_ar_partners_id', type: 'ref',
    refTable: 'archrep.ar_partners', optionsPath: '/api/partners', optionLabel: 'name', search: true,
  },
  {
    key: 'supplier', label: 'Поставщик', column: 'supplier_ar_partners_id', type: 'ref',
    refTable: 'archrep.ar_partners', optionsPath: '/api/partners', optionLabel: 'name', search: true,
  },
  {
    key: 'supporter', label: 'Партнёр по поддержке', column: 'supporter_ar_partners_id', type: 'ref',
    refTable: 'archrep.ar_partners', optionsPath: '/api/partners', optionLabel: 'name', search: true,
  },
  {
    key: 'owner', label: 'Функциональная вертикаль', column: 'ar_system_owners_id', type: 'ref',
    refTable: 'archrep.ar_system_owners', optionsPath: '/api/owners', optionLabel: 'name',
  },
  {
    key: 'owner_organization_name', label: 'Организация-владелец', column: 'owner_ar_organization_units_id',
    type: 'ref', refTable: 'archrep.ar_organization_units', optionsPath: '/api/togaf/organization-units',
    optionLabel: 'name', search: true, optionFilter: 'organization',
  },
  {
    key: 'hosting', label: 'Тип хостинга', column: 'ar_system_hosting_types_id', type: 'ref',
    refTable: 'archrep.ar_system_hosting_types', optionsPath: '/api/hosting-types', optionLabel: 'name',
  },
  {
    key: 'it_lead_employee_name', label: 'Ответственный от ИТ', column: 'it_lead_employee_id', type: 'ref',
    refTable: 'archrep.ar_employees', optionsPath: '/api/ar-employees', optionLabel: 'full_name', search: true,
  },
  {
    key: 'business_lead_employee_name', label: 'Владелец системы (бизнес)', column: 'business_lead_employee_id',
    type: 'ref', refTable: 'archrep.ar_employees', optionsPath: '/api/ar-employees', optionLabel: 'full_name',
    search: true,
  },
  { key: 'description', label: 'Описание', column: 'description', type: 'textarea' },
  { key: 'comment', label: 'Примечание', column: 'comment', type: 'textarea' },
  // Непрерывность ИС (issue #156): классификатор + целевые показатели восстановления.
  {
    key: 'criticality', label: 'Критичность ИС', column: 'ar_system_criticalities_id', type: 'ref',
    refTable: 'archrep.ar_system_criticalities', optionsPath: '/api/system-criticalities', optionLabel: 'name',
  },
  { key: 'rto_hours', label: 'RTO, ч', column: 'rto_hours', type: 'number', min: 0, max: 9999.99 },
  { key: 'rpo_hours', label: 'RPO, ч', column: 'rpo_hours', type: 'number', min: 0, max: 9999.99 },
  { key: 'sla_availability_pct', label: 'SLA, %', column: 'sla_availability_pct', type: 'number', min: 0, max: 100 },
  {
    key: 'backup_configured', label: 'Резервное копирование', column: 'backup_configured',
    type: 'bool', nullable: true,
  },
  { key: 'last_restore_test_date', label: 'Тест восстановления', column: 'last_restore_test_date', type: 'date' },
  { key: 'downtime_consequences', label: 'Последствия простоя', column: 'downtime_consequences', type: 'textarea' },
  // «Прочее» (issue #157): инвентарный номер НМА.
  { key: 'nma_inventory_number', label: 'Инв. номер НМА', column: 'nma_inventory_number', type: 'text', maxLength: 64 },
];

/**
 * Реестры, подключённые к массовой правке. Новый реестр = запись в registryBulkCatalog.js
 * (или здесь, как пилот) + код права `<entity>:bulkwrite` в каталоге прав.
 * `readPermission` нужен для правила GET /api/registries/<entity>/fields.
 */
const REGISTRIES = {
  system: {
    code: 'system',
    table: 'archrep.ar_systems',
    readPermission: 'system:read',
    writePermission: 'system:write',
    bulkPermission: 'system:bulkwrite',
    updatedAt: false,
    fields: SYSTEM_FIELDS,
  },
  ...OTHER_REGISTRIES,
};

function registryOf(entity) {
  const code = String(entity == null ? '' : entity).trim();
  const reg = REGISTRIES[code];
  if (!reg) throw new HttpError(404, `Реестр «${code}» не подключён к массовой правке`);
  return reg;
}

/** Публичное описание поля: без таблиц/внутренних деталей, но с maxLength из параметров. */
function publicField(field) {
  const out = { key: field.key, label: field.label, column: field.column, type: field.type };
  if (field.required) out.required = true;
  if (field.maxLengthParam) out.maxLength = Number(getParam(field.maxLengthParam, 32)) || 32;
  else if (field.maxLength) out.maxLength = field.maxLength;
  if (field.optionsPath) out.optionsPath = field.optionsPath;
  if (field.optionLabel) out.optionLabel = field.optionLabel;
  if (field.optionFilter) out.optionFilter = field.optionFilter;
  if (field.search) out.search = true;
  if (field.nullable) out.nullable = true;
  if (field.min != null) out.min = field.min;
  if (field.max != null) out.max = field.max;
  return out;
}

/**
 * Каталог полей реестра для редакторов на фронте.
 * @param {string} entity
 */
function getRegistryFields(entity) {
  const reg = registryOf(entity);
  return {
    entity: reg.code,
    limits: { maxRows: MAX_ROWS, maxFields: MAX_FIELDS },
    fields: reg.fields.filter((f) => f.column && !f.disabled).map(publicField),
  };
}

function fieldByColumn(reg, column) {
  return reg.fields.find((f) => f.column === column && !f.disabled) || null;
}

/**
 * Приведение значения ячейки к типу колонки.
 * Возвращает `{ value }` или `{ error }`: ошибка значения — на уровне строки,
 * а не всего запроса (частичное сохранение остаётся возможным).
 * @param {object} field — запись каталога
 * @param {*} raw — значение из patch
 */
function normalizeValue(field, raw) {
  if (field.type === 'bool') {
    // «Не заполнено» допустимо только там, где колонка nullable (`backup_configured`, issue #156).
    if (raw == null || raw === '') {
      if (field.required) return { error: `«${field.label}»: обязательное поле` };
      if (field.nullable) return { value: null };
    }
    if (raw === true || raw === 'true') return { value: true };
    if (raw === false || raw === 'false') return { value: false };
    return { error: `«${field.label}»: ожидается Да/Нет` };
  }
  if (field.type === 'number') {
    if (raw == null || raw === '') {
      if (field.required) return { error: `«${field.label}»: обязательное поле` };
      return { value: null };
    }
    const normalized = typeof raw === 'string' ? raw.trim().replace(/\s/g, '').replace(',', '.') : raw;
    const num = Number(normalized);
    if (!Number.isFinite(num)) return { error: `«${field.label}»: ожидается число` };
    if (field.min != null && num < field.min) return { error: `«${field.label}»: не меньше ${field.min}` };
    if (field.max != null && num > field.max) return { error: `«${field.label}»: не больше ${field.max}` };
    return { value: Math.round(num * 100) / 100 };
  }
  if (field.type === 'ref') {
    if (raw == null || raw === '') {
      if (field.required) return { error: `«${field.label}»: обязательное поле` };
      return { value: null };
    }
    const n = Number(raw);
    if (!Number.isInteger(n) || n <= 0) return { error: `«${field.label}»: некорректная ссылка` };
    return { value: n };
  }
  if (field.type === 'date') {
    if (raw == null || raw === '') {
      if (field.required) return { error: `«${field.label}»: обязательное поле` };
      return { value: null };
    }
    const value = String(raw).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
      return { error: `«${field.label}»: ожидается дата в формате ГГГГ-ММ-ДД` };
    }
    return { value };
  }
  // text / textarea
  if (raw != null && typeof raw !== 'string') return { error: `«${field.label}»: ожидается текст` };
  let text = String(raw == null ? '' : raw).trim();
  if (field.normalize === 'lowerTrim') text = text.toLowerCase();
  if (field.required && !text) return { error: `«${field.label}»: обязательное поле` };
  if (!text && field.emptyAsNull) return { value: null };
  const max = field.maxLengthParam ? (Number(getParam(field.maxLengthParam, 32)) || 32) : (field.maxLength || 0);
  if (max && text.length > max) return { error: `«${field.label}»: не длиннее ${max} символов` };
  return { value: text };
}

/**
 * Проверка контракта payload и нормализация значений.
 * Нарушение контракта (не массив, неизвестная колонка, дубль id, лимиты) — HttpError 400.
 * Ошибки значений собираются в `rowErrors` (id → сообщение), такие строки не пишутся.
 * @param {string} entity
 * @param {Array<{ id: number, patch: object }>} rawUpdates
 * @returns {{ updates: Array<{ id: number, patch: object }>, rowErrors: Map<number, string> }}
 */
function normalizeUpdates(entity, rawUpdates) {
  const reg = registryOf(entity);
  if (!Array.isArray(rawUpdates) || rawUpdates.length === 0) {
    throw new HttpError(400, 'updates: нужен непустой массив');
  }
  if (rawUpdates.length > MAX_ROWS) {
    throw new HttpError(400, `За один раз можно изменить не более ${MAX_ROWS} записей`);
  }

  const updates = [];
  const rowErrors = new Map();
  const seen = new Set();

  rawUpdates.forEach((item, index) => {
    const id = Number(item && item.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpError(400, `updates[${index}].id: ожидается положительный id`);
    }
    if (seen.has(id)) {
      throw new HttpError(400, `updates[${index}].id: запись ${id} указана дважды`);
    }
    seen.add(id);

    const patch = item && item.patch;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new HttpError(400, `updates[${index}].patch: нужен объект`);
    }
    const columns = Object.keys(patch);
    if (!columns.length) throw new HttpError(400, `updates[${index}].patch: нет полей для изменения`);
    if (columns.length > MAX_FIELDS) {
      throw new HttpError(400, `updates[${index}].patch: не более ${MAX_FIELDS} полей`);
    }

    const normalized = {};
    let rowError = '';
    columns.forEach((column) => {
      const field = fieldByColumn(reg, column);
      if (!field) throw new HttpError(400, `Поле «${column}» не разрешено для массовой правки`);
      const res = normalizeValue(field, patch[column]);
      if (res.error) {
        if (!rowError) rowError = res.error;
        return;
      }
      normalized[column] = res.value;
    });

    if (rowError) rowErrors.set(id, rowError);
    else updates.push({ id, patch: normalized });
  });

  return { updates, rowErrors };
}

/**
 * Один UPDATE по уже проверенному набору колонок (имена — только из каталога).
 * @param {string} table
 * @param {object} patch — колонка → нормализованное значение
 * @param {number} id
 * @param {{ touchUpdatedAt?: boolean }} [options] — добавить updated_at = current_timestamp
 */
function updateStatement(table, patch, id, { touchUpdatedAt = false } = {}) {
  const columns = Object.keys(patch);
  const sets = columns.map((column, i) => `${column} = $${i + 1}`);
  if (touchUpdatedAt) sets.push('updated_at = current_timestamp');
  const values = columns.map((column) => patch[column]);
  values.push(id);
  return {
    text: `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $${values.length}`,
    values,
  };
}

/** Понятная причина отказа по строке (код SQLSTATE → текст для пользователя). */
function friendlyError(err) {
  if (!err) return 'Не удалось сохранить запись';
  if (err.code === 'NOT_FOUND') return 'Запись не найдена или удалена';
  if (err.code === '23502') return 'Не заполнено обязательное поле';
  if (err.code === '23505') {
    const constraint = String(err.constraint || '');
    if (constraint && !/code/i.test(constraint)) return 'Значение уже используется другой записью';
    return 'Код уже используется другой записью';
  }
  if (err.code === '23503') return 'Связанная запись не найдена';
  if (err.code === '22P02') return 'Некорректное значение поля';
  return err.message || 'Не удалось сохранить запись';
}

/**
 * Проверка, что все ссылки из patch существуют (одним запросом на таблицу).
 * @returns {Promise<Map<number, string>>} id строки → сообщение об ошибке
 */
async function checkRefs(db, reg, updates) {
  const byTable = new Map();
  updates.forEach((u) => {
    Object.keys(u.patch).forEach((column) => {
      const value = u.patch[column];
      const field = fieldByColumn(reg, column);
      if (value == null || !field || field.type !== 'ref') return;
      if (!byTable.has(field.refTable)) byTable.set(field.refTable, new Set());
      byTable.get(field.refTable).add(String(value));
    });
  });

  const existing = new Map();
  for (const [table, ids] of byTable.entries()) {
    const r = await db.query(`SELECT id FROM ${table} WHERE id = ANY($1::bigint[])`, [[...ids]]);
    existing.set(table, new Set(r.rows.map((row) => String(row.id))));
  }

  const errors = new Map();
  updates.forEach((u) => {
    Object.keys(u.patch).forEach((column) => {
      const value = u.patch[column];
      const field = fieldByColumn(reg, column);
      if (value == null || !field || field.type !== 'ref') return;
      if (!existing.get(field.refTable).has(String(value))) {
        errors.set(u.id, `«${field.label}»: связанная запись не найдена`);
      }
    });
  });
  return errors;
}

/**
 * Родитель не может быть сам собой или своим потомком (иначе цикл в иерархии ИС).
 * Проверка только для реестров с самоссылкой `parent_ar_systems_id`.
 * @returns {Promise<Map<number, string>>}
 */
async function checkParents(client, reg, updates) {
  const parent = reg.parent
    || (reg.fields.some((f) => f.column === 'parent_ar_systems_id')
      ? { column: 'parent_ar_systems_id', label: 'Родитель' }
      : null);
  if (!parent) return new Map();

  const errors = new Map();
  for (const u of updates) {
    if (!(parent.column in u.patch)) continue;
    const newParent = u.patch[parent.column];
    if (newParent == null) continue;
    if (newParent === u.id) {
      errors.set(u.id, `«${parent.label}»: запись не может быть родителем самой себе`);
      continue;
    }
    // Поднимаемся от нового родителя вверх: изменяемая запись не должна встретиться среди предков.
    const r = await client.query(
      `WITH RECURSIVE up AS (
         SELECT id, ${parent.column} AS parent_id FROM ${reg.table} WHERE id = $1
         UNION ALL
         SELECT s.id, s.${parent.column} AS parent_id
           FROM ${reg.table} s
           JOIN up ON s.id = up.parent_id
       )
       SELECT 1 FROM up WHERE id = $2 LIMIT 1`,
      [newParent, u.id],
    );
    if (r.rowCount) errors.set(u.id, `«${parent.label}»: нельзя выбрать потомка — получится цикл`);
  }
  return errors;
}

/**
 * Применить массовые изменения: частичное обновление только присланных колонок.
 *
 * Одна транзакция, `SAVEPOINT` на строку: ошибка одной записи не откатывает остальные.
 * Ответ 200 даже при частичном успехе — фронт подсвечивает строки из `failed`.
 *
 * @param {{ query: Function, connect: Function }} pool
 * @param {string} entity
 * @param {Array<{ id: number, patch: object }>} rawUpdates
 * @returns {Promise<{ applied: number, updated: Array, failed: Array }>}
 */
async function applyBulkUpdates(pool, entity, rawUpdates) {
  const reg = registryOf(entity);
  const { updates, rowErrors } = normalizeUpdates(entity, rawUpdates);

  const failed = [];
  rowErrors.forEach((error, id) => failed.push({ id, error }));

  const refErrors = await checkRefs(pool, reg, updates);
  const candidates = updates.filter((u) => {
    const error = refErrors.get(u.id);
    if (error) {
      failed.push({ id: u.id, error });
      return false;
    }
    return true;
  });
  if (!candidates.length) return { applied: 0, updated: [], failed };

  const updated = [];
  await withTransaction(pool, async (client) => {
    const parentErrors = await checkParents(client, reg, candidates);
    for (const u of candidates) {
      const parentError = parentErrors.get(u.id);
      if (parentError) {
        failed.push({ id: u.id, error: parentError });
        continue;
      }
      await client.query('SAVEPOINT bulk_row');
      try {
        const stmt = updateStatement(reg.table, u.patch, u.id, {
          touchUpdatedAt: reg.updatedAt !== false,
        });
        const res = await client.query(stmt.text, stmt.values);
        if (!res.rowCount) {
          const notFound = new Error('Запись не найдена');
          notFound.code = 'NOT_FOUND';
          throw notFound;
        }
        await client.query('RELEASE SAVEPOINT bulk_row');
        updated.push({ id: u.id, patch: u.patch });
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT bulk_row');
        failed.push({ id: u.id, error: friendlyError(err), code: err && err.code });
      }
    }
  });

  return { applied: updated.length, updated, failed };
}

module.exports = {
  REGISTRIES,
  MAX_ROWS,
  MAX_FIELDS,
  registryOf,
  publicField,
  getRegistryFields,
  normalizeValue,
  normalizeUpdates,
  updateStatement,
  friendlyError,
  applyBulkUpdates,
};



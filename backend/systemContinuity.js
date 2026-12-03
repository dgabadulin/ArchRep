'use strict';

/**
 * Непрерывность ИС (issue #156): единый разбор и валидация полей карточки
 * «Критичность / RTO / RPO / SLA / резервное копирование / последствия простоя».
 *
 * Один контракт на три входа: API сохранения карточки (`POST /api/add-ar-systems`,
 * `PUT /api/update-ar-systems/:id`), Excel-импорт (`importEntities/system.js`) и тесты.
 *
 * Семантика пустого значения:
 * - в API поле прислано явно (`null`/`''`) — значит «очистить», пишется NULL;
 * - в API поля в теле нет — колонка не меняется (`continuityPatch` возвращает только
 *   присланные ключи, как у `interface_type_ids`, issue #129);
 * - в импорте пустая ячейка при обновлении — «не менять» (`{ skipEmpty: true }`).
 */

const { HttpError } = require('./dbTx');

/** Признаки «да/нет» в текстовом виде (Excel, ручной ввод). */
const BOOL_TRUE = new Set(['1', 'true', 'yes', 'y', 'да', 'д', '+']);
const BOOL_FALSE = new Set(['0', 'false', 'no', 'n', 'нет', '-']);

/**
 * Каталог полей непрерывности: колонка в `archrep.ar_systems`, подпись для ошибок,
 * тип разбора и допустимый диапазон.
 */
const CONTINUITY_FIELDS = [
  { column: 'ar_system_criticalities_id', label: 'Критичность для бизнеса', kind: 'ref' },
  { column: 'rto_hours', label: 'Допустимое время восстановления (RTO), ч', kind: 'decimal', min: 0, max: 9999.99 },
  { column: 'rpo_hours', label: 'Допустимая потеря данных (RPO), ч', kind: 'decimal', min: 0, max: 9999.99 },
  { column: 'sla_availability_pct', label: 'Доступность по SLA, %', kind: 'decimal', min: 0, max: 100 },
  { column: 'backup_configured', label: 'Резервное копирование настроено', kind: 'bool' },
  { column: 'last_restore_test_date', label: 'Дата последнего теста восстановления', kind: 'date' },
  { column: 'downtime_consequences', label: 'Последствия простоя', kind: 'text' },
];

/** Колонки в порядке объявления — порядок параметров `systems_insert`. */
const CONTINUITY_COLUMNS = CONTINUITY_FIELDS.map((field) => field.column);

/**
 * Ошибка значения поля — 400 с подписью поля (текст видит пользователь).
 * @param {{ label: string }} field
 * @param {string} message
 * @returns {HttpError}
 */
function invalidValue(field, message) {
  return new HttpError(400, `«${field.label}»: ${message}`);
}

/** Пустое значение: `null`, `undefined` или строка из пробелов. */
function isBlank(raw) {
  if (raw == null) return true;
  return typeof raw === 'string' && raw.trim() === '';
}

/**
 * Десятичное число: принимает число или строку с точкой/запятой («99,9»).
 * Округляется до двух знаков — точность колонок `numeric(*, 2)`.
 * @param {{ label: string, min?: number, max?: number }} field
 * @param {unknown} raw
 * @returns {number|null}
 */
function parseDecimal(field, raw) {
  if (isBlank(raw)) return null;
  const normalized = typeof raw === 'string' ? raw.trim().replace(/\s/g, '').replace(',', '.') : raw;
  const num = Number(normalized);
  if (!Number.isFinite(num)) throw invalidValue(field, `ожидается число, получено «${raw}»`);
  if (field.min != null && num < field.min) throw invalidValue(field, `значение не меньше ${field.min}`);
  if (field.max != null && num > field.max) throw invalidValue(field, `значение не больше ${field.max}`);
  return Math.round(num * 100) / 100;
}

/**
 * Ссылка на справочник: положительный целый id или NULL.
 * @param {{ label: string }} field
 * @param {unknown} raw
 * @returns {number|null}
 */
function parseRef(field, raw) {
  if (isBlank(raw)) return null;
  const num = Number(typeof raw === 'string' ? raw.trim() : raw);
  if (!Number.isInteger(num) || num <= 0) throw invalidValue(field, 'некорректная ссылка на справочник');
  return num;
}

/**
 * Три состояния: true / false / NULL («не заполнено»).
 * @param {{ label: string }} field
 * @param {unknown} raw
 * @returns {boolean|null}
 */
function parseBool(field, raw) {
  if (isBlank(raw)) return null;
  if (raw === true || raw === false) return raw;
  const s = String(raw).trim().toLowerCase();
  if (BOOL_TRUE.has(s)) return true;
  if (BOOL_FALSE.has(s)) return false;
  throw invalidValue(field, `ожидается Да/Нет, получено «${raw}»`);
}


/**
 * Дата в формате ГГГГ-ММ-ДД (ISO из input[type=date] или начало ISO-таймстампа).
 * @param {{ label: string }} field
 * @param {unknown} raw
 * @returns {string|null}
 */
function parseDate(field, raw) {
  if (isBlank(raw)) return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) throw invalidValue(field, 'некорректная дата');
    return raw.toISOString().slice(0, 10);
  }
  const value = String(raw).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw invalidValue(field, `ожидается дата в формате ГГГГ-ММ-ДД, получено «${raw}»`);
  }
  return value;
}

/**
 * Многострочный текст без ограничения длины (`text`); пустая строка → NULL.
 * @param {{ label: string }} field
 * @param {unknown} raw
 * @returns {string|null}
 */
function parseText(field, raw) {
  if (isBlank(raw)) return null;
  return String(raw).trim();
}

/**
 * Разобрать одно поле по его типу.
 * @param {{ label: string, kind: string, min?: number, max?: number }} field
 * @param {unknown} raw
 * @returns {unknown}
 */
function parseValue(field, raw) {
  switch (field.kind) {
    case 'ref': return parseRef(field, raw);
    case 'decimal': return parseDecimal(field, raw);
    case 'bool': return parseBool(field, raw);
    case 'date': return parseDate(field, raw);
    default: return parseText(field, raw);
  }
}

/**
 * Частичное обновление: только присланные ключи (частичный контракт PUT/импорта).
 * @param {object} source — тело запроса или строка импорта
 * @param {{ skipEmpty?: boolean }} [opts] — `skipEmpty`: пустое значение = «не менять» (импорт)
 * @returns {Record<string, unknown>} patch: колонка → нормализованное значение
 */
function continuityPatch(source, opts = {}) {
  const skipEmpty = Boolean(opts.skipEmpty);
  const body = source && typeof source === 'object' ? source : {};
  const patch = {};
  for (const field of CONTINUITY_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(body, field.column)) continue;
    const raw = body[field.column];
    if (skipEmpty && isBlank(raw)) continue;
    patch[field.column] = parseValue(field, raw);
  }
  return patch;
}

/**
 * Значения для `systems_insert`: все колонки в порядке каталога, отсутствующие — NULL.
 * @param {object} source
 * @returns {unknown[]}
 */
function continuityInsertValues(source) {
  const body = source && typeof source === 'object' ? source : {};
  return CONTINUITY_FIELDS.map((field) => parseValue(field, body[field.column]));
}

module.exports = {
  CONTINUITY_FIELDS,
  CONTINUITY_COLUMNS,
  continuityPatch,
  continuityInsertValues,
  parseValue,
  parseDecimal,
  parseBool,
  parseDate,
  parseRef,
  parseText,
};

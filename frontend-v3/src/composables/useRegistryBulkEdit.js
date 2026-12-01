import { computed, onBeforeUnmount, ref } from 'vue'
import { api } from '../api/client'

/**
 * Черновик массовой правки реестра (вариант A).
 *
 * Ключевые свойства:
 *  • черновик живёт по `id` записи (`drafts[id] = { колонка: значение }`) и переживает
 *    пагинацию/сортировку — сохранение одно на все страницы;
 *  • сохраняются только изменённые колонки (частичный PATCH), поэтому чужие правки
 *    в других полях не затираются;
 *  • ошибки — по строкам: применённые строки уходят из черновика, ошибочные остаются.
 *
 * @param {{
 *   entity?: string,
 *   rows: import('vue').Ref<object[]>,
 *   onSaved?: () => Promise<void> | void,
 * }} options
 */
export function useRegistryBulkEdit({ entity = 'system', rows, onSaved } = {}) {
  const fields = ref([])
  const limits = ref({ maxRows: 500, maxFields: 20 })
  const optionsByPath = ref({})
  const editing = ref(false)
  const editFields = ref([])
  const drafts = ref({})
  const rowErrors = ref({})
  const selectedIds = ref([])
  const saving = ref(false)
  const error = ref('')
  const notice = ref('')

  let catalogLoaded = false
  let optionsLoaded = false

  const fieldMeta = computed(() => {
    const map = {}
    fields.value.forEach((field) => { map[field.key] = field })
    return map
  })

  const dirtyRows = computed(() => Object.keys(drafts.value).length)
  const dirtyCells = computed(() =>
    Object.values(drafts.value).reduce((n, patch) => n + Object.keys(patch).length, 0),
  )
  const isDirty = computed(() => dirtyRows.value > 0)

  /**
   * F5 / закрытие вкладки: браузер показывает свой диалог, если черновик не сохранён.
   * Внутри приложения переходы закрывает useUnsavedGuard на конкретной странице.
   */
  function handleBeforeUnload(event) {
    if (!isDirty.value || saving.value) return
    event.preventDefault()
    event.returnValue = 'Есть несохранённые изменения'
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', handleBeforeUnload)
    onBeforeUnmount(() => window.removeEventListener('beforeunload', handleBeforeUnload))
  }

  async function ensureCatalog() {
    if (catalogLoaded) return
    const res = await api.getRegistryFields(entity)
    fields.value = Array.isArray(res.fields) ? res.fields : []
    limits.value = res.limits || limits.value
    catalogLoaded = true
  }

  /** Справочники для выпадающих списков — существующие lookup-эндпоинты (по одному разу). */
  async function ensureOptions() {
    if (optionsLoaded) return
    const paths = [...new Set(fields.value.map((field) => field.optionsPath).filter(Boolean))]
    const pairs = await Promise.all(paths.map(async (path) => {
      try {
        return [path, await api.getLookup(path)]
      } catch (e) {
        // Недоступный справочник не блокирует режим: поле покажет текущее значение без списка.
        return [path, []]
      }
    }))
    const map = {}
    pairs.forEach(([path, list]) => { map[path] = Array.isArray(list) ? list : [] })
    optionsByPath.value = map
    optionsCache.clear()
    optionsLoaded = true
  }

  /** Кэш вариантов по полю: большие справочники (сотрудники, ОУ) не пересобираются на рендер. */
  const optionsCache = new Map()

  /**
   * Варианты для списочного поля: `{ id, label }`.
   * `optionFilter: 'organization'` — только орг. единицы категории «Организация» (issue #126).
   */
  function optionsFor(field) {
    if (!field || !field.optionsPath) return []
    if (optionsCache.has(field.key)) return optionsCache.get(field.key)
    const list = optionsByPath.value[field.optionsPath] || []
    const filtered = field.optionFilter === 'organization'
      ? list.filter((row) => {
        const code = String(row.category_code || '').trim().toLowerCase()
        if (code) return code === 'org'
        return String(row.category_name || '').trim().toLowerCase() === 'организация'
      })
      : list
    const mapped = filtered.map((row) => ({
      id: Number(row.id),
      label: String(row[field.optionLabel] || row.display_name || row.full_name || row.name || row.code || row.id),
    }))
    optionsCache.set(field.key, mapped)
    return mapped
  }

  /** Вход в режим: каталог + справочники + список редактируемых полей (видимые колонки). */
  async function start(visibleEditableKeys = []) {
    error.value = ''
    notice.value = ''
    try {
      await ensureCatalog()
      await ensureOptions()
      editFields.value = visibleEditableKeys.filter((key) =>
        fieldMeta.value[key] && fieldMeta.value[key].column,
      )
      drafts.value = {}
      rowErrors.value = {}
      selectedIds.value = []
      editing.value = true
    } catch (e) {
      error.value = e.message || 'Не удалось загрузить каталог полей'
    }
  }

  function stop() {
    editing.value = false
    editFields.value = []
    drafts.value = {}
    rowErrors.value = {}
    selectedIds.value = []
    error.value = ''
    notice.value = ''
  }

  /** Чекбоксы «Поля для правки»: какие видимые колонки сейчас редактируются. */
  function setEditFields(keys) {
    editFields.value = Array.isArray(keys)
      ? keys.filter((key) => fieldMeta.value[key] && fieldMeta.value[key].column)
      : []
  }

  function clearRowError(id) {
    if (!rowErrors.value[id]) return
    const next = { ...rowErrors.value }
    delete next[id]
    rowErrors.value = next
  }

  /**
   * Изменить ячейку: значение сравнивается с исходным, пустая разница не оставляет черновик.
   * @param {object} row — строка списка
   * @param {string} key — ключ колонки (как в каталоге)
   * @param {*} value — id справочника, boolean или строка
   */
  function setCell(row, key, value) {
    const field = fieldMeta.value[key]
    if (!row || !field || !field.column) return
    const column = field.column
    const base = row[column]
    const same = String(base == null ? '' : base) === String(value == null ? '' : value)
    const patch = { ...(drafts.value[row.id] || {}) }
    if (same) delete patch[column]
    else patch[column] = value
    const next = { ...drafts.value }
    if (Object.keys(patch).length) next[row.id] = patch
    else delete next[row.id]
    drafts.value = next
    clearRowError(row.id)
  }

  function setSelected(id, checked) {
    const numeric = Number(id)
    const next = new Set(selectedIds.value)
    if (checked) next.add(numeric)
    else next.delete(numeric)
    selectedIds.value = [...next]
  }

  function setPageSelected(ids, checked) {
    const next = new Set(selectedIds.value)
    ;(Array.isArray(ids) ? ids : []).forEach((id) => {
      if (checked) next.add(Number(id))
      else next.delete(Number(id))
    })
    selectedIds.value = [...next]
  }

  /** «Применить к выбранным»: одно значение для отмеченных строк (удобная добавка к A). */
  function applyToSelected(fieldKey, value) {
    const field = fieldMeta.value[fieldKey]
    if (!field || !selectedIds.value.length) return
    const targets = (rows.value || []).filter((row) => selectedIds.value.includes(Number(row.id)))
    targets.forEach((row) => setCell(row, fieldKey, value))
    selectedIds.value = []
  }

  /** Клиентская проверка до запроса: сервер всё равно проверит заново. */
  function validateDrafts() {
    const errors = {}
    Object.entries(drafts.value).forEach(([id, patch]) => {
      const rowId = Number(id)
      Object.entries(patch).forEach(([column, value]) => {
        const field = fields.value.find((f) => f.column === column)
        if (!field) return
        if (field.required && String(value == null ? '' : value).trim() === '') {
          errors[rowId] = errors[rowId] || `«${field.label}»: обязательное поле`
        }
        if (field.maxLength && String(value == null ? '' : value).length > field.maxLength) {
          errors[rowId] = errors[rowId] || `«${field.label}»: не длиннее ${field.maxLength} символов`
        }
      })
      if ('parent_ar_systems_id' in patch && Number(patch.parent_ar_systems_id) === rowId) {
        errors[rowId] = errors[rowId] || 'Система не может быть родителем самой себе'
      }
    })
    return errors
  }

  /**
   * Сохранить черновик: один PATCH со всеми изменёнными строками (по всем страницам).
   * @returns {Promise<{ applied: number, failed: Array }>}
   */
  async function save() {
    if (!dirtyRows.value) return { applied: 0, failed: [] }
    saving.value = true
    error.value = ''
    notice.value = ''
    // Клиентская проверка не блокирует валидные строки: ошибочные остаются в черновике.
    const clientErrors = validateDrafts()
    rowErrors.value = clientErrors

    const updates = Object.entries(drafts.value)
      .filter(([id]) => !clientErrors[Number(id)])
      .map(([id, patch]) => ({ id: Number(id), patch: { ...patch } }))
    if (!updates.length) {
      saving.value = false
      error.value = 'Проверьте подсвеченные строки'
      return { applied: 0, failed: [] }
    }
    try {
      const res = await api.bulkUpdateRegistry(entity, updates)
      const failed = Array.isArray(res.failed) ? res.failed : []
      const failedIds = new Set(failed.map((item) => Number(item.id)))
      const nextDrafts = { ...drafts.value }
      updates.forEach((item) => {
        if (!failedIds.has(item.id)) delete nextDrafts[item.id]
      })
      drafts.value = nextDrafts
      const nextErrors = { ...clientErrors }
      failed.forEach((item) => {
        nextErrors[item.id] = item.error || 'Не удалось сохранить запись'
      })
      rowErrors.value = nextErrors
      if (typeof onSaved === 'function') await onSaved()
      const errorCount = Object.keys(nextErrors).length
      if (errorCount) error.value = `Сохранено ${res.applied || 0}, ошибок: ${errorCount}`
      else notice.value = `Сохранено: ${res.applied || 0}`
      return { applied: res.applied || 0, failed }
    } catch (e) {
      error.value = e.message || 'Не удалось сохранить изменения'
      return { applied: 0, failed: [] }
    } finally {
      saving.value = false
    }
  }

  /** Отменить весь черновик (данные в БД не менялись). */
  function cancel() {
    drafts.value = {}
    rowErrors.value = {}
    selectedIds.value = []
    error.value = ''
    notice.value = ''
  }

  return {
    fields,
    limits,
    editing,
    editFields,
    drafts,
    rowErrors,
    selectedIds,
    saving,
    error,
    notice,
    fieldMeta,
    dirtyRows,
    dirtyCells,
    isDirty,
    optionsFor,
    start,
    stop,
    setEditFields,
    setCell,
    setSelected,
    setPageSelected,
    applyToSelected,
    validateDrafts,
    save,
    cancel,
  }
}



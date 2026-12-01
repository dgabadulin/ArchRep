import { computed } from 'vue'
import { useRegistryBulkEdit } from './useRegistryBulkEdit'
import { useUnsavedGuard } from './useUnsavedGuard'

/**
 * Обвязка режима массовой правки для любого реестра (docs/registry-bulk-edit.md).
 *
 * Вьюха передаёт `entity`, строки и видимые колонки; всё остальное (каталог, черновик,
 * счётчики, guard) живёт здесь. Шаблон подключает `bulk.barProps` и `bulk.tableProps`,
 * поэтому подключение нового реестра — один вызов и несколько атрибутов.
 */
export function useRegistryBulkMode({ entity, rows, visibleCols, onSaved }) {
  const bulk = useRegistryBulkEdit({ entity, rows, onSaved })

  /** Видимые колонки, которые каталог разрешает редактировать: пересечение «Вид» и каталога. */
  const visibleBulkFields = computed(() =>
    bulk.fields.value.filter((field) => visibleCols.value.includes(field.key)),
  )

  /** Правки в строках, которые текущий фильтр/поиск скрыл: они всё равно уйдут в сохранение. */
  const outsideCount = computed(() => {
    const ids = new Set((rows.value || []).map((row) => Number(row.id)))
    return Object.keys(bulk.drafts.value).filter((id) => !ids.has(Number(id))).length
  })

  const barProps = computed(() => ({
    fields: visibleBulkFields.value,
    modelValue: bulk.editFields.value,
    optionsFor: bulk.optionsFor,
    dirtyRows: bulk.dirtyRows.value,
    dirtyCells: bulk.dirtyCells.value,
    selectedCount: bulk.selectedIds.value.length,
    outsideCount: outsideCount.value,
    saving: bulk.saving.value,
    error: bulk.error.value,
    notice: bulk.notice.value,
    limits: bulk.limits.value,
  }))

  const tableProps = computed(() => ({
    editing: bulk.editing.value,
    fieldMeta: bulk.fieldMeta.value,
    editFields: bulk.editFields.value,
    draft: bulk.drafts.value,
    rowErrors: bulk.rowErrors.value,
    selectedIds: bulk.selectedIds.value,
    optionsFor: bulk.optionsFor,
  }))

  async function startBulk() {
    // Каталог грузится внутри start(); список видимых редактируемых полей считаем после него.
    await bulk.start([])
    if (!bulk.editing.value) return
    bulk.setEditFields(visibleBulkFields.value.map((field) => field.key))
  }

  /** Иконка «Массовые изменения» в шапке: вход в режим или выход из него. */
  async function toggleBulk() {
    if (bulk.editing.value) {
      exitBulk()
      return
    }
    await startBulk()
  }

  async function saveBulk() {
    return bulk.save()
  }

  function cancelBulk() {
    if (!bulk.isDirty.value) return
    if (!confirm(`Отменить ${bulk.dirtyRows.value} несохранённых правок? Данные в БД не менялись.`)) return
    bulk.cancel()
  }

  function exitBulk() {
    if (
      bulk.isDirty.value &&
      !confirm(`В черновике ${bulk.dirtyRows.value} записей — они будут потеряны. Выйти из режима?`)
    ) {
      return
    }
    bulk.stop()
  }

  // Уход со страницы при несохранённых правках: предлагаем сохранить (как в карточке системы).
  useUnsavedGuard(
    computed(() => bulk.isDirty.value),
    async () => {
      const res = await bulk.save()
      if (res.failed && res.failed.length) throw new Error('Есть ошибки сохранения')
    },
  )

  return {
    ...bulk,
    visibleBulkFields,
    barProps,
    tableProps,
    outsideCount,
    startBulk,
    toggleBulk,
    saveBulk,
    cancelBulk,
    exitBulk,
  }
}

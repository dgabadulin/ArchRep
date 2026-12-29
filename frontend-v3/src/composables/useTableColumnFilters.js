import { ref, computed } from 'vue'
import {
  getFilterPref,
  setFilterPref,
  applyColumnFilters,
  getDistinctValues,
  isColumnFilterActive,
  serializeActiveFilters,
  getEnumMenuChecked,
} from '../utils/tableColumnFilters'

/**
 * Фильтрация по колонкам (клиент), cookie, применение по ОК.
 * @param {string} tableId
 * @param {{ key: string, filter?: string }[]} columnDefs
 * @param {() => object[]} getRows
 * @param {(row: object, key: string) => unknown} getCellValue
 */
export function useTableColumnFilters(tableId, columnDefs, getRows, getCellValue) {
  const filterState = ref(getFilterPref(tableId, columnDefs))
  const openFilterKey = ref(null)

  function persistFilters() {
    setFilterPref(tableId, serializeActiveFilters(filterState.value, columnDefs))
  }

  const filteredRows = computed(() => {
    const rows = getRows()
    return applyColumnFilters(rows, columnDefs, filterState.value, getCellValue)
  })

  function getColDef(key) {
    return columnDefs.find((c) => c.key === key)
  }

  /** Значения колонки для меню: из всей выборки, без учёта фильтров других колонок. */
  function distinctForColumn(key) {
    return getDistinctValues(getRows(), getCellValue, key)
  }

  function columnFilterActive(key) {
    const col = getColDef(key)
    if (!col) return false
    return isColumnFilterActive(key, col, filterState.value)
  }

  /** Ключи колонок с активными фильтрами (счётчик и подсказка в пустом результате). */
  const activeFilterKeys = computed(() =>
    columnDefs
      .filter((col) => col.filter && isColumnFilterActive(col.key, col, filterState.value))
      .map((col) => col.key),
  )

  function getTextFilter(key) {
    return filterState.value[key]?.contains ?? ''
  }

  function getEnumCheckedForMenu(key) {
    return getEnumMenuChecked(key, filterState.value, distinctForColumn(key))
  }

  function toggleFilterMenu(key) {
    if (openFilterKey.value === key) {
      cancelFilterMenu()
    } else {
      openFilterKey.value = key
    }
  }

  function cancelFilterMenu() {
    openFilterKey.value = null
  }

  /**
   * @param {string} key
   * @param {{ type: string, contains?: string, checked?: string[] }} payload
   */
  function applyFilterFromMenu(key, payload) {
    const col = getColDef(key)
    if (!col) return

    if (payload.type === 'reset') {
      resetColumnFilter(key)
      return
    }

    const next = { ...filterState.value }

    if (payload.type === 'text') {
      const q = (payload.contains ?? '').trim()
      if (!q) delete next[key]
      else next[key] = { type: 'text', contains: payload.contains ?? '' }
    } else if (payload.type === 'enum' || payload.type === 'bool') {
      const distinct = distinctForColumn(key)
      const checked = Array.isArray(payload.checked) ? payload.checked : []
      if (checked.length === 0) {
        // Пустой список значений (в выборке нет строк) — «Выбрать все» + ОК означает «снять
        // фильтр», а не «скрыть все строки»: иначе пользователь остаётся с пустым гридом без выхода.
        if (distinct.length === 0) delete next[key]
        else next[key] = { type: col.filter, mode: 'none' }
      } else if (checked.length >= distinct.length) {
        delete next[key]
      } else {
        next[key] = { type: col.filter, mode: 'subset', selected: checked }
      }
    }

    filterState.value = next
    openFilterKey.value = null
    persistFilters()
  }

  /** Снять фильтр одной колонки (кнопка «Сбросить фильтр» в меню). */
  function resetColumnFilter(key) {
    const next = { ...filterState.value }
    delete next[key]
    filterState.value = next
    openFilterKey.value = null
    persistFilters()
  }

  function resetFilters() {
    filterState.value = {}
    openFilterKey.value = null
    persistFilters()
  }

  /**
   * Применить фильтры извне (дрилдаун с главной, URL-параметр `flt`): заменяет текущие
   * фильтры колонок и сохраняет их в cookie (docs/home-dashboard-metrics.md §6).
   * @param {Record<string, object>} state уже проверенное состояние (sanitizeFilterState)
   */
  function applyExternalFilterState(state) {
    filterState.value = { ...state }
    openFilterKey.value = null
    persistFilters()
  }

  return {
    filterState,
    filteredRows,
    openFilterKey,
    activeFilterKeys,
    applyFilterFromMenu,
    applyExternalFilterState,
    resetFilters,
    resetColumnFilter,
    toggleFilterMenu,
    cancelFilterMenu,
    distinctForColumn,
    columnFilterActive,
    getTextFilter,
    getEnumCheckedForMenu,
  }
}

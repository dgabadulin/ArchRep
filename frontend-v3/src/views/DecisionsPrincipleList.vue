<template>
  <div class="page" v-click-outside="onFilterClickOutside">
    <div class="page-head">
      <h1>Архитектурные решения (ADR)</h1>
      <RegistryPageActions
        primary-label="Добавить"
        :primary-to="linkTo('/decisions/principle/new')"
        :show-primary="canWrite"
        :show-bulk="canWrite && canBulkWrite"
        :bulk-active="bulk.editing.value"
        :show-export="canExport"
        :export-disabled="displayRows.length === 0"
        :export-title="displayRows.length === 0 ? 'Нет данных для выгрузки' : ''"
        :export-loading="excelLoading"
        :columns="columns"
        :visible-cols="visibleCols"
        :col-picker-open="colPickerOpen"
        @export="exportExcel"
        @toggle-cols="colPickerOpen = !colPickerOpen"
        @close-cols="colPickerOpen = false"
        :filters-count="activeFilterCount"
        @reset-filters="resetFilters"
        @toggle-col="toggleCol"
        @bulk="bulk.toggleBulk"
      />
    </div>

    <TableToolbar
      v-model:search="search"
      search-placeholder="Поиск по всем полям таблицы..."
    />

    <RegistryBulkBar
      v-if="bulk.editing.value"
      v-bind="bulk.barProps.value"
      @update:model-value="bulk.setEditFields"
      @apply="bulk.applyToSelected($event.fieldKey, $event.value)"
      @save="bulk.saveBulk"
      @cancel="bulk.cancelBulk"
      @exit="bulk.exitBulk"
    />

    <div v-if="loading" class="loading">Загрузка...</div>
    <div v-else-if="error" class="error">{{ error }}</div>
    <RegistryDataTable
      v-else
      v-bind="bulk.tableProps.value"
      :visible-cols="visibleCols"
      :rows="displayRows"
      :sort-order="sortOrder"
      :open-filter-key="openFilterKey"
      :col-label="colLabel"
      :filter-type-for="filterTypeFor"
      :is-sorted="isSorted"
      :toggle-sort="toggleSort"
      :column-filter-active="columnFilterActive"
      :toggle-filter-menu="toggleFilterMenu"
      :get-text-filter="getTextFilter"
      :get-enum-checked-for-menu="getEnumCheckedForMenu"
      :distinct-for-column="distinctForColumn"
      :apply-filter-from-menu="applyFilterFromMenu"
      :cancel-filter-menu="cancelFilterMenu"
      :reset-filters="resetFilters"
      :active-filter-labels="activeFilterLabels"
      @cell-change="bulk.setCell"
      @toggle-row="bulk.setSelected"
      @toggle-page="bulk.setPageSelected"
    >
      <template #cell="{ row, columnKey }">
        <template v-if="columnKey === 'actions'">
          <router-link
            v-if="canRead"
            :to="linkTo(`/decisions/principle/${row.id}/edit`, { focus: row.id })"
            class="link"
          >
            {{ canWrite ? 'Изменить' : 'Открыть' }}
          </router-link>
          <button
            v-if="canDelete"
            type="button"
            class="btn-link danger"
            @click="remove(row.id)"
          >
            Удалить
          </button>
        </template>
        <template v-else>{{ cellValue(row, columnKey) }}</template>
      </template>
    </RegistryDataTable>
  </div>
</template>

<script setup>
import { computed, ref, watch, onMounted } from 'vue'
import { api } from '../api/client'
import TableToolbar from '../components/TableToolbar.vue'
import RegistryDataTable from '../components/RegistryDataTable.vue'
import RegistryBulkBar from '../components/RegistryBulkBar.vue'
import RegistryPageActions from '../components/RegistryPageActions.vue'
import { useListSearch } from '../composables/useListSearch'
import { useRegistryTable } from '../composables/useRegistryTable'
import { usePermissions } from '../composables/usePermissions'
import { useRegistryBulkMode } from '../composables/useRegistryBulkMode'
import { applyRegistryFilters } from '../utils/registryColumnFilters'
import { vClickOutside } from '../directives/clickOutside'

const { search, linkTo } = useListSearch()
const { can, canRead, canWrite, canExport, canDelete } = usePermissions('adr_principle')
const canBulkWrite = computed(() => can('adr_principle:bulkwrite'))

const columns = applyRegistryFilters([
  { key: 'code', label: 'Код', defaultVisible: true },
  { key: 'name', label: 'Наименование', defaultVisible: true },
  { key: 'status_name', label: 'Статус', defaultVisible: true },
  { key: 'author', label: 'Автор', defaultVisible: false },
  { key: 'context', label: 'Контекст', defaultVisible: false },
  { key: 'decision', label: 'Решение', defaultVisible: false },
  { key: 'consequences', label: 'Последствия', defaultVisible: false },
  { key: 'actions', label: '', defaultVisible: true },
])

const list = ref([])
const loading = ref(true)
const error = ref('')
const excelLoading = ref(false)

function cellValue(row, key) {
  if (key === 'context') {
    const v = row.context
    if (!v) return '—'
    return v.length > 50 ? v.slice(0, 50) + '…' : v
  }
  return row[key] ?? '—'
}

const {
  visibleCols,
  colPickerOpen,
  sortOrder,
  displayRows,
  openFilterKey,
  toggleSort,
  isSorted,
  colLabel,
  filterTypeFor,
  toggleCol,
  onFilterClickOutside,
  resetFilters,
  activeFilterCount,
  activeFilterLabels,
  toggleFilterMenu,
  cancelFilterMenu,
  distinctForColumn,
  columnFilterActive,
  getTextFilter,
  getEnumCheckedForMenu,
  applyFilterFromMenu,
  exportExcel: exportTableExcel,
} = useRegistryTable({
  tableId: 'decisions-principle',
  columns,
  rows: list,
  cellValue,
  defaultSortKey: 'code',
  defaultSortOrder: 'desc',
})

const bulk = useRegistryBulkMode({
  entity: 'adr_principle',
  rows: list,
  visibleCols,
  onSaved: load,
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    list.value = await api.getDecisionsPrinciple({ search: search.value || undefined })
  } catch (e) {
    error.value = e.message || 'Ошибка загрузки'
  } finally {
    loading.value = false
  }
}

async function remove(id) {
  if (!confirm('Удалить принципиальное решение?')) return
  try {
    await api.deleteDecisionPrinciple(id)
    await load()
  } catch (e) {
    error.value = e.message || 'Ошибка удаления'
  }
}

watch(search, (newVal, oldVal) => {
  if (oldVal !== undefined && newVal !== oldVal) resetFilters()
  load()
})
onMounted(load)

async function exportExcel() {
  excelLoading.value = true
  try {
    await exportTableExcel({ sheetName: 'ADR', filename: 'decisions-principle.xlsx' })
  } catch (e) {
    error.value = e.message || 'Ошибка выгрузки'
  } finally {
    excelLoading.value = false
  }
}
</script>

<style scoped>
.link {
  margin-right: 0.5rem;
}
.btn-link {
  color: var(--ar-danger);
}
</style>

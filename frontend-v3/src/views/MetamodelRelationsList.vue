<template>
  <div class="page" v-click-outside="onFilterClickOutside">
    <div class="page-head">
      <h1>Связи объектов управления</h1>
      <RegistryPageActions
        primary-label="Добавить"
        :primary-to="linkTo('/metamodel-relations/new')"
        :show-primary="canWrite"
        :show-bulk="canWrite && canBulkWrite"
        :bulk-active="bulk.editing.value"
        :columns="columns"
        :visible-cols="visibleCols"
        :col-picker-open="colPickerOpen"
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
            :to="linkTo(`/metamodel-relations/${row.id}/edit`, { focus: row.id })"
            class="link"
          >
            {{ canWrite ? 'Изменить' : 'Открыть' }}
          </router-link>
        </template>
        <template v-else>{{ cellValue(row, columnKey) }}</template>
      </template>
    </RegistryDataTable>
  </div>
</template>

<script setup>
import { computed, ref, watch, onMounted } from 'vue'
import { togafApi } from '../api'
import { relationDisplayName } from '../api/graphApi'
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
const { can, canRead, canWrite, canExport } = usePermissions('metamodel_relation')
const canBulkWrite = computed(() => can('metamodel_relation:bulkwrite'))

const columns = applyRegistryFilters([
  { key: 'from_type', label: 'Тип объекта «От»', defaultVisible: true },
  { key: 'from_name', label: 'Объект «От»', defaultVisible: true },
  { key: 'relation_type', label: 'Тип связи', defaultVisible: true },
  { key: 'source', label: 'Источник', filter: 'enum', defaultVisible: true },
  { key: 'to_type', label: 'Тип объекта «К»', defaultVisible: true },
  { key: 'to_name', label: 'Объект «К»', defaultVisible: true },
  { key: 'name', label: 'Название', defaultVisible: true },
  { key: 'actions', label: '', defaultVisible: true },
])

const list = ref([])
const entityTypes = ref([])
const loading = ref(true)
const error = ref('')

/** Подпись типа сущности: display_name (DISP_META_ENTITY_TYPE_TEMPLATE) без кода. */
function entityTypeLabel(code) {
  const found = entityTypes.value.find((et) => et.code === code)
  return found?.display_name || found?.name || code || '—'
}

/** Наименование объекта-конца; без подписи (нет прав/объект удалён) — #id. */
function objectLabel(row, side) {
  const name = side === 'from' ? row.from_entity_name : row.to_entity_name
  if (name) return name
  const id = side === 'from' ? row.from_entity_id : row.to_entity_id
  return id != null && id !== '' ? `#${id}` : '—'
}

function cellValue(row, key) {
  if (key === 'from_type') return entityTypeLabel(row.from_entity_type)
  if (key === 'to_type') return entityTypeLabel(row.to_entity_type)
  if (key === 'from_name') return objectLabel(row, 'from')
  if (key === 'to_name') return objectLabel(row, 'to')
  if (key === 'relation_type') {
    return row.relation_type_display_name || row.relation_type_name || row.relation_type || '—'
  }
  if (key === 'source') return row.relation_type_managed ? 'Автоматически' : 'Вручную'
  if (key === 'name') return relationDisplayName(row) || '—'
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
} = useRegistryTable({
  tableId: 'metamodel-relations-v2',
  columns,
  rows: list,
  cellValue,
  defaultSortKey: 'relation_type',
})

const bulk = useRegistryBulkMode({
  entity: 'metamodel_relation',
  rows: list,
  visibleCols,
  onSaved: load,
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [rows, types] = await Promise.all([
      togafApi.relations({
        ...(search.value ? { search: search.value } : {}),
        with_labels: '1',
      }),
      togafApi.entityTypes().catch(() => []),
    ])
    list.value = rows || []
    if (Array.isArray(types) && types.length) entityTypes.value = types
  } catch (e) {
    error.value = e.message || 'Ошибка загрузки'
  } finally {
    loading.value = false
  }
}

watch(search, (newVal, oldVal) => {
  if (oldVal !== undefined && newVal !== oldVal) resetFilters()
  load()
})
onMounted(load)
</script>


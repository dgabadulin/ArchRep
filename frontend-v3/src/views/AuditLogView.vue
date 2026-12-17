<template>
  <div class="page audit-page">
    <div class="page-head">
      <h1>Аудит изменений</h1>
      <div class="audit-actions">
        <button class="btn btn-secondary" type="button" :disabled="loading" @click="load">
          Обновить
        </button>
        <button class="btn btn-primary" type="button" :disabled="exporting" @click="exportExcel">
          {{ exporting ? 'Выгрузка...' : 'Экспорт в Excel' }}
        </button>
      </div>
    </div>

    <section class="card audit-filters">
      <label>
        <span>С даты</span>
        <input v-model="filters.from" type="date" />
      </label>
      <label>
        <span>По дату</span>
        <input v-model="filters.to" type="date" />
      </label>
      <label>
        <span>Сущность</span>
        <select v-model="filters.entity_type">
          <option value="">Все</option>
          <option v-for="entity in entities" :key="entity.table" :value="entity.table">
            {{ entity.label }}
          </option>
        </select>
      </label>
      <label>
        <span>ID сущности</span>
        <input v-model="filters.entity_id" type="number" min="1" placeholder="id" />
      </label>
      <label>
        <span>Действие</span>
        <select v-model="filters.action">
          <option value="">Все</option>
          <option value="insert">Создание</option>
          <option value="update">Изменение</option>
          <option value="delete">Удаление</option>
        </select>
      </label>
      <label>
        <span>Источник</span>
        <select v-model="filters.source">
          <option value="">Все</option>
          <option v-for="(label, code) in sourceLabels" :key="code" :value="code">{{ label }}</option>
        </select>
      </label>
      <label class="audit-search">
        <span>Поиск</span>
        <input v-model="filters.search" type="search" placeholder="код, пользователь..." @keyup.enter="applyFilters" />
      </label>
      <button class="btn btn-secondary" type="button" @click="applyFilters">Применить</button>
      <button class="btn btn-secondary" type="button" @click="resetFilters">Сбросить</button>
    </section>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="loading" class="loading">Загрузка...</div>

    <template v-else>
      <div class="card table-wrap">
        <table class="table audit-table">
          <thead>
            <tr>
              <th>Когда</th>
              <th>Кто</th>
              <th>Сущность</th>
              <th>Действие</th>
              <th>Источник</th>
              <th>Поля</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id" :class="{ 'row-direct': row.source === 'direct_sql' }">
              <td class="nowrap">{{ formatDate(row.changed_at) }}</td>
              <td>
                <div>{{ row.actor_display_name || row.actor_login || '—' }}</div>
                <div v-if="row.actor_login && row.actor_display_name" class="muted">{{ row.actor_login }}</div>
                <div v-if="!row.actor_user_id" class="muted">db: {{ row.db_user }}</div>
              </td>
              <td>
                <div>{{ row.entity_label || entityLabel(row.entity_type) }}</div>
                <div class="muted">{{ row.entity_code || row.entity_id || '—' }}</div>
              </td>
              <td>{{ actionLabel(row.action) }}</td>
              <td>{{ sourceLabels[row.source] || row.source }}</td>
              <td class="audit-fields">{{ fieldsSummary(row) }}</td>
              <td class="nowrap">
                <button class="btn-link" type="button" @click="openDetails(row)">Детали</button>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="!rows.length" class="empty">Записей нет</p>
        <div class="table-pager">
          <span>Всего: {{ total }} · показано {{ rows.length }}</span>
          <div class="table-pager__controls">
            <button class="btn btn-secondary btn-sm" type="button" :disabled="offset <= 0" @click="prevPage">
              ← Назад
            </button>
            <span>Стр. {{ page }} из {{ pageCount }}</span>
            <button class="btn btn-secondary btn-sm" type="button" :disabled="offset + limit >= total" @click="nextPage">
              Вперёд →
            </button>
          </div>
        </div>
      </div>
    </template>

    <div v-if="selected" class="modal-overlay" @click.self="selected = null">
      <div class="modal audit-detail">
        <div class="modal-head">
          <h3>Изменение #{{ selected.id }}</h3>
          <button class="btn-link" type="button" @click="selected = null">Закрыть</button>
        </div>
        <div class="audit-meta">
          <div><b>Когда:</b> {{ formatDate(selected.changed_at) }}</div>
          <div><b>Кто:</b> {{ selected.actor_display_name || selected.actor_login || '—' }}</div>
          <div><b>Источник:</b> {{ sourceLabels[selected.source] || selected.source }}</div>
          <div><b>Сущность:</b> {{ selected.entity_label || entityLabel(selected.entity_type) }} / {{ selected.entity_code || selected.entity_id }}</div>
          <div v-if="selected.transaction_id"><b>Транзакция:</b> {{ selected.transaction_id }}</div>
          <div v-if="selected.context && Object.keys(selected.context).length"><b>Контекст:</b> {{ JSON.stringify(selected.context) }}</div>
        </div>
        <div v-if="diffRows.length" class="diff">
          <div class="diff-head">
            <span>Поле</span><span>Было</span><span>Стало</span>
          </div>
          <div v-for="item in diffRows" :key="item.field" class="diff-row">
            <span class="diff-field">{{ fieldLabel(item.field) }}</span>
            <span class="diff-old">{{ formatValue(item.before) }}</span>
            <span class="diff-new">{{ formatValue(item.after) }}</span>
          </div>
        </div>
        <p v-else class="muted">Нет детализации полей.</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import { downloadBlob } from '../utils/downloadBlob'

const sourceLabels = {
  ui: 'Интерфейс',
  bulk: 'Массовая правка',
  import: 'Импорт',
  adr: 'ADR',
  job: 'Задание',
  service_operation: 'Сервисная операция',
  migration: 'Миграция',
  manual: 'Ручная правка',
  bootstrap: 'Bootstrap',
  direct_sql: 'Прямой SQL / DBeaver',
  api: 'API',
  auth: 'Аутентификация',
}

const entities = ref([])
const fieldLabels = ref({})
const rows = ref([])
const total = ref(0)
const offset = ref(0)
const limit = 50
const loading = ref(false)
const exporting = ref(false)
const error = ref('')
const selected = ref(null)
const route = useRoute()
// Параметры из URL поддержаны для дрилдауна с главной (docs/home-dashboard-metrics.md §6, issue #172):
// `?search=<автор>`, `?entity_type=<код>`, а также from/to/action/source.
const q = (key) => String((Array.isArray(route.query[key]) ? route.query[key][0] : route.query[key]) || '')
const filters = ref({
  from: q('from'),
  to: q('to'),
  entity_type: q('entity_type'),
  entity_id: q('entity_id'),
  action: q('action'),
  source: q('source'),
  search: q('search'),
})

const page = computed(() => Math.floor(offset.value / limit) + 1)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit)))

function entityLabel(table) {
  const hit = entities.value.find((e) => e.table === table)
  return hit?.label || String(table || '').replace(/^ar_/, '')
}

function fieldLabel(field) {
  return fieldLabels.value[field] || field
}

function actionLabel(action) {
  return { insert: 'Создание', update: 'Изменение', delete: 'Удаление' }[action] || action
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('ru-RU')
}

function formatValue(value) {
  if (value == null) return '—'
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет'
  if (typeof value === 'object') {
    const text = JSON.stringify(value)
    return text.length > 300 ? `${text.slice(0, 300)}…` : text
  }
  const text = String(value)
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

function fieldsSummary(row) {
  const fields = Array.isArray(row.changed_fields) ? row.changed_fields : []
  if (!fields.length) return '—'
  const labels = fields.slice(0, 3).map(fieldLabel)
  return fields.length > 3 ? `${labels.join(', ')} +${fields.length - 3}` : labels.join(', ')
}

const diffRows = computed(() => {
  const row = selected.value
  if (!row) return []
  const fields = Array.isArray(row.changed_fields) && row.changed_fields.length
    ? row.changed_fields
    : [...new Set([...Object.keys(row.before || {}), ...Object.keys(row.after || {})])]
  return fields.map((field) => ({
    field,
    before: row.before ? row.before[field] : null,
    after: row.after ? row.after[field] : null,
  }))
})

function params() {
  return {
    from: filters.value.from || undefined,
    to: filters.value.to ? `${filters.value.to}T23:59:59` : undefined,
    entity_type: filters.value.entity_type || undefined,
    entity_id: filters.value.entity_id || undefined,
    action: filters.value.action || undefined,
    source: filters.value.source || undefined,
    search: filters.value.search || undefined,
    limit,
    offset: offset.value,
  }
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.getAuditChanges(params())
    rows.value = Array.isArray(res.rows) ? res.rows : []
    total.value = Number(res.total) || 0
  } catch (e) {
    error.value = e.message || 'Не удалось загрузить журнал'
  } finally {
    loading.value = false
  }
}

async function loadMeta() {
  try {
    const res = await api.getAuditMeta()
    entities.value = Array.isArray(res.entities) ? res.entities : []
    fieldLabels.value = res.field_labels || {}
  } catch {
    entities.value = []
    fieldLabels.value = {}
  }
}

function applyFilters() {
  offset.value = 0
  load()
}

function resetFilters() {
  filters.value = {
    from: '',
    to: '',
    entity_type: '',
    entity_id: '',
    action: '',
    source: '',
    search: '',
  }
  offset.value = 0
  load()
}

function openDetails(row) {
  selected.value = row
}

function prevPage() {
  offset.value = Math.max(0, offset.value - limit)
  load()
}

function nextPage() {
  if (offset.value + limit >= total.value) return
  offset.value += limit
  load()
}

async function exportExcel() {
  exporting.value = true
  error.value = ''
  try {
    const blob = await api.exportAuditChanges(params())
    downloadBlob(blob, 'audit-changes.xlsx')
  } catch (e) {
    error.value = e.message || 'Не удалось выгрузить журнал'
  } finally {
    exporting.value = false
  }
}

onMounted(() => {
  loadMeta()
  load()
})
</script>

<style scoped>
.audit-page { display: flex; flex-direction: column; gap: 0.8rem; }
.audit-actions { display: flex; gap: 0.5rem; margin-left: auto; }
.audit-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  align-items: flex-end;
  padding: 0.8rem 1rem;
}
.audit-filters label { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.8rem; color: var(--ar-muted); }
.audit-filters input,
.audit-filters select {
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius-sm);
  background: var(--ar-surface);
  color: var(--ar-text);
  font-size: 0.85rem;
}
.audit-search { min-width: 180px; }
.audit-table td { vertical-align: top; font-size: 0.84rem; }
.audit-fields { max-width: 260px; }
.nowrap { white-space: nowrap; }
.row-direct td { background: #fff7ed; }
.muted { color: var(--ar-muted); font-size: 0.78rem; }
.table-pager { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; padding: 0.6rem 1rem; border-top: 1px solid var(--ar-border); font-size: 0.82rem; color: var(--ar-muted); }
.table-pager__controls { display: flex; align-items: center; gap: 0.5rem; margin-left: auto; }
.modal-overlay { position: fixed; inset: 0; background: rgba(26, 29, 46, 0.45); display: flex; align-items: center; justify-content: center; z-index: 100; }
.audit-detail { background: var(--ar-surface); border-radius: var(--ar-radius-lg); padding: 1.2rem; width: min(900px, 94vw); max-height: 86vh; overflow: auto; border: 1px solid var(--ar-border); }
.modal-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.8rem; }
.audit-meta { display: grid; gap: 0.25rem; margin-bottom: 0.8rem; font-size: 0.85rem; }
.diff { border: 1px solid var(--ar-border); border-radius: var(--ar-radius-sm); overflow: hidden; }
.diff-head, .diff-row { display: grid; grid-template-columns: 1fr 1.2fr 1.2fr; gap: 0.5rem; padding: 0.35rem 0.5rem; }
.diff-head { background: var(--ar-row-hover); font-weight: 700; font-size: 0.8rem; }
.diff-row { border-top: 1px solid var(--ar-border); font-size: 0.8rem; }
.diff-field { font-weight: 600; }
.diff-old { color: var(--ar-danger); word-break: break-word; }
.diff-new { color: var(--ar-success); word-break: break-word; }
</style>

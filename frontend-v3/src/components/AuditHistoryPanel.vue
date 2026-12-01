<template>
  <section v-if="canRead" class="audit-history">
    <div class="audit-history-head">
      <h3>История изменений</h3>
      <router-link
        v-if="entityId"
        :to="fullLogLink"
        class="link"
      >Весь журнал</router-link>
    </div>
    <div v-if="loading" class="muted">Загрузка...</div>
    <p v-else-if="error" class="error">{{ error }}</p>
    <p v-else-if="!rows.length" class="muted">Изменений пока нет.</p>
    <ul v-else class="audit-history-list">
      <li v-for="row in rows" :key="row.id">
        <div class="audit-history-when">{{ formatDate(row.changed_at) }}</div>
        <div class="audit-history-main">
          <b>{{ actionLabel(row.action) }}</b>
          <span class="muted"> · {{ row.actor_display_name || row.actor_login || 'система' }}</span>
          <div class="muted">{{ fieldsSummary(row) }}</div>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { api } from '../api/client'
import { authStore } from '../auth/authStore'

const props = defineProps({
  entityType: { type: String, required: true },
  entityId: { type: [Number, String], default: null },
  limit: { type: Number, default: 20 },
})

const canRead = computed(() => authStore.hasPermission('audit:read'))
const rows = ref([])
const loading = ref(false)
const error = ref('')

const fullLogLink = computed(() => ({
  path: '/settings/administration/audit',
  query: { entity_type: props.entityType, entity_id: String(props.entityId || '') },
}))

function actionLabel(action) {
  return { insert: 'Создано', update: 'Изменено', delete: 'Удалено' }[action] || action
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('ru-RU')
}

function fieldsSummary(row) {
  const fields = Array.isArray(row.changed_fields) ? row.changed_fields : []
  return fields.length ? fields.slice(0, 5).join(', ') : '—'
}

async function load() {
  if (!canRead.value || !props.entityId) {
    rows.value = []
    return
  }
  loading.value = true
  error.value = ''
  try {
    const res = await api.getAuditEntityHistory(props.entityType, props.entityId, { limit: props.limit })
    rows.value = Array.isArray(res.rows) ? res.rows : []
  } catch (e) {
    error.value = e.message || 'Не удалось загрузить историю'
  } finally {
    loading.value = false
  }
}

// authStore загружается асинхронно: canRead может стать true уже после mounted.
watch(
  () => [props.entityType, props.entityId, props.limit, canRead.value],
  () => { load() },
  { immediate: true },
)
</script>

<style scoped>
.audit-history { margin-top: 1rem; border-top: 1px solid var(--ar-border); padding-top: 0.8rem; }
.audit-history-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.5rem; }
.audit-history-head h3 { margin: 0; font-size: 1rem; }
.audit-history-list { list-style: none; margin: 0; padding: 0; }
.audit-history-list li { display: flex; gap: 0.8rem; padding: 0.4rem 0; border-top: 1px dashed var(--ar-border); font-size: 0.84rem; }
.audit-history-list li:first-child { border-top: 0; }
.audit-history-when { min-width: 150px; color: var(--ar-muted); }
.audit-history-main { min-width: 0; }
.muted { color: var(--ar-muted); }
</style>

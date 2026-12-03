<template>
  <section class="card bulk-bar">
    <div class="bulk-row">
      <span class="bulk-title">Массовые изменения</span>
      <span class="badge">лимит: {{ limits.maxRows }} записей</span>
      <span class="badge">полей в строке: {{ limits.maxFields }}</span>
      <span class="bulk-stats">
        Изменено записей: <b>{{ dirtyRows }}</b> · ячеек: <b>{{ dirtyCells }}</b>
        <template v-if="outsideCount"> · вне среза: <b>{{ outsideCount }}</b></template>
        <template v-if="selectedCount"> · выбрано: <b>{{ selectedCount }}</b></template>
      </span>
    </div>

    <div class="bulk-row">
      <span class="muted">Поля для правки:</span>
      <label v-for="field in fields" :key="field.key" class="chip">
        <input
          type="checkbox"
          :checked="modelValue.includes(field.key)"
          @change="toggleField(field.key, $event.target.checked)"
        />
        {{ field.label }}
        <span class="chip-kind">{{ kindLabel(field) }}</span>
      </label>
      <span v-if="!fields.length" class="muted">
        Нет видимых редактируемых колонок — включите их в «Вид».
      </span>
    </div>

    <div class="bulk-row">
      <span class="muted">Применить к выбранным:</span>
      <select v-model="applyKey" class="bar-select" :disabled="!checkedFields.length">
        <option v-for="field in checkedFields" :key="field.key" :value="field.key">{{ field.label }}</option>
      </select>
      <select
        v-if="applyField && applyField.type === 'ref'"
        v-model="applyValue"
        class="bar-select"
      >
        <option value="">— (пусто)</option>
        <option v-for="opt in optionsFor ? optionsFor(applyField) : []" :key="opt.id" :value="String(opt.id)">
          {{ opt.label }}
        </option>
      </select>
      <select v-else-if="applyField && applyField.type === 'bool'" v-model="applyValue" class="bar-select">
        <option v-if="applyField.nullable" value="">— (пусто)</option>
        <option value="false">Нет</option>
        <option value="true">Да</option>
      </select>
      <input
        v-else-if="applyField && applyField.type === 'date'"
        v-model="applyValue"
        class="bar-input"
        type="date"
      />
      <input
        v-else-if="applyField && applyField.type === 'number'"
        v-model="applyValue"
        class="bar-input"
        type="text"
        inputmode="decimal"
        placeholder="число"
      />
      <input
        v-else-if="applyField"
        v-model="applyValue"
        class="bar-input"
        type="text"
        placeholder="значение"
      />
      <button
        class="btn btn-secondary btn-sm"
        type="button"
        :disabled="!selectedCount || !applyField"
        @click="apply"
      >
        Применить
      </button>
    </div>

    <div class="bulk-row">
      <button class="btn btn-primary" type="button" :disabled="!dirtyRows || saving" @click="$emit('save')">
        {{ saving ? 'Сохранение...' : `Сохранить (${dirtyRows})` }}
      </button>
      <button class="btn btn-secondary" type="button" :disabled="!dirtyRows || saving" @click="$emit('cancel')">
        Отменить правки
      </button>
      <button class="btn btn-danger" type="button" :disabled="saving" @click="$emit('exit')">
        Выйти из режима
      </button>
      <span v-if="error" class="bar-error">{{ error }}</span>
      <span v-else-if="notice" class="bar-notice">{{ notice }}</span>
      <span v-else class="muted">Черновик переживает пагинацию; сохранение — одно на все страницы.</span>
    </div>
  </section>
</template>

<script setup>
/**
 * Панель режима массовых изменений (docs/registry-bulk-edit.md).
 *
 * Показывает только видимые редактируемые поля (пересечение «Вид» и каталога),
 * счётчики черновика и «применить значение к выбранным». Сохранение — кнопкой:
 * один PATCH на все страницы, который делает родитель через `useRegistryBulkEdit`.
 */
import { computed, ref, watch } from 'vue'

const props = defineProps({
  /** Видимые редактируемые поля каталога. */
  fields: { type: Array, default: () => [] },
  /** Ключи колонок, которые сейчас редактируются. */
  modelValue: { type: Array, default: () => [] },
  optionsFor: { type: Function, default: null },
  dirtyRows: { type: Number, default: 0 },
  dirtyCells: { type: Number, default: 0 },
  selectedCount: { type: Number, default: 0 },
  outsideCount: { type: Number, default: 0 },
  saving: { type: Boolean, default: false },
  error: { type: String, default: '' },
  notice: { type: String, default: '' },
  limits: { type: Object, default: () => ({ maxRows: 500, maxFields: 20 }) },
})

const emit = defineEmits(['update:modelValue', 'apply', 'save', 'cancel', 'exit'])

const applyKey = ref('')
const applyValue = ref('')

const checkedFields = computed(() =>
  props.fields.filter((field) => props.modelValue.includes(field.key)),
)
const applyField = computed(() =>
  props.fields.find((field) => field.key === applyKey.value) || null,
)

watch(checkedFields, (list) => {
  if (!list.some((field) => field.key === applyKey.value)) {
    applyKey.value = list.length ? list[0].key : ''
  }
}, { immediate: true })

watch(applyKey, () => { applyValue.value = '' })

function kindLabel(field) {
  if (field.type === 'ref') return 'список'
  if (field.type === 'bool') return 'Да/Нет'
  if (field.type === 'date') return 'дата'
  if (field.type === 'number') return 'число'
  if (field.type === 'textarea') return 'текст'
  return 'текст'
}

function toggleField(key, checked) {
  const next = new Set(props.modelValue)
  if (checked) next.add(key)
  else next.delete(key)
  emit('update:modelValue', [...next])
}

function apply() {
  const field = applyField.value
  if (!field) return
  const raw = applyValue.value
  let value = raw
  if (field.type === 'ref') value = raw === '' ? null : Number(raw)
  else if (field.type === 'bool') value = raw === '' ? null : raw === 'true'
  else if (field.type === 'number') {
    // Десятичная запятая допустима; ошибки диапазона проверит сервер (issue #156).
    value = raw === '' ? null : Number(String(raw).trim().replace(',', '.'))
  }
  emit('apply', { fieldKey: field.key, value })
}
</script>

<style scoped>
.bulk-bar {
  padding: 0.8rem 1rem;
  margin-bottom: 1rem;
  border-left: 4px solid var(--ar-accent);
}
.bulk-row {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  align-items: center;
}
.bulk-row + .bulk-row {
  margin-top: 0.55rem;
  padding-top: 0.55rem;
  border-top: 1px dashed var(--ar-border);
}
.bulk-title {
  font-weight: 700;
  margin-right: 0.3rem;
}
.badge {
  display: inline-block;
  font-size: 0.7rem;
  padding: 0.08rem 0.4rem;
  border-radius: 999px;
  border: 1px solid var(--ar-border);
  color: var(--ar-muted);
  background: var(--ar-surface);
}
.bulk-stats {
  margin-left: auto;
  font-size: 0.82rem;
  color: var(--ar-muted);
}
.bulk-stats b {
  color: var(--ar-text);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 1px solid var(--ar-border);
  border-radius: 999px;
  padding: 0.2rem 0.6rem;
  font-size: 0.8rem;
  background: var(--ar-surface);
  cursor: pointer;
  user-select: none;
}
.chip input {
  margin: 0;
}
.chip-kind {
  font-size: 0.72rem;
  color: var(--ar-muted);
}
.bar-select,
.bar-input {
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius-sm);
  font-size: 0.85rem;
  background: var(--ar-surface);
  color: var(--ar-text);
  max-width: 240px;
}
.bar-select:focus,
.bar-input:focus {
  outline: none;
  border-color: var(--ar-accent);
  box-shadow: 0 0 0 2px var(--ar-accent-muted);
}
.bar-error {
  color: var(--ar-danger);
  font-size: 0.85rem;
}
.bar-notice {
  color: var(--ar-success);
  font-size: 0.85rem;
}
.btn-danger {
  background: var(--ar-surface);
  color: var(--ar-danger);
  border-color: #f3c9c9;
}
.btn-danger:hover:not(:disabled) {
  background: #fdf2f2;
}
</style>


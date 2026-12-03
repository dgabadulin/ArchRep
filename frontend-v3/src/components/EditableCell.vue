<template>
  <select
    v-if="field.type === 'bool'"
    class="cell-select"
    :class="{ invalid }"
    :value="boolValue"
    :disabled="disabled"
    :title="columnHint"
    @change="onBool"
  >
    <option v-if="field.nullable" value="">—</option>
    <option value="false">Нет</option>
    <option value="true">Да</option>
  </select>

  <select
    v-else-if="field.type === 'ref' && !field.search"
    class="cell-select"
    :class="{ invalid }"
    :value="refValue"
    :disabled="disabled"
    :title="columnHint"
    @change="onSelect"
  >
    <option value="">—</option>
    <option v-for="opt in options" :key="opt.id" :value="String(opt.id)">{{ opt.label }}</option>
  </select>

  <div v-else-if="field.type === 'ref'" ref="root" class="ref-combobox">
    <input
      ref="inputEl"
      class="cell-input"
      :class="{ invalid }"
      type="text"
      :value="open ? query : currentLabel"
      :placeholder="currentLabel || '—'"
      :disabled="disabled"
      :title="columnHint"
      @focus="onFocus"
      @input="onComboboxInput"
      @keydown.esc="close"
      @keydown.enter.prevent="pickFirst"
      @blur="onBlur"
    />
    <ul v-if="open" class="ref-list" :style="listStyle">
      <li class="ref-item" :class="{ active: !refValue }" @mousedown.prevent="pick(null)">—</li>
      <li
        v-for="opt in filteredOptions"
        :key="opt.id"
        class="ref-item"
        :class="{ active: String(opt.id) === String(refValue) }"
        @mousedown.prevent="pick(opt)"
      >
        {{ opt.label }}
      </li>
      <li v-if="!filteredOptions.length" class="ref-empty">Нет совпадений</li>
    </ul>
  </div>

  <textarea
    v-else-if="field.type === 'textarea'"
    class="cell-textarea"
    :class="{ invalid }"
    rows="1"
    :value="textValue"
    :disabled="disabled"
    :title="columnHint"
    @change="onText"
  ></textarea>

  <input
    v-else-if="field.type === 'date'"
    class="cell-input"
    :class="{ invalid }"
    type="date"
    :value="dateValue"
    :disabled="disabled"
    :title="columnHint"
    @change="onText"
  />

  <input
    v-else-if="field.type === 'number'"
    class="cell-input"
    :class="{ invalid }"
    type="text"
    inputmode="decimal"
    :value="numberValue"
    :disabled="disabled"
    :title="columnHint"
    @change="onText"
  />

  <input
    v-else
    class="cell-input"
    :class="{ invalid }"
    type="text"
    :value="textValue"
    :maxlength="field.maxLength || undefined"
    :disabled="disabled"
    :title="columnHint"
    @change="onText"
  />
</template>

<script setup>
/**
 * Редактор ячейки реестра (массовая правка, вариант A).
 *
 * Значение списочного поля — это id колонки БД (`vendor_ar_partners_id`), но пользователь
 * видит и выбирает название: `options` приходят из справочника, `currentLabel` — из строки
 * списка. Для длинных справочников (`field.search`) — комбобокс с фильтром по подстроке,
 * для коротких — нативный `<select>`.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  /** Описание поля из каталога: `GET /api/registries/<entity>/fields`. */
  field: { type: Object, required: true },
  /** id справочника (ref), boolean (bool) или текст. */
  modelValue: { type: [String, Number, Boolean, null], default: null },
  /** Варианты списочного поля: `{ id, label }`. */
  options: { type: Array, default: () => [] },
  /** Подпись текущего значения строки — показывается, когда комбобокс закрыт. */
  currentLabel: { type: String, default: '' },
  /** Строка с ошибкой сохранения — подсвечиваем контрол. */
  invalid: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue'])

const root = ref(null)
const inputEl = ref(null)
const open = ref(false)
const query = ref('')
/** Позиция списка: fixed, иначе `.table-wrap` с overflow обрезает выпадающий список. */
const listStyle = ref({})

let viewportListening = false

/** Пересчитать fixed-позицию по текущему положению input (F5 не нужен, но scroll/resize — да). */
function updateListPosition() {
  const rect = inputEl.value ? inputEl.value.getBoundingClientRect() : null
  if (!rect) return
  listStyle.value = {
    position: 'fixed',
    top: `${Math.round(rect.bottom + 4)}px`,
    left: `${Math.round(rect.left)}px`,
    width: `${Math.round(rect.width)}px`,
  }
}

function onViewportChange() {
  if (open.value) updateListPosition()
}

function attachViewportListeners() {
  if (viewportListening || typeof window === 'undefined') return
  // capture=true: ловим scroll не только window, но и `.table-wrap`/других контейнеров.
  window.addEventListener('scroll', onViewportChange, true)
  window.addEventListener('resize', onViewportChange)
  viewportListening = true
}

function detachViewportListeners() {
  if (!viewportListening || typeof window === 'undefined') return
  window.removeEventListener('scroll', onViewportChange, true)
  window.removeEventListener('resize', onViewportChange)
  viewportListening = false
}

watch(open, (isOpen) => {
  if (isOpen) {
    updateListPosition()
    attachViewportListeners()
  } else {
    detachViewportListeners()
  }
})

onBeforeUnmount(detachViewportListeners)

/** В БД `external_system` — boolean NOT NULL, поэтому пустого состояния нет;
 *  у nullable-колонок (`backup_configured`, issue #156) пустое значение = «не заполнено». */
const boolValue = computed(() => {
  if (props.modelValue == null) return props.field && props.field.nullable ? '' : 'false'
  return props.modelValue ? 'true' : 'false'
})
const refValue = computed(() => (props.modelValue == null ? '' : String(props.modelValue)))
const textValue = computed(() => (props.modelValue == null ? '' : String(props.modelValue)))
/** Число показываем по-русски (десятичная запятая), на сервер уходит как есть — issue #156. */
const numberValue = computed(() => {
  const raw = props.modelValue
  if (raw == null || raw === '') return ''
  const num = Number(raw)
  return Number.isFinite(num) ? String(num).replace('.', ',') : String(raw)
})
/** `pg` может вернуть timestamp/ISO — input[type=date] принимает только YYYY-MM-DD. */
const dateValue = computed(() => {
  const raw = props.modelValue
  if (raw == null || raw === '') return ''
  const value = String(raw)
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : value
})
const columnHint = computed(() => (props.field.column ? `Поле в БД: ${props.field.column}` : ''))

const filteredOptions = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = q
    ? props.options.filter((opt) => String(opt.label).toLowerCase().includes(q))
    : props.options
  return list.slice(0, 100)
})

function onBool(event) {
  const value = event.target.value
  emit('update:modelValue', value === '' ? null : value === 'true')
}

function onSelect(event) {
  const value = event.target.value
  emit('update:modelValue', value === '' ? null : Number(value))
}

function onText(event) {
  emit('update:modelValue', event.target.value)
}

function onFocus() {
  open.value = true
  query.value = ''
  updateListPosition()
}

function onComboboxInput(event) {
  query.value = event.target.value
  open.value = true
}

/** Закрытие с задержкой: mousedown по варианту успевает сработать раньше blur. */
function onBlur() {
  setTimeout(() => { open.value = false }, 120)
}

function close() {
  open.value = false
}

function pick(option) {
  emit('update:modelValue', option ? option.id : null)
  open.value = false
}

function pickFirst() {
  if (filteredOptions.value.length === 1) pick(filteredOptions.value[0])
  else open.value = true
}
</script>

<style scoped>
.cell-input,
.cell-select,
.cell-textarea {
  width: 100%;
  padding: 0.32rem 0.42rem;
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius-sm);
  font-size: 0.85rem;
  font-family: inherit;
  color: var(--ar-text);
  background: var(--ar-surface);
}
.cell-textarea {
  resize: vertical;
  min-height: 2.1rem;
}
.cell-input:focus,
.cell-select:focus,
.cell-textarea:focus {
  outline: none;
  border-color: var(--ar-accent);
  box-shadow: 0 0 0 2px var(--ar-accent-muted);
}
.cell-input.invalid,
.cell-select.invalid,
.cell-textarea.invalid {
  border-color: var(--ar-danger);
  box-shadow: 0 0 0 2px rgba(185, 28, 28, 0.12);
}
.ref-combobox {
  position: relative;
  min-width: 160px;
}
.ref-list {
  z-index: 60;
  max-height: 220px;
  overflow: auto;
  margin: 0;
  padding: 0.2rem 0;
  list-style: none;
  background: var(--ar-surface);
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius-sm);
  box-shadow: 0 10px 24px rgba(15, 17, 23, 0.16);
}
.ref-item {
  padding: 0.28rem 0.5rem;
  font-size: 0.85rem;
  cursor: pointer;
}
.ref-item:hover,
.ref-item.active {
  background: var(--ar-accent-soft);
}
.ref-empty {
  padding: 0.28rem 0.5rem;
  font-size: 0.82rem;
  color: var(--ar-muted);
}
</style>

<template>
  <div class="col-picker-wrap" v-click-outside="() => $emit('close')">
    <button
      type="button"
      class="icon-btn"
      :class="{ active: hiddenCount > 0 }"
      :aria-label="buttonLabel"
      :title="buttonLabel"
      aria-haspopup="true"
      :aria-expanded="open ? 'true' : 'false'"
      @click.stop="$emit('toggle')"
    >
      <Columns3 :size="18" aria-hidden="true" />
    </button>
    <div v-if="open" class="col-picker-dropdown">
      <p class="col-picker-hint">
        Видимо {{ visibleCols.length }} из {{ pickerColumns.length }}
      </p>
      <div class="col-picker-grid">
        <label v-for="col in pickerColumns" :key="col.key" class="col-picker-item">
          <input
            type="checkbox"
            :checked="visibleCols.includes(col.key)"
            @change="$emit('toggle-col', col.key)"
          />
          <span class="col-picker-label">{{ col.label || col.key }}</span>
        </label>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * Настройка видимых колонок реестра.
 *
 * Вариант 2 панели действий: это иконка-настройка 36×36 (не текстовая кнопка),
 * с активным состоянием, если часть колонок скрыта. Название — в `aria-label`/`title`.
 *
 * Список колонок — в два столбца с внутренним скроллом: в реестрах с десятками полей
 * (Каталог ИС, issue #156) одностолбцовый список упирался в низ экрана.
 * Колонка `actions` в списке не показывается — служебную ссылку «Изменить» не скрываем.
 */
import { computed } from 'vue'
import { Columns3 } from 'lucide-vue-next'
import { vClickOutside } from '../directives/clickOutside'

const props = defineProps({
  columns: { type: Array, required: true },
  visibleCols: { type: Array, required: true },
  open: { type: Boolean, default: false },
})

defineEmits(['toggle', 'close', 'toggle-col'])

const pickerColumns = computed(() => props.columns.filter((col) => col.key !== 'actions'))

const hiddenCount = computed(() =>
  props.columns.filter((col) => col.key !== 'actions' && !props.visibleCols.includes(col.key)).length,
)

const buttonLabel = computed(() =>
  hiddenCount.value
    ? `Видимые колонки (скрыто: ${hiddenCount.value})`
    : 'Видимые колонки',
)
</script>

<style scoped>
.col-picker-wrap {
  position: relative;
}
.icon-btn {
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius);
  background: var(--ar-surface);
  color: var(--ar-text);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}
.icon-btn:hover {
  background: var(--ar-row-hover);
  border-color: #d0d3dc;
}
.icon-btn.active {
  background: var(--ar-accent-soft);
  border-color: var(--ar-accent);
  color: var(--ar-link);
}
.icon-btn:focus-visible {
  outline: 2px solid var(--ar-accent);
  outline-offset: 2px;
}
.col-picker-dropdown {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 2px;
  background: var(--ar-surface);
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius-sm);
  box-shadow: var(--ar-shadow-card);
  padding: 0.5rem 0.7rem;
  /* Ширина по содержимому с запасом +50 % к прежним 260 px: подписи колонок
     не должны рваться посреди слова (было «Организац ия-владелец»). */
  width: max-content;
  min-width: 390px;
  max-width: min(960px, calc(100vw - 2rem));
  z-index: 50;
}
.col-picker-hint {
  margin: 0 0 0.35rem;
  font-size: 0.78rem;
  color: var(--ar-muted);
}
/* Два столбца + внутренний скролл: длинный список колонок не упирается в низ экрана.
   Нижняя граница столбца (160 px) держит подписи вроде «Организация-владелец» в одну-две строки. */
.col-picker-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(160px, 1fr));
  gap: 0.1rem 1.1rem;
  max-height: min(60vh, 420px);
  overflow: auto;
}
.col-picker-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0;
  cursor: pointer;
  font-size: 0.9rem;
}
.col-picker-label {
  line-height: 1.25;
  /* Перенос только по словам/дефису, без разрыва посреди слова. */
  overflow-wrap: normal;
  word-break: normal;
  hyphens: none;
}
@media (max-width: 720px) {
  .col-picker-grid {
    grid-template-columns: 1fr;
  }
}
</style>


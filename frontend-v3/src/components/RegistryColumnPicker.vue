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
      <label v-for="col in columns" :key="col.key" class="col-picker-item">
        <input
          type="checkbox"
          :checked="visibleCols.includes(col.key)"
          @change="$emit('toggle-col', col.key)"
        />
        {{ col.label || col.key }}
      </label>
    </div>
  </div>
</template>

<script setup>
/**
 * Настройка видимых колонок реестра.
 *
 * Вариант 2 панели действий: это иконка-настройка 36×36 (не текстовая кнопка),
 * с активным состоянием, если часть колонок скрыта. Название — в `aria-label`/`title`.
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
  padding: 0.5rem;
  min-width: 180px;
  z-index: 50;
}
.col-picker-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0;
  cursor: pointer;
  font-size: 0.9rem;
  white-space: nowrap;
}
</style>


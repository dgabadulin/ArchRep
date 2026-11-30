<template>
  <div class="registry-actions">
    <button
      v-if="showBulk"
      type="button"
      class="icon-btn"
      :class="{ active: bulkActive }"
      :aria-label="bulkLabel"
      :title="bulkLabel"
      :aria-pressed="bulkActive ? 'true' : 'false'"
      @click="$emit('bulk')"
    >
      <Pencil :size="18" aria-hidden="true" />
    </button>

    <button
      v-if="showExport"
      type="button"
      class="icon-btn"
      :aria-label="exportLabel"
      :title="exportTitle || exportLabel"
      :disabled="exportDisabled || exportLoading"
      @click="$emit('export')"
    >
      <Loader2 v-if="exportLoading" :size="18" class="spin" aria-hidden="true" />
      <Download v-else :size="18" aria-hidden="true" />
    </button>

    <RegistryColumnPicker
      :columns="columns"
      :visible-cols="visibleCols"
      :open="colPickerOpen"
      @toggle="$emit('toggle-cols')"
      @close="$emit('close-cols')"
      @toggle-col="$emit('toggle-col', $event)"
    />

    <router-link
      v-if="showPrimary && primaryTo"
      :to="primaryTo"
      class="btn btn-primary registry-primary"
      :aria-label="primaryLabel"
      :title="primaryLabel"
    >
      <Plus :size="16" aria-hidden="true" />
      <span class="primary-label">{{ primaryLabel }}</span>
    </router-link>
    <button
      v-else-if="showPrimary"
      type="button"
      class="btn btn-primary registry-primary"
      :aria-label="primaryLabel"
      :title="primaryLabel"
      @click="$emit('primary')"
    >
      <Plus :size="16" aria-hidden="true" />
      <span class="primary-label">{{ primaryLabel }}</span>
    </button>
  </div>
</template>

<script setup>
/**
 * Панель действий реестра (вариант 2: компактные иконки).
 *
 * Один primary с текстом, secondary — иконки 36×36 с `aria-label`/`title`, «Вид» —
 * иконка с dropdown. Так шапка любого реестра занимает одну строку; на ширине
 * ≤ 980 px primary тоже становится иконкой (лейбл скрывается, доступное имя остаётся).
 * См. docs/registry-action-bar.md.
 */
import { Download, Loader2, Pencil, Plus } from 'lucide-vue-next'
import RegistryColumnPicker from './RegistryColumnPicker.vue'

defineProps({
  primaryLabel: { type: String, default: '' },
  primaryTo: { type: [String, Object], default: null },
  showPrimary: { type: Boolean, default: true },
  showExport: { type: Boolean, default: false },
  exportLabel: { type: String, default: 'Экспорт в Excel' },
  exportTitle: { type: String, default: '' },
  exportDisabled: { type: Boolean, default: false },
  exportLoading: { type: Boolean, default: false },
  showBulk: { type: Boolean, default: false },
  bulkActive: { type: Boolean, default: false },
  bulkLabel: { type: String, default: 'Массовые изменения' },
  columns: { type: Array, required: true },
  visibleCols: { type: Array, required: true },
  colPickerOpen: { type: Boolean, default: false },
})

defineEmits(['export', 'bulk', 'toggle-cols', 'close-cols', 'toggle-col', 'primary'])
</script>

<style scoped>
.registry-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-left: auto;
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
.icon-btn:hover:not(:disabled) {
  background: var(--ar-row-hover);
  border-color: #d0d3dc;
}
.icon-btn.active {
  background: var(--ar-accent-soft);
  border-color: var(--ar-accent);
  color: var(--ar-link);
}
.icon-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.icon-btn:focus-visible,
.registry-primary:focus-visible {
  outline: 2px solid var(--ar-accent);
  outline-offset: 2px;
}
.registry-primary {
  min-width: 160px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
}
.spin {
  animation: registry-spin 1s linear infinite;
}
@keyframes registry-spin {
  to { transform: rotate(360deg); }
}
@media (max-width: 980px) {
  .registry-primary {
    width: 36px;
    min-width: 36px;
    padding: 0;
  }
  .registry-primary .primary-label {
    display: none;
  }
}
</style>

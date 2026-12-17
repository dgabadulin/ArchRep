<template>
  <div class="page home-page">
    <div class="home-head">
      <div>
        <h1 class="home-title">Состояние каталога</h1>
        <p class="home-sub">Наполненность репозитория и проблемы в данных · переходы — по правам реестров</p>
      </div>
      <button class="btn btn-secondary btn-sm" type="button" :disabled="loading" @click="load">Обновить</button>
    </div>

    <p v-if="loading && !loaded" class="home-state">Загрузка показателей…</p>
    <p v-else-if="error" class="home-state home-state--err">
      Не удалось загрузить показатели: {{ error }}
    </p>
    <template v-else>
      <section v-for="section in sections" :key="section.title" class="home-section">
        <h2 class="section-title">{{ section.title }}</h2>
        <div class="dash-grid" :class="`dash-grid--${section.layout}`">
          <article v-for="d in section.dashboards" :key="d.code" class="dash-card">
            <header class="dash-head">
              <span class="dash-num">{{ d.number }}</span>
              <h3 class="dash-title">{{ d.title }}</h3>
            </header>

            <template v-if="d.kind === 'donut'">
              <div class="donut-wrap">
                <svg viewBox="0 0 120 120" class="donut" role="img" :aria-label="d.title">
                  <circle cx="60" cy="60" :r="R" fill="none" stroke="var(--ar-border)" stroke-width="14" />
                  <circle
                    v-for="seg in donutSegments(d)"
                    :key="seg.key"
                    cx="60"
                    cy="60"
                    :r="R"
                    fill="none"
                    :stroke="seg.color"
                    stroke-width="14"
                    :stroke-dasharray="`${seg.len} ${CIRC - seg.len}`"
                    :stroke-dashoffset="-seg.offset"
                    transform="rotate(-90 60 60)"
                  />
                </svg>
                <div class="donut-center">
                  <span class="donut-value">{{ d.center?.value }}{{ d.center?.suffix || '' }}</span>
                  <span class="donut-caption">{{ d.center?.caption }}</span>
                </div>
              </div>
              <ul class="legend">
                <li v-for="it in d.items" :key="it.key" class="legend-row">
                  <span class="legend-dot" :style="{ background: it.color || '#b4b9c7' }"></span>
                  <span class="legend-label" :title="it.label">{{ it.label }}</span>
                  <span class="legend-value">{{ fmt(it.value) }}</span>
                  <Drill :item="it" />
                </li>
              </ul>
            </template>

            <template v-else-if="d.kind === 'bars'">
              <ul class="bar-list">
                <li v-for="it in d.items" :key="it.key" class="bar-row">
                  <div class="bar-head">
                    <span class="bar-label" :title="it.label">{{ it.label }}</span>
                    <span class="bar-value">{{ fmt(it.value) }} <small>{{ pctText(it.percent) }}</small></span>
                    <Drill :item="it" />
                  </div>
                  <div class="bar-track">
                    <span class="bar-fill" :style="{ width: barWidth(it.percent), background: it.color || 'var(--ar-accent)' }"></span>
                  </div>
                </li>
              </ul>
            </template>

            <template v-else-if="d.kind === 'thresholds'">
              <ul class="thr-list">
                <li v-for="it in d.items" :key="it.key" class="thr-row" :class="`thr-row--${it.severity || 'ok'}`">
                  <span class="thr-label" :title="it.label">
                    {{ it.label }}
                    <small v-if="it.sub" class="thr-sub">{{ it.sub }}</small>
                  </span>
                  <span class="thr-value">
                    <b>{{ pctText(it.percent) }}</b>
                    <small>{{ fmt(it.value) }} / {{ fmt(it.total ?? d.total) }}</small>
                  </span>
                  <Drill :item="it" />
                </li>
              </ul>
            </template>
            <template v-else-if="d.kind === 'stack'">
              <div class="stack-bar">
                <span
                  v-for="it in d.items"
                  :key="it.key"
                  class="stack-seg"
                  :style="{ width: barWidth(it.percent), background: it.color || '#b4b9c7' }"
                  :title="`${it.label}: ${fmt(it.value)}`"
                ></span>
              </div>
              <ul class="legend">
                <li v-for="it in d.items" :key="it.key" class="legend-row">
                  <span class="legend-dot" :style="{ background: it.color || '#b4b9c7' }"></span>
                  <span class="legend-label" :title="it.label">{{ it.label }}</span>
                  <span class="legend-value">{{ fmt(it.value) }} <small>{{ pctText(it.percent) }}</small></span>
                  <Drill :item="it" />
                </li>
              </ul>
            </template>

            <template v-else-if="d.kind === 'tiles'">
              <div class="tiles-figure">{{ fmt(d.value) }}</div>
              <div class="pill-row">
                <span v-for="it in d.items" :key="it.key" class="pill" :class="`pill--${it.tone || 'ok'}`">
                  {{ it.label }}: <b>{{ fmt(it.value) }}</b>
                  <Drill :item="it" />
                </span>
              </div>
            </template>

            <p v-if="d.note" class="dash-note">{{ d.note }}</p>
          </article>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { defineComponent, h, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { api } from '../api/client'

const R = 46
const CIRC = 2 * Math.PI * R

/** Ссылка дрилдауна у показателя: ↗ при праве на реестр, 🔒 при его отсутствии. */
const Drill = defineComponent({
  name: 'HomeDrill',
  props: { item: { type: Object, required: true } },
  render() {
    const it = this.item
    if (it.href) {
      return h(
        RouterLink,
        { to: it.href, class: 'drill-link', title: 'Открыть реестр с фильтром' },
        () => '↗',
      )
    }
    return h(
      'span',
      { class: 'drill-lock', title: it.lockReason || 'Нет доступа к реестру' },
      '🔒',
    )
  },
})

const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const sections = ref([])

function formatInt(n) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return new Intl.NumberFormat('ru-RU').format(Number(n))
}

function fmt(n) {
  return formatInt(n)
}

function pctText(p) {
  if (p == null || Number.isNaN(Number(p))) return '—'
  return `${Number(p).toFixed(1).replace('.', ',')} %`
}

function barWidth(p) {
  const v = Math.max(0, Math.min(100, Number(p) || 0))
  return `${v}%`
}

function donutSegments(d) {
  const total = d.total || 0
  let offset = 0
  return (d.items || [])
    .filter((it) => (it.value || 0) > 0)
    .map((it) => {
      const frac = total > 0 ? it.value / total : 0
      const len = frac * CIRC
      const seg = { key: it.key, color: it.color || '#b4b9c7', len: Math.max(len - 1.5, 0), offset }
      offset += len
      return seg
    })
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await api.getHomeMetrics()
    sections.value = Array.isArray(data.sections) ? data.sections : []
  } catch (e) {
    error.value = e?.message || 'ошибка запроса'
    sections.value = []
  } finally {
    loading.value = false
    loaded.value = true
  }
}

onMounted(load)
</script>

<style scoped>
.home-page {
  max-width: 1320px;
}
.home-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  margin-bottom: 1rem;
}
.home-title {
  margin: 0;
  font-size: 1.35rem;
  color: var(--ar-text);
}
.home-sub {
  margin: 0.2rem 0 0;
  font-size: 0.82rem;
  color: var(--ar-muted);
}
.home-state {
  padding: 1rem 0;
  color: var(--ar-muted);
}
.home-state--err {
  color: #8b4513;
}
.home-section {
  margin-bottom: 1.5rem;
}
.section-title {
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--ar-muted);
  margin: 0 0 0.6rem;
  padding-bottom: 0.3rem;
  border-bottom: 1px solid var(--ar-border);
}
.dash-grid {
  display: grid;
  gap: 0.9rem;
  align-items: start;
}
.dash-grid--grid-2 {
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
}
.dash-grid--grid-3 {
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
}
.dash-card {
  background: var(--ar-surface);
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius);
  box-shadow: var(--ar-shadow-card);
  padding: 0.9rem 1rem;
  min-width: 0;
}
.dash-head {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  margin-bottom: 0.6rem;
}
.dash-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.55rem;
  height: 1.55rem;
  border-radius: 999px;
  background: var(--ar-table-head-bg);
  border: 1px solid var(--ar-border);
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--ar-muted);
  flex: none;
}
.dash-title {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ar-text);
}
.dash-note {
  margin: 0.55rem 0 0;
  font-size: 0.74rem;
  line-height: 1.35;
  color: #6b635a;
}
.donut-wrap {
  position: relative;
  width: 150px;
  height: 150px;
  margin: 0.2rem auto 0.5rem;
}
.donut {
  width: 100%;
  height: 100%;
  display: block;
}
.donut-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  pointer-events: none;
  padding: 0 22px;
}
.donut-value {
  font-size: 1.3rem;
  font-weight: 700;
  line-height: 1.1;
  color: var(--ar-text);
}
.donut-caption {
  margin-top: 0.15rem;
  font-size: 0.66rem;
  line-height: 1.2;
  color: var(--ar-muted);
}
.legend,
.bar-list,
.thr-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.legend-row {
  display: grid;
  grid-template-columns: 10px 1fr auto auto;
  align-items: center;
  gap: 0.45rem;
  padding: 0.22rem 0;
  font-size: 0.79rem;
}
.legend-dot {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  display: inline-block;
}
.legend-label {
  color: var(--ar-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.legend-value {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ar-text);
}
.legend-value small,
.bar-value small {
  font-weight: 400;
  color: var(--ar-muted);
}
.bar-row {
  padding: 0.28rem 0;
}
.bar-head {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: baseline;
  gap: 0.45rem;
  font-size: 0.79rem;
}
.bar-label {
  color: var(--ar-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bar-value {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.bar-track {
  margin-top: 0.22rem;
  height: 7px;
  border-radius: 999px;
  background: var(--ar-table-head-bg);
  overflow: hidden;
}
.bar-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
}
.thr-row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0;
  border-bottom: 1px dashed var(--ar-border);
  font-size: 0.79rem;
}
.thr-row:last-child {
  border-bottom: none;
}
.thr-label {
  color: var(--ar-text);
  min-width: 0;
}
.thr-sub {
  display: block;
  color: var(--ar-muted);
  font-size: 0.7rem;
}
.thr-value {
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.thr-value b {
  font-weight: 700;
}
.thr-value small {
  display: block;
  font-size: 0.7rem;
  color: var(--ar-muted);
}
.thr-row--bad .thr-value b {
  color: #b42318;
}
.thr-row--warn .thr-value b {
  color: #b45309;
}
.thr-row--ok .thr-value b {
  color: #15803d;
}
.stack-bar {
  display: flex;
  height: 16px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--ar-table-head-bg);
  margin-bottom: 0.5rem;
}
.stack-seg {
  display: block;
  height: 100%;
}
.tiles-figure {
  font-size: 1.9rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.02em;
  color: var(--ar-text);
  margin-bottom: 0.5rem;
}
.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.22rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--ar-border);
  background: var(--ar-table-head-bg);
  font-size: 0.76rem;
  color: var(--ar-text);
}
.pill--warn {
  border-color: #f0d9a8;
  background: #fdf6e3;
}
.pill--bad {
  border-color: #e8c4b8;
  background: #fbeee9;
}
.pill--ok {
  border-color: #cfe6d6;
  background: #f1f8f3;
}
.drill-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 6px;
  text-decoration: none;
  font-weight: 700;
  font-size: 0.82rem;
  color: var(--ar-accent);
  background: transparent;
  line-height: 1;
}
.drill-link:hover {
  background: var(--ar-table-head-bg);
}
.drill-lock {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.35rem;
  height: 1.35rem;
  font-size: 0.72rem;
  opacity: 0.55;
  cursor: not-allowed;
}
</style>

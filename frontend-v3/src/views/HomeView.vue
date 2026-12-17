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
        <div class="dash-row">
          <article v-for="d in section.dashboards" :key="d.code" class="dash-card" :class="`span-${d.span || 12}`">
            <header class="dash-head">
              <span class="dash-num">{{ d.number }}</span>
              <h3 class="dash-title" :title="d.title">{{ d.title }}</h3>
              <span v-if="d.note" class="dash-info" :title="d.note">i</span>
            </header>

            <div class="dash-body">
              <template v-if="d.kind === 'donut'">
                <div class="donut-wrap">
                  <svg viewBox="0 0 120 120" class="donut" role="img" :aria-label="d.title">
                    <circle cx="60" cy="60" :r="R" fill="none" stroke="var(--ar-table-head-bg)" stroke-width="15" />
                    <g transform="rotate(-90 60 60)">
                      <circle
                        v-for="seg in donutSegments(d)"
                        :key="seg.key"
                        cx="60"
                        cy="60"
                        :r="R"
                        fill="none"
                        :stroke="seg.color"
                        stroke-width="15"
                        :stroke-dasharray="`${seg.len} ${CIRC - seg.len}`"
                        :stroke-dashoffset="-seg.offset"
                      />
                    </g>
                    <text x="60" y="56" class="donut-value">{{ d.center?.value }}{{ d.center?.suffix || '' }}</text>
                    <text x="60" y="70" class="donut-caption">{{ d.center?.caption }}</text>
                  </svg>
                  <div class="legend">
                    <div v-for="it in d.items" :key="it.key" class="legend-row">
                      <span class="legend-dot" :style="{ background: it.color || '#b4b9c7' }"></span>
                      <span class="legend-label" :title="it.label">{{ it.label }}</span>
                      <span class="legend-value"><b>{{ fmt(it.value) }}</b> · {{ pctInt(it.percent) }}%</span>
                      <Drill :item="it" />
                    </div>
                  </div>
                </div>
              </template>

              <template v-else-if="d.kind === 'bars'">
                <div v-for="it in d.items" :key="it.key" class="bar-row">
                  <span class="bar-label" :title="it.label">{{ it.label }}</span>
                  <span class="track">
                    <span class="fill" :style="{ width: barWidth(it.percent), background: it.color || 'var(--ar-accent)' }"></span>
                  </span>
                  <span class="arr"><b>{{ fmt(it.value) }}</b> · {{ pctInt(it.percent) }}%</span>
                  <Drill :item="it" />
                </div>
              </template>

              <template v-else-if="d.kind === 'thresholds'">
                <div class="thr-list" :class="{ 'thr-list--cols-2': d.items.length > 6 }">
                  <div v-for="it in d.items" :key="it.key" class="thr-row" :class="`thr-row--${it.severity || 'ok'}`">
                    <span class="thr-label" :title="it.label">
                      {{ it.label }}
                      <small v-if="it.sub" class="thr-sub">· {{ it.sub }}</small>
                    </span>
                    <span class="track">
                      <span class="fill" :style="{ width: barWidth(it.percent) }"></span>
                    </span>
                    <span class="thr-value">
                      <b>{{ pctText(it.percent) }}</b> {{ fmt(it.value) }} / {{ fmt(it.total ?? d.total) }}
                    </span>
                    <Drill :item="it" />
                  </div>
                </div>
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
                <div class="legend">
                  <div v-for="it in d.items" :key="it.key" class="legend-row">
                    <span class="legend-dot" :style="{ background: it.color || '#b4b9c7' }"></span>
                    <span class="legend-label" :title="it.label">{{ it.label }}</span>
                    <span class="legend-value"><b>{{ fmt(it.value) }}</b> · {{ pctInt(it.percent) }}%</span>
                    <Drill :item="it" />
                  </div>
                </div>
              </template>

              <template v-else-if="d.kind === 'tiles'">
                <div class="tiles-figure">{{ fmt(d.value) }}</div>
                <div class="pill-row">
                  <span v-for="it in d.items" :key="it.key" class="pill" :class="`pill--${it.tone || 'ok'}`">
                    {{ it.label }} · {{ fmt(it.value) }}
                    <Drill :item="it" />
                  </span>
                </div>
              </template>
            </div>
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
      return h(RouterLink, { to: it.href, class: 'drill-link', title: 'Открыть реестр с фильтром' }, () => '↗')
    }
    return h('span', { class: 'drill-lock', title: it.lockReason || 'Нет доступа к реестру' }, '🔒')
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

function pctInt(p) {
  return Math.round(Number(p) || 0)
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
  max-width: 1420px;
}
.home-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  margin-bottom: 0.75rem;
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
  margin-bottom: 0.9rem;
}
.section-title {
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-weight: 600;
  color: var(--ar-muted);
  margin: 1.4rem 0 0.6rem;
}
.dash-row {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 0.85rem;
  align-items: stretch;
}
.span-3 { grid-column: span 3; }
.span-4 { grid-column: span 4; }
.span-6 { grid-column: span 6; }
.span-12 { grid-column: span 12; }
@media (max-width: 1180px) {
  .span-3 { grid-column: span 6; }
  .span-4 { grid-column: span 6; }
}
@media (max-width: 760px) {
  .span-3, .span-4, .span-6 { grid-column: span 12; }
}
.dash-card {
  background: var(--ar-surface);
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius);
  box-shadow: var(--ar-shadow-card);
  padding: 0.7rem 0.85rem;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.dash-head {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-bottom: 0.5rem;
  min-height: 22px;
}
.dash-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--ar-table-head-bg);
  border: 1px solid var(--ar-border);
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--ar-muted);
  flex: none;
}
.dash-title {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ar-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dash-info {
  margin-left: auto;
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1px solid var(--ar-border);
  color: var(--ar-muted);
  font-size: 0.68rem;
  font-style: normal;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: help;
  user-select: none;
}
.dash-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  min-width: 0;
}
.donut-wrap {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex: 1;
  min-height: 0;
}
.donut {
  width: 96px;
  height: 96px;
  flex: none;
}
.span-6 .donut {
  width: 120px;
  height: 120px;
}
.span-12 .donut {
  width: 120px;
  height: 120px;
}
.donut-value {
  font-size: 21px;
  font-weight: 700;
  fill: var(--ar-text);
  text-anchor: middle;
}
.donut-caption {
  font-size: 8.5px;
  fill: var(--ar-muted);
  text-anchor: middle;
}
.legend {
  display: grid;
  gap: 0.18rem;
  min-width: 0;
  flex: 1;
}
.legend-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto 0.9rem;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.74rem;
}
.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}
.legend-label {
  color: #4b5060;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.legend-value {
  color: var(--ar-muted);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.legend-value b {
  color: var(--ar-text);
}
.bar-row {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.5fr) 5.5rem 0.9rem;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.74rem;
  padding: 0.18rem 0;
}
.bar-label {
  color: #4b5060;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.track {
  display: block;
  height: 8px;
  background: var(--ar-table-head-bg);
  border-radius: 999px;
  overflow: hidden;
  border: 1px solid var(--ar-border);
}
.fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--ar-accent);
}
.arr {
  white-space: nowrap;
  color: var(--ar-muted);
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.arr b {
  color: var(--ar-text);
}
.thr-list {
  display: grid;
  gap: 1px;
}
.thr-list--cols-2 {
  grid-template-columns: 1fr 1fr;
  column-gap: 1.6rem;
}
@media (max-width: 900px) {
  .thr-list--cols-2 {
    grid-template-columns: 1fr;
  }
}
.thr-row {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) 7.5rem 0.9rem;
  align-items: center;
  gap: 0.5rem;
  padding: 0.22rem 0;
  font-size: 0.74rem;
}
.thr-label {
  min-width: 0;
  color: #4b5060;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.thr-sub {
  color: var(--ar-muted);
  font-size: 0.68rem;
}
.thr-value {
  text-align: right;
  white-space: nowrap;
  color: var(--ar-muted);
  font-variant-numeric: tabular-nums;
}
.thr-value b {
  display: inline-block;
  min-width: 44px;
  color: var(--ar-text);
}
.thr-row--bad .fill { background: #b91c1c; }
.thr-row--warn .fill { background: #d97706; }
.thr-row--ok .fill { background: #15803d; }
.thr-row--bad .thr-value b { color: #b91c1c; }
.thr-row--warn .thr-value b { color: #b45309; }
.thr-row--ok .thr-value b { color: #15803d; }
.stack-bar {
  display: flex;
  height: 14px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid var(--ar-border);
  margin-bottom: 0.5rem;
}
.stack-seg {
  display: block;
  height: 100%;
}
.tiles-figure {
  font-size: 1.75rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.01em;
  color: var(--ar-text);
  margin-bottom: 0.35rem;
}
.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: auto;
  padding-top: 0.4rem;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  border: 1px solid var(--ar-border);
  background: var(--ar-table-head-bg);
  font-size: 0.72rem;
  color: var(--ar-text);
  white-space: nowrap;
}
.pill--warn { border-color: #f3d9ae; background: #fdf3e3; }
.pill--bad { border-color: #f5c2c2; background: #fdecec; }
.pill--ok { border-color: #bfe3cb; background: #eaf6ee; }
.pill--grey { border-color: #dcdfe6; background: #eef0f4; }
.drill-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 0.9rem;
  height: 0.9rem;
  border-radius: 4px;
  text-decoration: none;
  font-weight: 700;
  font-size: 0.62rem;
  color: #0a7d72;
  background: #eef6f5;
  border: 1px solid #bfe3df;
  line-height: 1;
  flex: none;
}
.drill-link:hover {
  background: #dff0ee;
}
.drill-lock {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 0.9rem;
  height: 0.9rem;
  font-size: 0.62rem;
  opacity: 0.6;
  cursor: not-allowed;
  flex: none;
}
</style>

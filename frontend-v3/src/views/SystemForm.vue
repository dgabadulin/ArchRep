<template>
  <div class="page">
    <div class="page-head">
      <h1>{{ formTitle }}</h1>
      <router-link v-if="returnToConclusion" :to="returnConclusionPath" class="btn btn-secondary">← Возврат</router-link>
      <router-link v-else :to="listRouteLocation" class="btn btn-secondary">← К списку</router-link>
    </div>

    <div class="tabs">
      <button :class="['tab', { active: activeTab === 'data' }]" @click="activeTab = 'data'">
        Данные системы<span v-if="headerDirty" class="tab-dot" title="Есть несохранённые изменения">•</span>
      </button>
      <button :class="['tab', { active: activeTab === 'tech' }]" @click="activeTab = 'tech'; loadTechStack()">
        Технологический стек<span
          v-if="techDraftDirty"
          class="tab-dot"
          :title="`Изменений без сохранения: ${techDraftCount}`"
        >•</span>
      </button>
      <button :class="['tab', { active: activeTab === 'infra' }]" @click="activeTab = 'infra'; loadInfrastructure()">
        Инфраструктура
      </button>
      <button :class="['tab', { active: activeTab === 'integrations' }]" @click="activeTab = 'integrations'; loadIntegrationFlows()">
        Интеграции
      </button>
      <button :class="['tab', { active: activeTab === 'continuity' }]" @click="activeTab = 'continuity'">
        Непрерывность
      </button>
      <button :class="['tab', { active: activeTab === 'other' }]" @click="activeTab = 'other'">
        Прочее
      </button>
    </div>

    <div v-if="loading && activeTab === 'data'" class="loading">Загрузка...</div>
    <form v-else-if="activeTab === 'data'" class="card form" @submit.prevent="submit()">
      <p v-if="isEdit && !canWrite" class="readonly-banner">Режим просмотра: нет права <code>system:write</code>.</p>
      <!-- Черновик ИИ-архитектора (issue #78): применяется только к новой системе, НЕ сохраняется -->
      <p v-if="prefillNotice" class="readonly-banner prefill-banner">{{ prefillNotice }}</p>
      <fieldset class="form-fieldset" :disabled="!canWrite">
      <div class="form-grid">
        <div class="field">
          <label>Код <span class="req">*</span></label>
          <input ref="codeInput" v-model="form.code" required :maxlength="sysCodeMaxLen" placeholder="Напр. SUD3" />
        </div>
        <div class="field">
          <label>Краткое наименование <span class="req">*</span></label>
          <input ref="nameInput" v-model="form.name" required placeholder="Напр. СУД.Keycloak" />
        </div>
        <div class="field">
          <label>Полное наименование</label>
          <input v-model="form.fullname" placeholder="Модуль Keycloak системы СУД" />
        </div>
        <div class="field">
          <label>Родительская система</label>
          <select v-model="form.parent_ar_systems_id">
            <option :value="null">—</option>
            <option v-for="p in parentSystems" :key="p.id" :value="p.id">{{ p.display_name || p.name }}</option>
          </select>
        </div>
        <div class="field">
          <label>Статус</label>
          <select v-model="form.ar_system_statuses_id">
            <option :value="null">—</option>
            <option v-for="s in statuses" :key="s.id" :value="s.id">{{ s.display_name || s.name }}</option>
          </select>
        </div>
        <div class="field">
          <label>Внешняя система</label>
          <select v-model="form.external_system">
            <option :value="false">Нет</option>
            <option :value="true">Да</option>
          </select>
        </div>

        <fieldset class="form-group">
          <legend>Организации</legend>
          <div class="form-grid">
            <div class="field">
              <label>Организация-владелец</label>
              <select v-model="form.owner_ar_organization_units_id">
                <option :value="null">—</option>
                <option v-for="ou in organizationOwners" :key="ou.id" :value="ou.id">{{ ou.display_name || ou.name }}</option>
              </select>
            </div>
            <PartnerSelectField
              v-model="form.vendor_ar_partners_id"
              label="Вендор"
              :options="vendors"
              @partner-created="mergePartner"
            />
            <PartnerSelectField
              v-model="form.supplier_ar_partners_id"
              label="Поставщик"
              :options="vendors"
              @partner-created="mergePartner"
            />
            <PartnerSelectField
              v-model="form.supporter_ar_partners_id"
              label="Партнёр по поддержке"
              :options="vendors"
              @partner-created="mergePartner"
            />
          </div>
        </fieldset>
        <fieldset class="form-group">
          <legend>Ответственность</legend>
          <div class="form-grid">
            <div class="field">
              <label>Ответственный от ИТ</label>
              <select v-model="form.it_lead_employee_id">
                <option :value="null">—</option>
                <option v-for="emp in employees" :key="emp.id" :value="emp.id">{{ emp.display_name || emp.full_name }}</option>
              </select>
            </div>
            <div class="field">
              <label>Владелец системы (бизнес)</label>
              <select v-model="form.business_lead_employee_id">
                <option :value="null">—</option>
                <option v-for="emp in employees" :key="'b-' + emp.id" :value="emp.id">{{ emp.display_name || emp.full_name }}</option>
              </select>
            </div>
            <div class="field">
              <label>Функциональная вертикаль</label>
              <select v-model="form.ar_system_owners_id">
                <option :value="null">—</option>
                <option v-for="o in owners" :key="o.id" :value="o.id">{{ o.display_name || o.name }}</option>
              </select>
            </div>
          </div>
        </fieldset>

        <div class="field">
          <label>Тип хостинга</label>
          <select v-model="form.ar_system_hosting_types_id">
            <option :value="null">—</option>
            <option v-for="h in hostingTypes" :key="h.id" :value="h.id">{{ h.display_name || h.name }}</option>
          </select>
        </div>
        <fieldset class="form-subgroup">
          <legend>Тип интерфейса</legend>
          <div class="iface-chips">
            <label
              v-for="t in interfaceTypes"
              :key="t.id"
              class="iface-chip"
              :class="{ checked: form.interface_type_ids.includes(t.id) }"
            >
              <input
                type="checkbox"
                :value="t.id"
                :checked="form.interface_type_ids.includes(t.id)"
                @change="toggleInterfaceType(t.id)"
              />
              {{ t.display_name || t.name }}
            </label>
          </div>
          <span class="iface-hint">Можно выбрать несколько</span>
        </fieldset>

        <div class="field field-wide">
          <label>Описание</label>
          <textarea v-model="form.description" rows="3"></textarea>
        </div>
      </div>
      </fieldset>
    </form>

    <!-- Вкладка "Технологический стек" — срез карточки ИС (system:read / system:write) -->
    <div v-else-if="activeTab === 'tech'" class="card tech-stack">
      <p v-if="!canWrite" class="readonly-banner">Режим просмотра: нет права <code>system:write</code>.</p>
      <EntityLinksTableGraph
        :loading="techStackLoading"
        :relations="techStackGraphRelations"
        :center-node-id="systemTechGraphCenterNodeId"
      >
        <template #hint>
          Технологический стек из метамодели. На графе отображаются только связи из таблицы слева; тип связи задаётся
          на сервере (корневая ИС / модуль).
          <template v-if="techDraftDirty">
            Изменений без сохранения: {{ techDraftCount }} — они применятся по кнопке «Сохранить» внизу страницы.
          </template>
        </template>
        <template #toolbar>
          <div v-if="canWrite" class="tech-add">
            <select v-model="selectedTechnologyId" class="tech-select">
              <option value="">— Выберите технологию —</option>
              <option v-for="t in availableTechnologies" :key="t.id" :value="t.id">{{ t.display_name || t.name }}</option>
            </select>
            <button type="button" class="btn btn-primary btn-sm" :disabled="!selectedTechnologyId" @click="addTechnologyLink">
              Добавить связь
            </button>
          </div>
        </template>
        <template #table>
          <table class="table">
            <thead>
              <tr>
                <th>Технология</th>
                <th v-if="canWrite"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="link in systemTechnologies" :key="link.id">
                <td>{{ link.technology_name }}</td>
                <td v-if="canWrite">
                  <button type="button" class="btn-link danger" @click="removeTechnologyLink(link)">Удалить</button>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="!techStackLoading && systemTechnologies.length === 0" class="empty">
            Нет связанных технологий.
            <template v-if="canWrite"> Выберите технологию из каталога и добавьте связь.</template>
          </p>
        </template>
      </EntityLinksTableGraph>
    </div>

    <!-- Вкладка "Инфраструктура" — срез карточки ИС (system:read, issue #125); серверы read-only из системы учёта инфраструктуры -->
    <div v-else-if="activeTab === 'infra'" class="card tech-stack">
      <div v-if="infraError" class="error">{{ infraError }}</div>
      <EntityLinksTableGraph
        :loading="infraLoading"
        :relations="infraGraphRelations"
        :center-node-id="infraGraphCenterNodeId"
        :node-names="infraGraphNodeNames"
      >
        <template #hint>
          Серверы, связанные с системой в метамодели. Данные в разделе обновляются автоматически, если настроена
          интеграция с системой учёта инфраструктуры (Netbox): связи «ИС → сервер» создаёт синхронизация по тегам
          <code>IS:&lt;код ИС&gt;</code>. Карточки серверов ведутся в Netbox — здесь только просмотр.
        </template>
        <template #table>
          <table class="table">
            <thead>
              <tr>
                <th>Сервер</th>
                <th>Тип</th>
                <th>IP</th>
                <th>Статус</th>
                <th>Площадка</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in systemInfrastructure" :key="row.relation_id">
                <td>
                  <a v-if="row.netbox_url" :href="row.netbox_url" target="_blank" rel="noopener" class="link">{{ row.name }}</a>
                  <span v-else>{{ row.name }}</span>
                </td>
                <td>{{ row.type_name ?? '—' }}</td>
                <td>{{ row.primary_ip ?? '—' }}</td>
                <td>{{ row.status ?? '—' }}</td>
                <td>{{ row.site ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="!infraLoading && systemInfrastructure.length === 0" class="empty">
            Нет связанных серверов.
            <template v-if="!isEdit">Список появится после сохранения системы.</template>
          </p>
        </template>
      </EntityLinksTableGraph>
    </div>

    <!-- Вкладка "Интеграции" — срез карточки ИС (system:read); переход в карточку потока — integration_flow:* -->
    <div v-else-if="activeTab === 'integrations'" class="card integrations-tab">
      <p v-if="!canWrite" class="readonly-banner">Режим просмотра: нет права <code>system:write</code>.</p>
      <p class="tab-hint">Интеграционные потоки, где эта система — источник или получатель.</p>
      <p v-if="!isEdit" class="empty">
        Список появится после сохранения системы: интеграционный поток — отдельная сущность со своей карточкой.
      </p>
      <div v-if="isEdit && integrationFlowsError" class="error integration-flows-err">{{ integrationFlowsError }}</div>
      <div v-else-if="isEdit && integrationsLoading" class="loading">Загрузка...</div>
      <table v-else-if="isEdit" class="table">
        <thead>
          <tr>
            <th>Система источник</th>
            <th>Система получатель</th>
            <th>Тип события</th>
            <th>Передаваемые данные</th>
            <th>Способ передачи</th>
            <th>Статус</th>
            <th v-if="canReadIntegration"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in integrationFlows" :key="row.id">
            <td>
              <router-link v-if="row.source_ar_systems_id" :to="`/systems/${row.source_ar_systems_id}/edit`" class="link">{{ row.source_name ?? '—' }}</router-link>
              <span v-else>—</span>
            </td>
            <td>
              <router-link v-if="row.target_ar_systems_id" :to="`/systems/${row.target_ar_systems_id}/edit`" class="link">{{ row.target_name ?? '—' }}</router-link>
              <span v-else>—</span>
            </td>
            <td>{{ row.event_type_name ?? '—' }}</td>
            <td>{{ row.transferred_data ?? '—' }}</td>
            <td>{{ row.transfer_method ?? '—' }}</td>
            <td>{{ row.status_name ?? '—' }}</td>
            <td v-if="canReadIntegration">
              <router-link
                :to="`/integrations/${row.id}/edit`"
                class="link"
              >
                {{ canWriteIntegration ? 'Изменить' : 'Открыть' }}
              </router-link>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="isEdit && !integrationsLoading && integrationFlows.length === 0" class="empty">Нет интеграционных потоков с участием этой системы.</p>
    </div>

    <!-- Вкладка "Непрерывность" — атрибуты ИС (issue #156). Сохраняется тем же «Сохранить»,
         что и вкладка «Данные системы»: поля входят в один submit и одну транзакцию. -->
    <form v-else-if="activeTab === 'continuity'" class="card form" @submit.prevent="submit()">
      <p v-if="isEdit && !canWrite" class="readonly-banner">Режим просмотра: нет права <code>system:write</code>.</p>
      <p class="tab-hint">
        Целевые показатели непрерывности и последствия простоя. Все поля необязательны: пустое значение означает
        «не заполнено».
      </p>
      <fieldset class="form-fieldset" :disabled="!canWrite">
      <div class="form-grid">
        <div class="field">
          <label>Критичность для бизнеса</label>
          <select v-model="form.ar_system_criticalities_id">
            <option :value="null">—</option>
            <option v-for="c in criticalities" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </div>
        <div class="field">
          <label>Допустимое время восстановления, ч (RTO)</label>
          <input v-model="form.rto_hours" inputmode="decimal" placeholder="Напр. 4 или 0,5" />
        </div>
        <div class="field">
          <label>Допустимая потеря данных, ч (RPO)</label>
          <input v-model="form.rpo_hours" inputmode="decimal" placeholder="Напр. 1 или 0,5" />
        </div>
        <div class="field">
          <label>Доступность по SLA, %</label>
          <input v-model="form.sla_availability_pct" inputmode="decimal" placeholder="Напр. 99,9" />
        </div>

        <fieldset class="form-group">
          <legend>Резервное копирование</legend>
          <div class="form-grid">
            <div class="field">
              <label>Настроено</label>
              <select v-model="form.backup_configured">
                <option :value="null">—</option>
                <option :value="true">Да</option>
                <option :value="false">Нет</option>
              </select>
            </div>
            <div class="field">
              <label>Дата последнего теста восстановления</label>
              <input v-model="form.last_restore_test_date" type="date" />
            </div>
          </div>
        </fieldset>

        <div class="field field-wide">
          <label>Последствия простоя</label>
          <textarea
            v-model="form.downtime_consequences"
            rows="4"
            placeholder="Что произойдёт с бизнесом, если ИС остановится"
          ></textarea>
        </div>
      </div>
      </fieldset>
    </form>

    <!-- Вкладка "Прочее" (issue #157): прочие атрибуты ИС. Сохраняется общим «Сохранить». -->
    <form v-else-if="activeTab === 'other'" class="card form" @submit.prevent="submit()">
      <p v-if="isEdit && !canWrite" class="readonly-banner">Режим просмотра: нет права <code>system:write</code>.</p>
      <p class="tab-hint">Прочие атрибуты карточки ИС. Все поля необязательны.</p>
      <fieldset class="form-fieldset" :disabled="!canWrite">
      <div class="form-grid">
        <div class="field">
          <label>Инвентарный номер НМА</label>
          <input v-model="form.nma_inventory_number" maxlength="64" placeholder="Напр. НМА-000123" />
        </div>
      </div>
      </fieldset>
    </form>

    <SaveBar
      :saving="saving"
      :saved="savedOk"
      :dirty="isDirty"
      :can-save="canWrite"
      :error="submitError"
      show-save-and-close
      @save="submit()"
      @save-and-close="submit({ close: true })"
    >
      <template #cancel>
        <router-link v-if="returnToConclusion" :to="returnConclusionPath" class="btn btn-secondary">
          {{ canWrite ? 'Отмена' : 'Назад' }}
        </router-link>
        <router-link v-else :to="listRouteLocation" class="btn btn-secondary">
          {{ canWrite ? 'Отмена' : 'К списку' }}
        </router-link>
      </template>
    </SaveBar>

  </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUnsavedGuard } from '../composables/useUnsavedGuard'
import { useFormListReturn } from '../composables/useFormListReturn'
import { usePermissions } from '../composables/usePermissions'
import { api } from '../api/client'
import { togafApi } from '../api'
import { getConfig } from '@/config/params'
import EntityLinksTableGraph from '../components/EntityLinksTableGraph.vue'
import PartnerSelectField from '../components/PartnerSelectField.vue'
import SaveBar from '../components/SaveBar.vue'
import { useCollectionDraft } from '../composables/useCollectionDraft'
import { useFormDirty } from '../composables/useFormDirty'
import { useSaveStatus } from '../composables/useSaveStatus'
import { nodeId } from '../utils/entityTypeConfig'
import { useAiPrefill } from '../composables/useAiPrefill'

const sysCodeMaxLen = computed(() => (getConfig().SYS_CODE_MAXLEN ?? 32) | 0)

const route = useRoute()
const router = useRouter()
const { listRouteLocation, routeWithListSearch } = useFormListReturn('/systems')
const { canWrite } = usePermissions('system')
const { canRead: canReadIntegration, canWrite: canWriteIntegration } = usePermissions('integration_flow')
const id = computed(() => route.params.id)
const isEdit = computed(() => !!id.value)
const formTitle = computed(() => {
  if (!isEdit.value) return 'Новая система'
  return canWrite.value ? 'Редактирование системы' : 'Просмотр системы'
})

const returnToConclusion = computed(() => route.query.returnTo === 'decision-applied-edit' || route.query.returnTo === 'decision-applied-new')
const returnConclusionPath = computed(() => {
  const q = {}
  if (route.query.payload) q.payload = route.query.payload
  if (route.query.appliedId) q.appliedId = route.query.appliedId
  const path = route.query.appliedId ? `/decisions/applied/${route.query.appliedId}/edit` : '/decisions/applied/new'
  return { path, query: q }
})

const loading = ref(false)
const codeInput = ref(null)
const nameInput = ref(null)
const parentSystems = ref([])
const statuses = ref([])
const vendors = ref([])

function mergePartner(partner) {
  if (!partner?.id) return
  if (!vendors.value.some((v) => v.id === partner.id)) {
    vendors.value = [...vendors.value, partner].sort((a, b) =>
      String(a.display_name || a.name).localeCompare(String(b.display_name || b.name), 'ru'),
    )
  }
}

const owners = ref([])
const hostingTypes = ref([])
/** Справочник «Типы интерфейса ИС» (issue #129): мультивыбор, хранится в `form.interface_type_ids`. */
const interfaceTypes = ref([])
/** Справочник «Критичность ИС» (issue #156): одно значение в `form.ar_system_criticalities_id`. */
const criticalities = ref([])
const employees = ref([])
/** Организационные единицы категории «Организация» — источник поля «Организация-владелец» (issue #126). */
const organizationUnits = ref([])
const organizationOwners = computed(() =>
  organizationUnits.value.filter((ou) => {
    const code = String(ou.category_code || '').trim().toLowerCase()
    if (code) return code === 'org'
    return String(ou.category_name || '').trim().toLowerCase() === 'организация'
  }),
)

const activeTab = ref('data')

/**
 * Технологический стек — локальный черновик (issue #94): вкладку можно заполнять до
 * сохранения системы, накопленные связи применяются вместе с формой.
 */
const techDraft = useCollectionDraft()
const systemTechnologies = techDraft.items
const techDraftDirty = techDraft.isDirty
const techDraftCount = techDraft.dirtyCount
const allTechnologies = ref([])
const techStackLoading = ref(false)
/** Справочник типов связей: нужен для подписи строк стека, которые ещё не сохранены (issue #94). */
const techRelationTypes = ref([])
const selectedTechnologyId = ref('')
const integrationFlows = ref([])

const integrationsLoading = ref(false)
const integrationFlowsError = ref('')

const availableTechnologies = computed(() => {
  const linkedIds = new Set(systemTechnologies.value.map(l => l.technologies_id))
  return allTechnologies.value.filter(t => !linkedIds.has(t.id))
})

/**
 * Тип конца «система» в связях стека: сервер выбирает его по наличию родителя
 * (`system` — корневая ИС, `subsystem` — модуль, issues #44/#45). Для строк черновика
 * берём тип из сохранённых строк, а если их нет — из формы.
 */
const systemTechFromType = computed(() => {
  const known = systemTechnologies.value.find((l) => l.from_entity_type)
  if (known) return known.from_entity_type
  return form.parent_ar_systems_id != null ? 'subsystem' : 'system'
})

/** Тип связи «система → технология» из справочника — только когда он однозначен. */
const systemTechRelationType = computed(() => {
  const candidates = techRelationTypes.value.filter(
    (rt) => rt.from_entity_type_code === systemTechFromType.value && rt.to_entity_type_code === 'technology'
  )
  return candidates.length === 1 ? candidates[0] : null
})

/**
 * Связи для графа (только строки таблицы стека; формат метамодели).
 * У строк черновика (issue #94) нет `systems_id` / `from_entity_type` / `relation_type_name`:
 * конец «система» и подпись связи берём из формы и справочника, иначе граф рисовал
 * фантомный узел `system:NaN` отдельно от центральной ИС и код типа вместо «Использует».
 */
const techStackGraphRelations = computed(() => {
  const systemId = Number(id.value)
  if (!Number.isFinite(systemId) || !systemTechnologies.value.length) return []
  const fromType = systemTechFromType.value
  const refType = systemTechRelationType.value
  return systemTechnologies.value.map((l) => ({
    id: l.id,
    from_entity_type: l.from_entity_type || fromType,
    from_entity_id: Number(l.systems_id ?? systemId),
    to_entity_type: 'technology',
    to_entity_id: Number(l.technologies_id),
    relation_type: l.relation_type || refType?.code || 'system_technology',
    relation_type_name: l.relation_type_name || refType?.name || '',
  }))
})

const systemTechGraphCenterNodeId = computed(() => {
  const systemId = Number(id.value)
  if (!Number.isFinite(systemId)) return null
  return nodeId(systemTechFromType.value, systemId)
})

const form = reactive({
  code: '', name: '', fullname: '', parent_ar_systems_id: null, parent_name: '',
  ar_system_statuses_id: null, vendor_ar_partners_id: null, supplier_ar_partners_id: null,
  supporter_ar_partners_id: null, description: '',
  it_lead_employee_id: null, business_lead_employee_id: null,
  ar_system_owners_id: null, ar_system_hosting_types_id: null, comment: '',
  owner_ar_organization_units_id: null,
  interface_type_ids: [],
  external_system: false,
  // Непрерывность ИС (issue #156): числа и даты держим строками, чтобы ввод «99,9» не ломался.
  ar_system_criticalities_id: null,
  rto_hours: '',
  rpo_hours: '',
  sla_availability_pct: '',
  backup_configured: null,
  last_restore_test_date: '',
  downtime_consequences: '',
  // «Прочее» (issue #157): инвентарный номер НМА — строка до 64 символов.
  nma_inventory_number: '',
})

/** Десятичное значение из API → строка формы с запятой («99,9»); пусто → ''. */
function decimalToInput(value) {
  if (value == null || value === '') return ''
  const num = Number(value)
  if (!Number.isFinite(num)) return String(value)
  return String(num).replace('.', ',')
}

/** Дата из API (ГГГГ-ММ-ДД или ISO) → значение input[type=date]. */
function dateToInput(value) {
  if (!value) return ''
  const s = String(value)
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''
}

/**
 * Число из поля формы: принимает запятую и точку, округляет до двух знаков.
 * @param {string|number|null} raw
 * @param {{ label: string, min?: number, max?: number }} opts
 * @returns {{ value?: number|null, error?: string }}
 */
function parseDecimalInput(raw, opts) {
  const s = String(raw == null ? '' : raw).trim()
  if (!s) return { value: null }
  const num = Number(s.replace(/\s/g, '').replace(',', '.'))
  if (!Number.isFinite(num)) return { error: `${opts.label}: ожидается число (например, 99,9)` }
  if (opts.min != null && num < opts.min) return { error: `${opts.label}: значение не меньше ${opts.min}` }
  if (opts.max != null && num > opts.max) return { error: `${opts.label}: значение не больше ${opts.max}` }
  return { value: Math.round(num * 100) / 100 }
}

/** Правки шапки формы: снимок берётся после загрузки записи и после сохранения (issue #94). */
const { isDirty: headerDirty, markSaved: markHeaderSaved } = useFormDirty(() => form)

/** Есть несохранённые изменения: шапка формы или черновик вкладки «Технологический стек». */
const isDirty = computed(() => headerDirty.value || techDraftDirty.value)

/** Состояние панели сохранения: «сохранение → сохранено → ошибка» + текст ошибки. */
const {
  saving,
  savedOk,
  submitError,
  startSaving,
  markSaved: markSavedOk,
  markError,
} = useSaveStatus({ dirty: isDirty })

function emptyForm() {
  form.code = ''; form.name = ''; form.fullname = ''; form.parent_ar_systems_id = null; form.parent_name = ''
  form.ar_system_statuses_id = null; form.vendor_ar_partners_id = null; form.supplier_ar_partners_id = null
  form.supporter_ar_partners_id = null; form.description = ''
  form.it_lead_employee_id = null; form.business_lead_employee_id = null
  form.ar_system_owners_id = null; form.ar_system_hosting_types_id = null; form.comment = ''
  form.owner_ar_organization_units_id = null
  form.interface_type_ids = []
  form.external_system = false
  form.ar_system_criticalities_id = null
  form.rto_hours = ''
  form.rpo_hours = ''
  form.sla_availability_pct = ''
  form.backup_configured = null
  form.last_restore_test_date = ''
  form.downtime_consequences = ''
  form.nma_inventory_number = ''
}

function mapToForm(row) {
  if (!row) return
  form.code = row.code ?? ''; form.name = row.name ?? ''; form.fullname = row.fullname ?? ''
  form.parent_ar_systems_id = row.parent_ar_systems_id ?? null; form.parent_name = row.parent_name ?? ''
  form.ar_system_statuses_id = row.ar_system_statuses_id ?? null
  form.vendor_ar_partners_id = row.vendor_ar_partners_id ?? null
  form.supplier_ar_partners_id = row.supplier_ar_partners_id ?? null
  form.supporter_ar_partners_id = row.supporter_ar_partners_id ?? null
  form.description = row.description ?? ''
  form.it_lead_employee_id = row.it_lead_employee_id ?? null
  form.business_lead_employee_id = row.business_lead_employee_id ?? null
  form.ar_system_owners_id = row.ar_system_owners_id ?? null
  form.ar_system_hosting_types_id = row.ar_system_hosting_types_id ?? null
  form.comment = row.comment ?? ''
  form.owner_ar_organization_units_id = row.owner_ar_organization_units_id ?? null
  // id сортируем: снимок useFormDirty (JSON) не должен зависеть от порядка кликов.
  // Приводим к числу: агрегат `jsonb_agg` отдаёт числа, а FK/id справочника — строки (bigint в node-pg).
  form.interface_type_ids = Array.isArray(row.interface_type_ids)
    ? row.interface_type_ids
        .map(Number)
        .filter((value) => Number.isFinite(value) && value > 0)
        .sort((a, b) => a - b)
    : []
  form.external_system = !!row.external_system
  // Непрерывность ИС (issue #156): числа — строками с запятой, дата — только ГГГГ-ММ-ДД.
  form.ar_system_criticalities_id = row.ar_system_criticalities_id != null
    ? Number(row.ar_system_criticalities_id)
    : null
  form.rto_hours = decimalToInput(row.rto_hours)
  form.rpo_hours = decimalToInput(row.rpo_hours)
  form.sla_availability_pct = decimalToInput(row.sla_availability_pct)
  form.backup_configured = row.backup_configured == null ? null : !!row.backup_configured
  form.last_restore_test_date = dateToInput(row.last_restore_test_date)
  form.downtime_consequences = row.downtime_consequences ?? ''
  form.nma_inventory_number = row.nma_inventory_number ?? ''
}

/** Мультивыбор «Тип интерфейса» (issue #129): храним id отсортированными — стабильный dirty-снимок. */
function toggleInterfaceType(typeId) {
  const id = Number(typeId)
  const current = Array.isArray(form.interface_type_ids) ? form.interface_type_ids : []
  form.interface_type_ids = current.includes(id)
    ? current.filter((value) => value !== id)
    : [...current, id].sort((a, b) => a - b)
}

/**
 * Черновик ИИ-архитектора (issue #78, docs/ai-architect.md §7): новый контракт не вводится —
 * используется тот же `?payload=<base64>`, что и в переходе «архитектурное заключение → новая система»
 * (см. DecisionAppliedForm.vue). Поля только подставляются: сохранение остаётся за пользователем.
 * Работает и на форме изменения (`prefill_form` с `mode: 'edit'`): на `/systems/:id/edit` payload
 * приходит только от ИИ, а сценарий возврата к заключению всегда ведёт на `/systems/new`.
 * Белый список полей совпадает с `prefillFields.system` в `backend/ai/tools.js`.
 */
const { prefillNotice, applyAiPrefill } = useAiPrefill({
  entity: 'Информационная система',
  target: () => form,
  fields: {
    name: 'string',
    fullname: 'string',
    description: 'string',
    comment: 'string',
    external_system: 'boolean',
  },
  // Поля `technologies` в форме нет: связи добавляются на вкладке «Технологический стек».
  manualHints: {
    technologies: (value) =>
      `Технологии (${value}) добавьте на вкладке «Технологический стек» — они сохранятся вместе с формой.`,
  },
  // Код системы в черновике не приходит: на форме создания его нужно заполнить самому.
  unsavedHint: () =>
    isEdit.value
      ? 'Данные не сохранены: проверьте поля и сохраните форму.'
      : 'Данные не сохранены: проверьте поля (код системы обязателен) и сохраните форму.',
})

/** В сценарии возврата к заключению payload описывает черновик ADR — его не применяем. */
function applyAiPrefillForRoute() {
  if (returnToConclusion.value) return
  applyAiPrefill()
}

async function loadRefs() {
  const [parents, st, v, o, h, it, em, ou, cr] = await Promise.all([
    api.getParentSystems(), api.getSystemStatuses(), api.getVendors(), api.getOwners(), api.getHostingTypes(),
    api.getSystemInterfaceTypes(),
    api.getEmployees(),
    // Справочник орг. единиц: поле «Организация-владелец» показывает только категорию «Организация» (#126).
    togafApi.organizationUnits().catch(() => []),
    // Критичность ИС (issue #156): значение вкладки «Непрерывность».
    api.getSystemCriticalities().catch(() => []),
  ])
  parentSystems.value = parents; statuses.value = st; vendors.value = v; owners.value = o; hostingTypes.value = h
  // bigint в node-pg приходит строкой, а `interface_type_ids` из jsonb — числом.
  // Для строгого сравнения в чекбоксах (`includes`) id справочника приводим к числу.
  interfaceTypes.value = Array.isArray(it)
    ? it
        .map((row) => ({ ...row, id: Number(row.id) }))
        .filter((row) => Number.isFinite(row.id) && row.id > 0)
    : []
  // Для `<select>` важна идентичность значения и `:value` опции — id тоже приводим к числу.
  criticalities.value = Array.isArray(cr)
    ? cr
        .map((row) => ({ ...row, id: Number(row.id) }))
        .filter((row) => Number.isFinite(row.id) && row.id > 0)
    : []
  employees.value = em
  organizationUnits.value = Array.isArray(ou) ? ou : []
}

/**
 * Загрузка карточки: справочники + запись. Вызывается при открытии и при смене `id`
 * (в т.ч. после создания записи: форма сама становится карточкой редактирования).
 */
async function load() {
  submitError.value = ''
  await loadRefs()
  if (isEdit.value) {
    loading.value = true
    try {
      const row = await api.getSystem(id.value)
      mapToForm(row)
      markHeaderSaved()
      // Черновик ИИ поверх загруженной записи (prefill_form, mode: 'edit'); сохранение — вручную.
      applyAiPrefillForRoute()
    } catch (e) {
      markError(e.body?.error || e.message || 'Ошибка загрузки')
    } finally { loading.value = false }
  } else {
    emptyForm()
    markHeaderSaved()
    applyAiPrefillForRoute()
  }
}

onMounted(load)
watch(id, load)

/**
 * Каталог технологий нужен и в режиме создания (вкладка доступна без сохранения);
 * связи подгружаются только когда у системы уже есть `id`.
 */
async function loadTechStack({ force = false } = {}) {
  techStackLoading.value = true
  try {
    const [techs, links, relationTypes] = await Promise.all([
      api.getTechnologies(),
      isEdit.value && id.value ? api.getSystemsTechnologies({ system_id: id.value }) : Promise.resolve([]),
      // Подписи связей для строк черновика: недоступность справочника не блокирует вкладку.
      togafApi.relationTypes().catch(() => []),
    ])
    allTechnologies.value = techs
    techRelationTypes.value = Array.isArray(relationTypes) ? relationTypes : []
    // Черновик не затираем: незаписанные связи должны пережить переключение вкладок.
    if (force || !techDraft.isDirty.value) techDraft.reset(links)
  } catch (e) {
    submitError.value = e.body?.error || e.message || 'Ошибка загрузки технологий'
  } finally {
    techStackLoading.value = false
  }
}

/**
 * Инфраструктура системы (issue #125): срез карточки ИС — серверы, связанные в метамодели.
 * Read-only: связи создаёт синхронизация с системой учёта инфраструктуры (Netbox),
 * карточки серверов ведутся там же, форма лишь показывает срез.
 */
const systemInfrastructure = ref([])
const infraLoading = ref(false)
const infraError = ref('')

/** Связи для графа: строки среза уже содержат relation_* (в отличие от черновика стека технологий). */
const infraGraphRelations = computed(() =>
  systemInfrastructure.value.map((row) => ({
    id: row.relation_id,
    from_entity_type: row.from_entity_type,
    from_entity_id: Number(row.from_entity_id),
    to_entity_type: 'infrastructure_object',
    to_entity_id: Number(row.id),
    relation_type: row.relation_type,
    relation_type_name: row.relation_type_name || '',
  })),
)

/** Подписи узлов графа: срез уже содержит имена серверов, поэтому право `infrastructure:read` не нужно. */
const infraGraphNodeNames = computed(() => {
  const names = {}
  for (const row of systemInfrastructure.value) {
    names[nodeId('infrastructure_object', row.id)] = row.name
  }
  return names
})

/** Центр «звезды» на графе: конец «система» берём из связи, а для пустого среза — из формы. */
const infraGraphCenterNodeId = computed(() => {
  const systemId = Number(id.value)
  if (!Number.isFinite(systemId)) return null
  const fromType =
    systemInfrastructure.value[0]?.from_entity_type || (form.parent_ar_systems_id != null ? 'subsystem' : 'system')
  return nodeId(fromType, systemId)
})

async function loadInfrastructure() {
  infraError.value = ''
  if (!isEdit.value || !id.value) {
    systemInfrastructure.value = []
    return
  }
  infraLoading.value = true
  try {
    systemInfrastructure.value = await api.getSystemsInfrastructure({ system_id: id.value })
  } catch (e) {
    infraError.value = e.body?.error || e.message || 'Ошибка загрузки инфраструктуры'
    systemInfrastructure.value = []
  } finally {
    infraLoading.value = false
  }
}

async function loadIntegrationFlows() {
  if (!isEdit.value || !id.value) return
  integrationsLoading.value = true
  integrationFlowsError.value = ''
  try {
    integrationFlows.value = await api.getIntegrationFlows({ system_id: id.value })
  } catch (e) {
    const msg = e.body?.error || e.message || 'Ошибка загрузки интеграций'
    integrationFlowsError.value = msg
    integrationFlows.value = []
  } finally {
    integrationsLoading.value = false
  }
}

/** Добавление связи — только в локальный черновик: в API уйдёт вместе с формой. */
function addTechnologyLink() {
  if (!canWrite.value || !selectedTechnologyId.value) return
  const tech = allTechnologies.value.find((t) => String(t.id) === String(selectedTechnologyId.value))
  if (!tech) return
  techDraft.add({ technologies_id: tech.id, technology_name: tech.display_name || tech.name })
  selectedTechnologyId.value = ''
}

/** Удаление связи: существующая помечается на удаление, добавленная локально — просто убирается. */
function removeTechnologyLink(link) {
  if (!canWrite.value || !link) return
  if (!link._local && !confirm('Удалить связь с технологией? Изменение применится после сохранения формы.')) return
  techDraft.remove(link)
}

/**
 * Применить черновик вкладки после сохранения шапки: сначала удаления, затем добавления.
 * Возвращает неприменённые операции — форма показывает их как частичный успех и даёт повторить.
 */
async function applyTechDraft(systemId) {
  const { added, removedIds } = techDraft.diff()
  const failures = []
  const failedAdds = []
  for (const linkId of removedIds) {
    try {
      await api.deleteSystemTechnology(linkId)
    } catch (e) {
      failures.push(`не удалена связь #${linkId} (${e.body?.error || e.message || 'ошибка'})`)
    }
  }
  for (const row of added) {
    try {
      await api.createSystemTechnology({ systems_id: systemId, technologies_id: row.technologies_id })
    } catch (e) {
      failedAdds.push(row)
      failures.push(
        `не добавлена технология «${row.technology_name || '#' + row.technologies_id}» (${e.body?.error || e.message || 'ошибка'})`,
      )
    }
  }
  return { failures, failedAdds }
}

/** Для FK в API: пустой выбор → null (иначе node-pg падает на undefined после JSON.stringify) */
function fkOrNull(v) {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Проверка обязательных полей шапки. Если чего-то не хватает — показываем вкладку
 * «Данные системы» и ставим фокус на пустое поле (вкладки при этом не блокируются).
 */
async function validateHeader() {
  if (form.code.trim() && form.name.trim()) return true
  activeTab.value = 'data'
  submitError.value = 'Заполните обязательные поля: код и краткое наименование системы.'
  await nextTick()
  ;(form.code.trim() ? nameInput.value : codeInput.value)?.focus()
  return false
}

/**
 * Единая точка сохранения страницы (issue #94): шапка формы + черновик вкладки.
 * @param {{ close?: boolean, skipNavigate?: boolean }} opts
 *   close — «Сохранить и закрыть» (вернуться к списку/заключению);
 *   skipNavigate — сохранение перед уходом со страницы (guard), без перехода.
 * @returns {Promise<boolean>} true, если всё сохранилось без ошибок.
 */
async function submit(opts = {}) {
  if (!canWrite.value || saving.value) return false
  if (!(await validateHeader())) return false
  // Показатели непрерывности (issue #156): проверяются до запроса; ошибка ведёт на свою вкладку.
  const rto = parseDecimalInput(form.rto_hours, { label: 'RTO, ч', min: 0, max: 9999.99 })
  const rpo = parseDecimalInput(form.rpo_hours, { label: 'RPO, ч', min: 0, max: 9999.99 })
  const sla = parseDecimalInput(form.sla_availability_pct, { label: 'Доступность по SLA, %', min: 0, max: 100 })
  const continuityError = [rto, rpo, sla].find((res) => res.error)
  if (continuityError) {
    activeTab.value = 'continuity'
    submitError.value = continuityError.error
    return false
  }
  startSaving()
  try {
    const body = {
      code: form.code.trim(),
      name: form.name.trim(),
      fullname: form.fullname?.trim() || undefined,
      parent_ar_systems_id: fkOrNull(form.parent_ar_systems_id),
      ar_system_statuses_id: fkOrNull(form.ar_system_statuses_id),
      vendor_ar_partners_id: fkOrNull(form.vendor_ar_partners_id),
      supplier_ar_partners_id: fkOrNull(form.supplier_ar_partners_id),
      supporter_ar_partners_id: fkOrNull(form.supporter_ar_partners_id),
      description: form.description?.trim() || undefined,
      it_lead_employee_id: fkOrNull(form.it_lead_employee_id),
      business_lead_employee_id: fkOrNull(form.business_lead_employee_id),
      ar_system_owners_id: fkOrNull(form.ar_system_owners_id),
      ar_system_hosting_types_id: fkOrNull(form.ar_system_hosting_types_id),
      owner_ar_organization_units_id: fkOrNull(form.owner_ar_organization_units_id),
      interface_type_ids: [...form.interface_type_ids],
      comment: form.comment?.trim() || undefined,
      external_system: form.external_system,
      technologies: '', // поле убрано с формы, передаём пустую строку для API
      // Непрерывность ИС (issue #156): ключи отправляются всегда — null означает «очистить».
      ar_system_criticalities_id: fkOrNull(form.ar_system_criticalities_id),
      rto_hours: rto.value,
      rpo_hours: rpo.value,
      sla_availability_pct: sla.value,
      backup_configured: typeof form.backup_configured === 'boolean' ? form.backup_configured : null,
      last_restore_test_date: form.last_restore_test_date || null,
      downtime_consequences: form.downtime_consequences?.trim() || null,
      // «Прочее» (issue #157): пустое значение очищает поле (пустая строка → NULL на сервере).
      nma_inventory_number: form.nma_inventory_number?.trim() || undefined,
    }
    let systemId = isEdit.value ? id.value : null
    if (isEdit.value) {
      await api.updateSystem(id.value, body)
    } else {
      const res = await api.createSystem(body)
      systemId = res.id
    }

    // Вкладки: применяем накопленный черновик (в режиме создания — уже с реальным id).
    const { failures, failedAdds } = await applyTechDraft(systemId)
    markHeaderSaved()
    if (failures.length) {
      // Частичный успех: перечитываем применённое, неприменённое возвращаем в черновик.
      await loadTechStack({ force: true })
      for (const row of failedAdds) {
        techDraft.add({ technologies_id: row.technologies_id, technology_name: row.technology_name })
      }
      markError(`Сохранено частично: ${failures.join('; ')}. Повторите сохранение.`)
      return false
    }
    await loadTechStack({ force: true })
    markSavedOk()
    if (opts.skipNavigate) return true
    // Сценарий «система создаётся из архитектурного заключения»: черновик ADR возвращается назад.
    if (!isEdit.value && returnToConclusion.value && route.query.payload != null) {
      const q = { payload: route.query.payload }
      if (route.query.appliedId) q.appliedId = route.query.appliedId
      q.newSystemId = systemId
      const path = route.query.appliedId ? `/decisions/applied/${route.query.appliedId}/edit` : '/decisions/applied/new'
      await router.push({ path, query: q })
      return true
    }
    if (opts.close) {
      await router.push(returnToConclusion.value ? returnConclusionPath.value : listRouteLocation.value)
      return true
    }
    if (!isEdit.value) {
      // Остаёмся на форме: дальше это карточка редактирования с уже доступными вкладками.
      await router.replace(routeWithListSearch(`/systems/${systemId}/edit`))
    }
    return true
  } catch (e) {
    markError(e.body?.error || e.message || 'Ошибка сохранения')
    return false
  }
}

/**
 * Выход со страницы с несохранёнными правками: guard предлагает сохранить.
 * При ошибке сохранения `submit` возвращает `false` — переход отменяется, данные не теряются.
 */
useUnsavedGuard(
  computed(() => canWrite.value && isDirty.value),
  async () => {
    const ok = await submit({ skipNavigate: true })
    if (!ok) throw new Error('Не сохранено')
  },
)
</script>

<style scoped>
.form-fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.readonly-banner {
  margin: 0 0 1rem;
  padding: 0.65rem 0.85rem;
  background: var(--ar-accent-soft);
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius-sm);
  font-size: 0.9rem;
  color: var(--ar-muted);
}
/* Плашка черновика ИИ-архитектора: заметнее режима просмотра, но без «кричащих» цветов. */
.prefill-banner {
  background: var(--ar-surface);
  border-color: var(--ar-accent);
  color: var(--ar-text);
  line-height: 1.45;
}
.error {
  margin-top: 0.5rem;
}

.tech-stack {
  margin-top: 0;
}
.tech-stack :deep(.entity-links-toolbar) {
  border-bottom-color: var(--ar-border);
}
.tech-add {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.tech-select {
  min-width: 220px;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--ar-border);
  border-radius: var(--ar-radius-sm);
  font-size: 0.9rem;
  background: var(--ar-surface);
}

.empty {
  color: var(--ar-muted);
}
/* Отметка на вкладке: есть изменения, которые ещё не ушли в API (issue #94). */
.tab-dot {
  color: var(--ar-danger);
  font-weight: 700;
  margin-left: 0.25rem;
}
.tab.active .tab-dot {
  color: var(--ar-text-on-accent);
}
.tab-hint {
  font-size: 0.9rem;
  color: var(--ar-muted);
  margin-bottom: 1rem;
}
.integration-flows-err {
  margin-bottom: 1rem;
}
.integrations-tab {
  margin-top: 0;
}
</style>

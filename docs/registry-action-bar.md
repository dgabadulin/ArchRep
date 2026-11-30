# Панель действий реестра: компактные иконки (вариант 2)

**Статус:** реализовано для всех реестровых экранов и «Пользователей» (2026-11-30).
**Компонент:** `frontend-v3/src/components/RegistryPageActions.vue`.
**Макет (не в git):** `temp/mockup-registry-actionbars.html` — 4 варианта, выбран вариант 2.

---

## 1. Зачем

Раньше в каждом реестре была своя колонка `.head-actions`: primary, «Массовые изменения» и
`Экспорт + Вид` складывались в 2–3 строки, «Вид» и «Экспорт» имели фиксированные 140 px,
а тёмно-зелёный `btn-excel` конкурировал с primary.

Теперь шапка любого реестра — **одна строка**: primary с текстом, secondary — иконки 36×36
с `aria-label`/`title`, «Вид» — иконка-настройка с dropdown. Редкие и недоступные действия
не показываются (вместо disabled-кнопок без действия).

## 2. Поведение

| Элемент | Вид | Действие |
|---|---|---|
| Primary | `+` + текст («Добавить систему»), 36 px высота | переход на форму создания / `@primary` |
| «Массовые изменения» | иконка карандаша, активное состояние при включённом режиме | `@bulk` (вход/выход из режима) |
| «Экспорт в Excel» | иконка скачивания; спиннер при выгрузке | `@export`; скрыт, если экспорт не реализован или нет права |
| «Видимые колонки» | иконка колонок, активна, если часть колонок скрыта; в `title` — «скрыто: N» | dropdown с чекбоксами |
| Ширина ≤ 980 px | все действия становятся 36×36, подписи скрываются (доступное имя остаётся) | — |

Недоступное действие **скрывается**: например, у «Заинтересованных лиц» экспорт пока не реализован —
кнопки нет, а не disabled с пояснением.

## 3. Контракт компонента

```vue
<RegistryPageActions
  primary-label="Добавить систему"
  :primary-to="linkTo('/systems/new')"
  :show-primary="canWrite"
  :show-bulk="canWrite && canBulkWrite"
  :bulk-active="bulk.editing.value"
  :show-export="canExport"
  :export-disabled="displayRows.length === 0"
  :export-title="displayRows.length === 0 ? 'Нет данных для выгрузки' : ''"
  :export-loading="excelLoading"
  :columns="columns"
  :visible-cols="visibleCols"
  :col-picker-open="colPickerOpen"
  @bulk="toggleBulk"
  @export="exportExcel"
  @primary="openForm()"
  @toggle-cols="colPickerOpen = !colPickerOpen"
  @close-cols="colPickerOpen = false"
  @toggle-col="toggleCol"
/>
```

| Prop | Назначение |
|---|---|
| `primary-label`, `primary-to`, `show-primary` | primary: `router-link` при `primary-to`, иначе кнопка с `@primary` |
| `show-bulk`, `bulk-active`, `bulk-label` | иконка «Массовые изменения» и её активное состояние |
| `show-export`, `export-label`, `export-title`, `export-disabled`, `export-loading` | иконка экспорта; `exportTitle` — причина недоступности |
| `columns`, `visible-cols`, `col-picker-open` | «Видимая колонка» + dropdown |
| `primaryTo` = `null` | primary-кнопка без перехода (формы в модалке: «Принципы», «Пользователи») |

События: `export`, `bulk`, `primary`, `toggle-cols`, `close-cols`, `toggle-col`.

## 4. Цвет

Один акцент: заливка `--ar-accent` — только у primary. Secondary — белые с рамкой, иконки наследуют
цвет текста. Тёмно-зелёный `btn-excel` из шапок реестров убран (остаётся для экрана импорта/экспорта).
Удаление/опасные действия — только контуром (`--ar-danger`), не заливкой.

## 5. Доступность

- у иконочных кнопок всегда есть `aria-label` и `title`;
- `aria-expanded` у «Видимых колонок», `aria-pressed` у «Массовых изменений»;
- видимый `:focus-visible` (контур `--ar-accent`);
- высота 36 px, зазор 8 px; на тач-экранах — 44 px (правило для будущих правок);
- при скрытии подписи на ≤ 980 px доступное имя не теряется (`aria-label`).

## 6. Как подключить новый реестр

1. Импортировать `RegistryPageActions` вместо `RegistryColumnPicker` в шапке.
2. Удалить `.head-actions` / `.head-buttons-row` / `.btn-same` из `<style scoped>`.
3. Передать `columns`, `visibleCols`, `colPickerOpen` и обработчики `toggleCol` — как в соседних вьюхах.
4. Если экспорт не реализован — не передавать `show-export` (иконка не появится).
5. Проверить: `npm run build:v3`, `npm run check:sfc`, вручную — narrow-режим и клавиатуру.

## 7. Проверки

- `npm run build:v3` — сборка проходит;
- `npm run check:sfc` — 126 файлов, «висячих» `/**` нет;
- вручную: шапка в одну строку на 1440/1024/820; меню «Вид» и «⋯» закрываются по Esc и клику вне;
  иконки имеют tooltip; primary остаётся единственным акцентом.

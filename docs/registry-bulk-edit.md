# Массовая правка реестров: инлайн-режим в гриде (вариант A)

**Статус:** реализовано для всех доменных реестров (issue #145, 2026-12-01); пилот «Каталог ИС» — 2026-11-30.
**Экраны:** все list-view (`/systems`, `/technologies`, `/actors`, `/business-functions`, `/business-services`,
`/organization-units`, `/principles`, `/decisions/principle`, `/decisions/applied`, `/architecture-debt`,
`/domains`, `/certificates`, `/web-resources`, `/integrations`, `/system-functions`, `/metamodel-relations`).
**API:** `GET /api/registries/<entity>/fields`, `PATCH /api/registries/<entity>/bulk`
(для Каталога ИС сохранён совместимый `PATCH /api/ar-systems/bulk`).
**Права:** `<entity>:write` + `<entity>:bulkwrite`; метаданные — `<entity>:read`.
**Макет (не в git):** `temp/mockup-registry-bulk-edit.html`.

---

## 1. Задача и границы

Пользователь ставит поиск/колоночные фильтры, включает «Массовые изменения» и правит значения
**непосредственно в гриде**, не открывая карточку. Списочные поля открывают список значений.

Входит:

- инлайн-правка выбранных полей (видимые × редактируемые колонки);
- черновик по `id` записи: переживает пагинацию и сортировку, сохранение — одно на все страницы;
- частичное обновление: в БД уходят только изменённые колонки;
- «применить значение к выбранным» (чекбоксы строк) — удобная добавка к основному сценарию;
- ошибки — по строкам, с частичным успехом.

Не входит (этап 2+):

- массовое присвоение значения **по фильтру без выбора строк** (вариант B);
- M:N-поля (`interface_types`) и связи «технологии» — отдельные редакторы (в т.ч. тип интерфейса ИС);
- журнал операций/аудит и откат «одной кнопкой».

---

## 2. UX (как это выглядит)

1. Иконка «Видимые колонки» — пользователь оставляет только нужные колонки.
2. Поиск и фильтры по колонкам — как раньше (клиентские, по загруженному набору).
3. Иконка **«Массовые изменения»** (карандаш, с tooltip; видна при `<entity>:write` + `<entity>:bulkwrite`).
4. Панель режима:
   - «Поля для правки» — чекбоксы **видимых** редактируемых колонок (пересечение с каталогом);
   - счётчики: изменено записей/ячеек, «вне среза», выбрано;
   - «Применить к выбранным»: поле + значение (select для списочных, Да/Нет, дата, текст);
   - «Сохранить (N)», «Отменить правки», «Выйти из режима».
5. Ячейки:
   - списочные — `<select>` (короткие справочники) или комбобокс с фильтром (сотрудники, партнёры, ОУ, системы);
     список комбобокса позиционируется fixed и пересчитывается при scroll/resize, поэтому не отрывается от ячейки;
   - `external_system` — Да/Нет; текст — input, длинный текст — textarea;
   - в `title` ячейки видно, какая колонка БД уйдёт в PATCH (`ar_system_statuses_id`).
6. Строки с черновиком подсвечены; строки с ошибкой — красным + текст причины под строкой.
7. Смена поиска/фильтра при непустом черновике: правки **не теряются**, панель показывает «вне среза: K».
8. Уход со страницы с черновиком — стандартный guard (`useUnsavedGuard`): сохранить или уйти;
   F5/закрытие вкладки перехватывает `beforeunload`, пока черновик не сохранён.

Пользователь всегда видит **названия**; в API уходит `id` колонки БД.

---

## 3. RBAC

| Что | Право |
|---|---|
| Вход в режим и `PATCH /api/registries/<entity>/bulk` | `<entity>:write` **и** `<entity>:bulkwrite` |
| `GET /api/registries/<entity>/fields` (метаданные) | `<entity>:read` |
| Справочники для списков | существующие lookup-эндпоинты; для каждого поля подобран путь, доступный с правом чтения реестра (см. `registryBulkCatalog.js`) |

`<entity>:bulkwrite` — отдельное право на массовую операцию. Коды есть в `ALL_PERMISSIONS`
(иначе не появятся в справочнике прав, не сработает open mode и `check:routes` не пропустит правило),
но **в матрицу ролей по умолчанию не входят**: состав ролей ведётся в БД и редактируется через UI
(`Настройки → Администрирование → Роли`, право `roles:write`). Поэтому снятие права в UI не отменяется
следующим стартом API. `SYSTEM_ADMIN` получает все права автоматически — bootstrap пересобирает
эту роль из полного каталога. На новом стенде право выдаётся администратором после перезапуска API.

Правила маршрутов генерируются из `REGISTRIES` (точное правило на каждый entity) и стоят **до**
общих `crud('/api/...')`: `resolveRequiredPermissions` возвращает первое совпадение, иначе
`PATCH .../bulk` прошёл бы по общему правилу `<entity>:write`.

---

## 4. Каталог полей

`GET /api/registries/<entity>/fields` → метаданные (без данных справочников):

```json
{
  "entity": "system",
  "limits": { "maxRows": 500, "maxFields": 20 },
  "fields": [
    { "key": "status", "label": "Статус", "column": "ar_system_statuses_id", "type": "ref",
      "optionsPath": "/api/system-statuses", "optionLabel": "name" },
    { "key": "vendor", "label": "Вендор", "column": "vendor_ar_partners_id", "type": "ref",
      "optionsPath": "/api/partners", "optionLabel": "name", "search": true },
    { "key": "external_system", "label": "Внешняя система", "column": "external_system", "type": "bool" },
    { "key": "code", "label": "Код", "column": "code", "type": "text", "required": true, "maxLength": 32 }
  ]
}
```

`key` **совпадает с ключом колонки** во вьюхе — поэтому «Вид» и режим правки работают без
дополнительных настроек. `column` — куда писать в БД; `optionsPath` — существующий lookup.

Поля Каталога ИС, доступные правке:

| Колонка грида | Колонка БД | Редактор |
|---|---|---|
| `code`, `name` | `code`, `name` | текст (обязательные) |
| `fullname` | `fullname` | текст |
| `parent_name` | `parent_ar_systems_id` | комбобокс (без самоссылки и циклов) |
| `external_system` | `external_system` | Да/Нет |
| `status` | `ar_system_statuses_id` | select |
| `vendor`, `supplier`, `supporter` | `*_ar_partners_id` | комбобокс |
| `owner` | `ar_system_owners_id` | select |
| `owner_organization_name` | `owner_ar_organization_units_id` | комбобокс (категория «Организация») |
| `hosting` | `ar_system_hosting_types_id` | select |
| `it_lead_employee_name`, `business_lead_employee_name` | `*_employee_id` | комбобокс |
| `description`, `comment` | одноимённые | textarea |
| `interface_types` | M:N | **не редактируется** (этап 2) |
| `technologies` | текст + таблица связи | не редактируется |

Подключённые реестры (`entity` = код в URL и префикс прав):

| `entity` | Таблица | Где массовая правка |
|---|---|---|
| `system` | `ar_systems` | `/systems` (пилот) |
| `technology` | `ar_technologies` | `/technologies` |
| `actor` | `ar_actors` | `/actors` |
| `business_function` | `ar_business_functions` | `/business-functions` |
| `business_service` | `ar_business_services` | `/business-services` |
| `organization_unit` | `ar_organization_units` | `/organization-units` |
| `principle` | `ar_principles` | `/principles` |
| `adr_principle` | `ar_adrs_principle` | `/decisions/principle` |
| `adr_applied` | `ar_adrs_applied` | `/decisions/applied` |
| `gap` | `ar_gaps` | `/architecture-debt` |
| `domain` | `ar_domains` | `/domains` |
| `certificate` | `ar_certificates` | `/certificates` |
| `web_resource` | `ar_web_resources` | `/web-resources` |
| `integration_flow` | `ar_integration_flows` | `/integrations` |
| `system_function` | `ar_system_functions` | `/system-functions` |
| `metamodel_relation` | `ar_metamodel_relations` | `/metamodel-relations` — только `name` и `description`; тип связи и концы ребра меняются в карточке |

Не подключены: `infrastructure` (каталог только для чтения), справочники и пользователи/роли
(у них нет списочного реестра с массовой правкой). Коды (`code`) в каталог не входят, кроме
`system.code`: в остальных реестрах они генерируются или служат стабильным идентификатором.

---

## 5. Контракт PATCH

```http
PATCH /api/registries/system/bulk
Content-Type: application/json

{ "updates": [
  { "id": 1001, "patch": { "ar_system_statuses_id": 1, "vendor_ar_partners_id": 2 } },
  { "id": 1005, "patch": { "ar_system_hosting_types_id": 3 } }
] }
```

`entity` может быть любым из таблицы §4; тело и ответ одинаковы. Для Каталога ИС по-прежнему
работает `PATCH /api/ar-systems/bulk` (совместимость).

Ответ `200` даже при частичном успехе:

```json
{ "applied": 1,
  "updated": [ { "id": 1001, "patch": { "ar_system_statuses_id": 1, "vendor_ar_partners_id": 2 } } ],
  "failed": [ { "id": 1005, "error": "Код уже используется другой записью", "code": "23505" } ] }
```

Ошибки контракта (не массив, дубль `id`, неизвестная/M:N колонка, >500 строк, >20 полей) — `400`
и **ничего** не пишется. Ошибки значений (пустое обязательное, длина, несуществующий FK, цикл
родителя, дубль кода) — по строкам, остальные строки сохраняются.

---

## 6. Как устроено

| Слой | Файл |
|---|---|
| Каталог + валидация + apply | `backend/registryBulk.js`, `backend/registryBulkCatalog.js` |
| Маршруты | `backend/index.js` (`GET /api/registries/:entity/fields`, `PATCH /api/registries/:entity/bulk`; совместимые маршруты Каталога ИС) |
| Права и правила | `backend/auth/permissionsCatalog.js`, `backend/auth/routePermissions.js` |
| Редактор ячейки | `frontend-v3/src/components/EditableCell.vue` |
| Черновик и browser-guard (`beforeunload`) | `frontend-v3/src/composables/useRegistryBulkEdit.js` |
| Обвязка режима (счётчики, route-guard) | `frontend-v3/src/composables/useRegistryBulkMode.js` |
| Панель режима | `frontend-v3/src/components/RegistryBulkBar.vue` |
| Таблица | `frontend-v3/src/components/RegistryDataTable.vue` (пропсы `editing`, `fieldMeta`, `draft`, `rowErrors`, `selectedIds`) |
| Экраны | `frontend-v3/src/views/*List.vue`, `Principles.vue`, `Technologies.vue`, `SystemsList.vue` |
| Тесты | `backend/__tests__/registryBulk.test.js` |

Транзакция: один `BEGIN`, `SAVEPOINT` на строку (`ROLLBACK TO SAVEPOINT` — только ошибочная строка).
`UPDATE` собирается только из присланных колонок каталога (whitelist), поэтому частичная правка
не затирает остальные поля.

### Конкурентность

`ar_systems`, `ar_principles`, `ar_technologies` не имеют `updated_at`, поэтому оптимистической
блокировки там нет. В остальных реестрах `UPDATE` дополнительно ставит `updated_at = current_timestamp`.
Пишутся только изменённые колонки, после сохранения список перечитывается. Если два пользователя
правят одну ячейку — победит последний; поле «версия строки» — отдельная задача (dual-миграция).

---

## 7. Проверки

- `npm test` — `registryBulk.test.js` (каталог, payload, значения, частичный успех, FK).
- `npm run check:routes` — правила покрывают новые маршруты.
- `npm run check:sfc` — нет «висячих» `/**`.
- `npm run build:v3` — сборка фронта.
- Ручная проверка (Демо ИСАР): режим без `<entity>:bulkwrite` недоступен; правка 2–3 полей на
  разных страницах сохраняется одним запросом; пустое обязательное — ошибка строки; удалённый FK —
  ошибка строки; смена фильтра с черновиком не теряет правки; даты вводятся через `type="date"`;
  F5 с непустым черновиком показывает предупреждение браузера; длинный справочник не отрывается
  от ячейки при прокрутке.

---

## 8. Что дальше

1. Новый реестр: запись в `registryBulkCatalog.js` (таблица, права, поля) + проброс `useRegistryBulkMode`
   во вьюхе (или одна запись в `REGISTRIES`, если поля остаются в `registryBulk.js`).
2. M:N-редактор для «Тип интерфейса» (replace/add/remove) — отдельный контракт.
3. Вариант B («присвоить значение по фильтру») на том же `PATCH`, если понадобится.
4. `updated_at` + версия строки для конфликтов в `ar_systems`/`ar_principles`/`ar_technologies`
   (dual-миграция, §8 `.clinerules`).



GitHub: https://github.com/dgabadulin/ArchRep/issues/77

**Статус:** MVP реализован (2026-12-01); retention и откат значений — отдельные этапы.
**Решение:** гибрид — BFF задаёт контекст операции, Postgres-триггеры пишут `ar_change_log` для всех write-путей; прямые правки через DBeaver без контекста пишутся как `source='direct_sql'`.
**Охват:** все write-пути ядра: 16 доменных реестров, ADR и инкременты, справочники, параметры, пользователи/роли, импорт, задания, сервисные операции, проекции. Технические DDL-изменения — в git и `ar_schema_info`, не в журнале.
**Откат:** в перспективе; журнал с первого дня хранит `before`/`after` в объёме, достаточном для восстановления.

## Цель

Реализовать в ядре ИСАР **аудит изменений**: журнал «кто, когда и что изменил» по реестровым сущностям, архитектурным заключениям и служебным операциям — с просмотром истории на формах и отдельным экраном.

## Контекст (зачем)

1. Сейчас история есть только у запусков заданий (`ar_job_runs`) и частично у ADR (`ar_adrs_applied.updated_at`). По реестрам (ИС, функции, потоки, домены, сертификаты и т.д.) истории изменений нет.
2. Находка при разборе issue #74: перевод архитектурного заключения из «Утверждено…» обратно в «Черновик» **не откатывает** статусы в реестрах (`ar_systems`, `ar_system_functions`, `ar_integration_flows`), и прежнее значение взять негде: у `ar_systems` нет даже `updated_at`, истории статусов нет. Ответить на вопрос «кто и когда изменил статус системы» невозможно.
3. Для корпоративного контура нужен след изменений: разбор инцидентов, подтверждение «мы ничего не меняли», контроль массовых операций (импорт, пересборка проекций, сервисные операции, утверждение ADR).

## Предлагаемый scope (MVP)

1. **Таблица журнала** (dual-миграция: `DB/scripts/*.sql` + `DB/migrations/*.js`): `archrep.ar_change_log`
   - `id`, `changed_at timestamptz NOT NULL DEFAULT now()`,
   - `actor_user_id` (FK `ar_app_users`, NULL для системных операций), `actor_login`, `actor_display_name`, `db_user`,
   - `entity_type` (имя таблицы, напр. `ar_systems`), `entity_id`, `entity_key jsonb`, `entity_code`,
   - `action` (`insert` / `update` / `delete`), `source` (`ui` / `bulk` / `import` / `adr` / `job` / `service_operation` / `migration` / `manual` / `bootstrap` / `direct_sql`),
   - `before jsonb` / `after jsonb`: для update — только изменённые поля, для insert/delete — полный снимок; `changed_fields text[]`,
   - `request_id`, `transaction_id`, `context jsonb`, `restorable boolean`.
   - Индексы: `(changed_at DESC)`, `(entity_type, entity_id, changed_at DESC)`, `(actor_user_id, changed_at DESC)`, `(transaction_id)`, `(source, changed_at DESC)`.
2. **Способ записи — принято: гибрид.**
   - BFF/`withTransaction` выставляет `app.audit_source`, `app.audit_actor_id`, `app.audit_actor_login`, `app.audit_request_id`, `app.audit_context`.
   - Postgres-триггеры `AFTER INSERT/UPDATE/DELETE` пишут фактические `before`/`after` в `ar_change_log`; триггеры — единственный писатель журнала.
   - Для `pool.query` вне явной транзакции — обёртка `installAuditedPool`, которая открывает транзакцию, ставит контекст и выполняет write.
   - Прямые правки через DBeaver/psql без контекста фиксируются как `source='direct_sql'`, `actor_user_id=NULL`, `db_user=session_user`.
   - `TRUNCATE` аудируемых таблиц запрещён; для него отдельный statement-trigger не добавляем — это нарушение регламента.
3. **Просмотр:**
   - блок «История изменений» на карточках реестров и в архитектурных заключениях (кто/когда/поле/было → стало);
   - отдельный экран («Настройки → Аудит изменений» или «Администрирование») со списком и фильтрами: период, пользователь, сущность, действие, источник;
   - экспорт по текущему фильтру.
4. **RBAC:** новые права `audit:read` (по умолчанию только `SYSTEM_ADMIN`) и `audit:export` — `permissionsCatalog.js` (`ALL_PERMISSIONS` + `ROLE_PERMISSIONS`), правила в `routePermissions.js`, `npm run check:routes` зелёный; после добавления — перезапуск API (`bootstrapAuth` синхронизирует права).
5. **Специальный случай (закрывает находку #74):** фиксировать изменения статусов в реестрах по маппингам ADR (`ADR_SYSTEM_STATUS_MAP`, `ADR_SYSFUNC_STATUS_MAP`, `ADR_FLOW_STATUS_MAP`) с указанием заключения в `context`.

## Вне scope (MVP)

- Полное версионирование/event-sourcing сущностей и откат «к версии».
- Аудит чтения данных (только изменения).
- Аудит системных параметров и секретов (отдельная задача при необходимости).
- Хранение полного «до/после» для больших текстовых полей (вариант: хэш + усечённое значение).

## Правила для миграций и ручных правок

### Миграции

- Dual-миграция (`DB/scripts/*.sql` + `DB/migrations/*.js`); SQL-файл **не содержит** `BEGIN/COMMIT` — транзакцию обеспечивает runner.
- Прод: `psql -v ON_ERROR_STOP=1 --single-transaction -f ...`; demo: `node-pg-migrate` (транзакция миграции).
- Data-миграция в начале DML выставляет:
  `set_config('app.audit_source','migration',true)`,
  `app.audit_actor_id=''`, `app.audit_actor_login=''`,
  `app.audit_context = jsonb_build_object('migration', '<file>', 'issue', <N>)`.
- DDL в журнал не попадает: история схемы — git + `ar_schema_info` (в конце SQL-скрипта обязательный upsert по §8).
- Запрещено: `TRUNCATE` аудируемых таблиц, `DELETE/UPDATE` без `WHERE`, правка применённых скриптов.
- Обязательны идемпотентность (`ON CONFLICT`), проверка ожидаемого числа строк (`GET DIAGNOSTICS`/`RETURNING`) и откат при расхождении.
- Baseline/initial seed на пустой БД — единственное исключение без истории; в шапке скрипта указывается `baseline`.
- После DML — проверка `ar_change_log` по `source='migration'` и `context->>'migration'`.

### DBeaver / прямой SQL

- Только break-glass с тикетом/инцидентом; autocommit выключен, выполнение — скриптом с `BEGIN ... COMMIT`.
- Перед DML:
  `SELECT archrep.set_audit_context('manual', NULL, 'dbeaver:<login>', '{"ticket":"...","reason":"..."}'::jsonb);`
- Без контекста trigger пишет `source='direct_sql'`, `db_user=session_user`; это видно в журнале и подлежит разбору.
- Запрещено: `ALTER/DROP` (только миграции), `TRUNCATE` аудируемых таблиц, `UPDATE/DELETE ar_change_log`, массовые `UPDATE/DELETE` без `WHERE`.
- Массовая ручная правка — один `transaction_id`/`context.batch` и проверка количества строк.

### Bootstrap

- `bootstrapAuth` должен быть **дифференциальным**: писать только реально изменившиеся роли/права/пользователей, а не пересоздавать `ar_role_permissions` при каждом старте.
- Source для bootstrap — `bootstrap`, actor — `NULL`, context — версия/операция.


## Открытые вопросы

1. Retention и партиционирование — после MVP (по решению владельца).
2. Длинные/секретные значения: маскирование и лимит размера `before`/`after`; откат для них не гарантируется.
3. Каскадные удаления: триггеры фиксируют дочерние строки автоматически, но UI должен показывать их связь (`context.cascade_of`).
4. Экран: «Администрирование»; экспорт — да, `audit:export`.

## Критерии готовности

- [ ] Dual-миграция журнала (`DB/scripts/*.sql` + `DB/migrations/*.js`) и сиды прав.
- [ ] Права `audit:read`, `audit:export` в `permissionsCatalog.js` (+ матрица ролей), правила в `routePermissions.js`, `npm run check:routes` зелёный, после перезапуска API права синхронизированы.
- [ ] Изменения фиксируются для выбранных сущностей: insert/update/delete, поля «было → стало», кто/когда/источник.
- [ ] Изменение статуса системы/функции/потока при утверждении ADR попадает в журнал со ссылкой на заключение (`context.adr_code`) — закрывает находку #74.
- [ ] UI: блок «История изменений» на карточке + экран со списком, фильтрами и экспортом; доступ строго по правам.
- [ ] Ручная проверка: изменить карточку ИС, изменить статус, утвердить заключение, выполнить импорт — в журнале корректные записи с пользователем и источником.

## Реализация (issue #77)

- [x] Dual-миграция `20261201120000_change_log.sql` + `.js`: `ar_change_log`, `set_audit_context`, `audit_row`, триггеры на всех таблицах `archrep`.
- [x] Repair-миграция `20261201130000_audit_row_srf_fix.sql` + `.js`: убран set-returning function из `WHERE` (`jsonb_object_keys`).
- [x] BFF-контекст: `backend/audit/context.js`, `installAuditedPool`, `withTransaction`, импорт, job runner, bootstrap.
- [x] API: `GET /api/audit`, `/api/audit/meta`, `/api/audit/entity/:type/:id`, `/api/audit/:id`, экспорт.
- [x] RBAC: `audit:read`, `audit:export`; экран «Администрирование → Аудит изменений».
- [x] История изменений на карточке ИС.
- [x] `bootstrapAuth` — дифференциальный.
- [ ] Retention/партиционирование — после MVP.
- [ ] Откат значений — отдельный этап (журнал хранит `before`/`after`).

## Ссылки

- `docs/issue-74-adr-linear-save-model.md` — источник находки: нет отката статусов реестра и нет истории.
- `docs/job-runner-design.md` + `ar_job_runs` — образец «истории операций» в проекте.
- `docs/access-control-design.md`, `backend/auth/permissionsCatalog.js`, `backend/auth/routePermissions.js` — RBAC.
- `docs/adding-new-api-endpoint.md` — чек-лист добавления маршрута и права.


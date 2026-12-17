# Учёт задач: только GitHub Issues

## Правило

- **Новые задачи** заводим **только в GitHub** (`dgabadulin/ArchRep`).
- Файлы `docs/issue-*.md` — это **спецификации и история**; номер в имени файла **не обязан** совпадать с номером issue в GitHub.
- После создания issue в GitHub в соответствующем `.md` в шапке указываем строку **`GitHub: https://github.com/dgabadulin/ArchRep/issues/N`**.

## Соответствие «локальный документ ↔ GitHub» (на момент синхронизации)

| Локальный документ | Смысл | GitHub (актуальный номер) |
|--------------------|--------|---------------------------|
| `issue-33-metamodel-integration-flows-projection.md` | Проекция потоков в метамодель | [#35](https://github.com/dgabadulin/ArchRep/issues/35) *(в GitHub эта тема заведена как #35)* |
| `issue-34-home-dashboard-catalog-metrics.md` | KPI главной | [#34](https://github.com/dgabadulin/ArchRep/issues/34) |
| `issue-35-metamodel-mass-rebuild-ui.md` | Доработки пересборки (RBAC, UX) | [#36](https://github.com/dgabadulin/ArchRep/issues/36) |
| `issue-16-analyzer-summary.md` | Анализатор (в т.ч. п.16 system_child) | [#37](https://github.com/dgabadulin/ArchRep/issues/37) |
| `issue-23-architecture-debt-registry-schema.md` | Спека реестра долга, реализация отдельно | [#38](https://github.com/dgabadulin/ArchRep/issues/38) (umbrella) |
| `issue-51-applied-conclusion-diagrams.md` | Диаграммы Draw.io в архитектурном заключении | [#51](https://github.com/dgabadulin/ArchRep/issues/51) |
| `drawio-increment-diagram-parameters.md` | Сохранение/генерация диаграмм ADR №2 (параметры, БД) | [#53](https://github.com/dgabadulin/ArchRep/issues/53) |
| — | Параметры: JSON в textarea (pretty-print, валидация) | [#54](https://github.com/dgabadulin/ArchRep/issues/54) |
| `issue-52-system-functions-dual-listbox.md` | Функции систем в заключении (Dual Listbox) | [#52](https://github.com/dgabadulin/ArchRep/issues/52) |
| `issue-56-analyzer-module-integration-projections.md` | Проекции интеграций с модулями; граф без дубля из API потоков | [#56](https://github.com/dgabadulin/ArchRep/issues/56) |
| `data-import-service.md` | Сервисный импорт данных (пилот: веб-ресурсы) | [#64](https://github.com/dgabadulin/ArchRep/issues/64) |
| `access-control-design.md` | RBAC: локальная авторизация, роли, проверки API/UI | [#66](https://github.com/dgabadulin/ArchRep/issues/66) |
| `domain-registry-schema.md` | Реестр доменов + FK/проекция на веб-ресурсах | [#67](https://github.com/dgabadulin/ArchRep/issues/67) |
| `job-runner-design.md` | Планировщик заданий, проверка сроков доменов, CHK_* | [#68](https://github.com/dgabadulin/ArchRep/issues/68) |
| `table-column-filters-spec.md` | Фильтрация по колонкам в табличных формах (Excel-подобная) | [#72](https://github.com/dgabadulin/ArchRep/issues/72) |
| `github-issue-drafts/dev-changes-audit.md` | Аудит изменений: журнал кто/когда/что изменил (реестры, ADR, статусы) | [#77](https://github.com/dgabadulin/ArchRep/issues/77) |
| `ai-architect.md` | ИИ-архитектор: встроенный ИИ-агент (панель, агентный цикл, открытие форм) | [#78](https://github.com/dgabadulin/ArchRep/issues/78) |
| `form-save-mechanism.md` | Единый механизм сохранения экранных форм: «Сохранить» / «Сохранить и закрыть», dirty-guard | [#111](https://github.com/dgabadulin/ArchRep/issues/111) |
| `registry-bulk-edit.md` | Массовая правка реестров: инлайн-режим, каталог полей, `bulkwrite`, все list-view | [#145](https://github.com/dgabadulin/ArchRep/issues/145) |
| `technology-matrix-spec.md` | Матрица технологий системы: уровни × технологические области, ИБ-тег, копирование модулей | [#146](https://github.com/dgabadulin/ArchRep/issues/146) |
| `system-continuity.md` | Непрерывность ИС: критичность, RTO/RPO/SLA, резервное копирование, последствия простоя | [#156](https://github.com/dgabadulin/ArchRep/issues/156) |
| `system-nma-inventory-number.md` | Инвентарный номер НМА (вкладка «Прочее» карточки ИС) | [#157](https://github.com/dgabadulin/ArchRep/issues/157) |
| `home-dashboard-metrics.md` | Главная: мини-дашборды метрик каталога (18 показателей, дрилдаун с фильтром, право `dashboard_metrics:read`) | [#172](https://github.com/dgabadulin/ArchRep/issues/172) |

**Закрытые (справочно):** страница **Настройки → Сервисные операции** и перенос пересборки потоков — [#39](https://github.com/dgabadulin/ArchRep/issues/39) (закрыт).

## Команды (GitHub CLI)

Из корня репозитория, при необходимости:

```bash
gh issue create --title "…" --body-file docs/github-issue-drafts/….md
```

Список открытых:

```bash
gh issue list --repo dgabadulin/ArchRep
```

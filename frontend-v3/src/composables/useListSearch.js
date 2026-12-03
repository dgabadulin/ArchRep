import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  searchFromQuery,
  pageFromQuery,
  listQueryWithSearch,
  listRoute,
  LIST_FOCUS_QUERY_KEY,
} from '../utils/listSearchQuery'

/**
 * Поиск списка, синхронизированный с `?search=` в URL.
 * @returns {{ search: import('vue').Ref<string>, linkTo: (path: string, extraQuery?: object) => object }}
 */
export function useListSearch() {
  const route = useRoute()
  const router = useRouter()
  const search = ref(searchFromQuery(route.query))
  let syncingFromRoute = false

  watch(
    () => route.query.search,
    () => {
      const next = searchFromQuery(route.query)
      if (next === search.value) return
      syncingFromRoute = true
      search.value = next
      syncingFromRoute = false
    },
  )

  watch(search, (v) => {
    if (syncingFromRoute) return
    const current = searchFromQuery(route.query)
    if ((v ?? '') === current) return
    // Поиск отменяет возврат к записи: подсказка `?focus=` одноразовая (issue #135) — иначе
    // после фильтрации список снова уводит к ранее запомненной записи.
    const query = listQueryWithSearch(v, route.query)
    delete query[LIST_FOCUS_QUERY_KEY]
    router.replace({ query })
  })

  function linkTo(path, extraQuery = {}) {
    // Страница реестра (issue #135): ссылки на карточку должны нести текущую страницу,
    // чтобы возврат из карточки приводил туда же, откуда был переход.
    const page = pageFromQuery(route.query)
    const withPage = page > 1 && extraQuery.page == null ? { page, ...extraQuery } : { ...extraQuery }
    return listRoute(path, search.value, withPage)
  }

  return { search, linkTo }
}

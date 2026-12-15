import { RealtimeClient } from '@supabase/realtime-js'

// Publishable key only. Authorization is enforced by RLS and the separate Telegram verifier.
const url = 'https://rccjmwpxzzndazzqsctt.supabase.co'
const apikey = 'sb_publishable_CY8iyMPsUz4VOgoCqMUg6Q_SiKOwv-6'
const endpoint = url + '/rest/v1/places'
const functionUrl = url + '/functions/v1/tishe-submit'

async function fetchJSON(address, options, timeout, withRange = false) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(address, {
      ...options,
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    })
    const value = await response.json().catch(() => null)
    if (!response.ok || !value) {
      const message =
        address === functionUrl && typeof value?.error === 'string' && response.status !== 404
          ? value.error
          : address === functionUrl
            ? 'Публикация не подтверждена. Проверьте подключение и повторите отправку.'
            : 'Общая карта временно недоступна.'
      throw Error(message)
    }
    if (withRange) return { rows: value, total: response.headers.get('content-range')?.split('/')[1] }
    return value
  } finally {
    clearTimeout(timer)
  }
}
export async function publishedCatalog() {
  const rows = new Map()
  let cursor = 0
  // Keyset pagination, including projects whose PostgREST limit is lower than the requested page.
  while (true) {
    const query = new URLSearchParams({
      select: 'id,position,card',
      status: 'eq.published',
      position: 'gt.' + cursor,
      order: 'position.asc',
      limit: '500',
    })
    const { rows: page, total } = await fetchJSON(
      endpoint + '?' + query,
      { headers: { apikey, Prefer: 'count=exact' } },
      6500,
      true,
    )
    if (!Array.isArray(page)) throw Error('Некорректный ответ каталога.')
    for (const { id, position, card } of page) {
      if (
        !Number.isSafeInteger(position) ||
        position <= cursor ||
        !card ||
        card.id !== id ||
        !/^[a-z0-9_-]{1,52}$/.test(id) ||
        typeof card.name !== 'string' ||
        typeof card.kind !== 'string' ||
        typeof card.addr !== 'string' ||
        typeof card.city !== 'string' ||
        !Number.isInteger(card.noise) ||
        (card.point != null &&
          (!Array.isArray(card.point) || card.point.length !== 2 || !card.point.every(Number.isFinite)))
      )
        throw Error('Некорректная запись каталога.')
      cursor = position
      rows.set(id, card)
    }
    if (!page.length || rows.size >= Number(total)) break
  }
  return { places: [...rows.values()] }
}
export async function writeToSupabase(initData, payload, forget = false) {
  if (!initData) throw Error('Для публикации откройте приложение через Telegram.')
  const body = forget ? { action: 'forget', initData, confirm: true } : { action: 'report', initData, payload }
  const result = await fetchJSON(
    functionUrl,
    { method: 'POST', headers: { apikey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    20000,
  )
  if (forget && result.ok !== true) throw Error('Удаление не подтверждено.')
  return result
}

export function followPlaces(reload, tg) {
  let timer,
    active = false
  function schedule() {
    clearTimeout(timer)
    if (!document.hidden) timer = setTimeout(() => reload(), 320)
  }
  // Subscribe to the public projection only. Refetch through RLS even on DELETE,
  // and close the gap between the initial GET and each successful (re)join.
  try {
    const socket = new RealtimeClient(url.replace('https:', 'wss:') + '/realtime/v1', { params: { apikey } })
    socket
      .channel('tishe-places')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'places' }, schedule)
      .subscribe((status) => {
        active = status === 'SUBSCRIBED'
        if (active) schedule()
      })
  } catch {
    active = false
  }
  tg?.onEvent('activated', schedule)
  window.addEventListener('online', schedule)
  window.addEventListener('pageshow', schedule)
  document.addEventListener('visibilitychange', schedule)
  setInterval(() => {
    if (!active) schedule()
  }, 60000)
}

export async function myAdditions(initData) {
  const result = await fetchJSON(
    functionUrl,
    {
      method: 'POST',
      headers: { apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mine', initData }),
    },
    9000,
  )
  if (!Array.isArray(result.ids)) throw Error('Нет подтверждения от сервера.')
  return result.ids
}

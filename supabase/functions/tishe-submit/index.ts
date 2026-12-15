// Dashboard deployment: disable gateway JWT verification for this function only.
// The trusted identity is derived exclusively from Telegram-signed initData.
const origin = 'https://apraushevaaaaaa.github.io'
const cors = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'apikey, content-type, authorization, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  Vary: 'Origin',
}
const respond = (status: number, result: unknown) => Response.json(result, { status, headers: cors })
const failure = (status: number, message: string) => respond(status, { error: message })
const encoder = new TextEncoder()
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('')
async function key(bytes: BufferSource) {
  return await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ])
}
async function sign(secret: string, text: string) {
  return await crypto.subtle.sign('HMAC', await key(encoder.encode(secret)), encoder.encode(text))
}

export async function identity(
  raw: unknown,
  token: string,
  pepper: string,
  now = Math.floor(Date.now() / 1000),
) {
  if (!token || !pepper || typeof raw !== 'string' || raw.length > 10000) {
    return null
  }
  const fields = new URLSearchParams(raw)
  const hash = fields.get('hash') || ''
  if (!/^[a-f0-9]{64}$/.test(hash) || new Set(fields.keys()).size !== Array.from(fields).length) return null
  fields.delete('hash')
  fields.sort()
  const message = Array.from(fields, ([k, v]) => k + '=' + v).join('\n')
  const signature = Uint8Array.from(hash.match(/../g)!, (x) => parseInt(x, 16))
  const verified = await crypto.subtle.verify(
    'HMAC',
    await key(await sign('WebAppData', token)),
    signature,
    encoder.encode(message),
  )
  const issued = Number(fields.get('auth_date'))
  if (!verified || !Number.isSafeInteger(issued) || issued > now + 120 || now - issued > 86400) return null
  try {
    const user = JSON.parse(fields.get('user') || 'null')
    if (!Number.isSafeInteger(user?.id) || user.id <= 0 || user.is_bot) {
      return null
    }
    return hex(await sign(pepper, 'tishe:telegram:' + user.id))
  } catch {
    return null
  }
}

const options = {
  kinds: [
    'Кафе',
    'Кофейня',
    'Ресторан',
    'Пекарня',
    'Котокафе',
    'Пиццерия',
    'Кондитерская',
    'Парк',
    'Сквер',
    'Музей',
    'Галерея',
    'Культурный центр',
    'Библиотека',
    'Книжный магазин',
    'Театр',
    'Кинотеатр',
    'Торговый центр',
    'Магазин',
    'Другое',
  ],
  noise: ['Тихо', 'Умеренно', 'Громко', 'Зависит от зоны', 'Не знаю'],
  light: ['Мягкое', 'Естественное', 'Умеренное искусственное', 'Яркое', 'Приглушённое', 'Мерцающее', 'Не знаю'],
  crowd: ['Мало', 'Умеренно', 'Много', 'Зависит от времени', 'Не знаю'],
  features: [
    'Есть тихие зоны',
    'Просторно',
    'Тесно',
    'Есть резкие запахи',
    'Есть план помещения',
    'Ничего особенного',
    'Не знаю',
  ],
  period: ['Утром', 'Днём', 'Вечером', 'Ночью'],
  conditions: [
    'В будни',
    'В выходной',
    'В наушниках',
    'С шумоподавлением',
    'В отдельной зоне',
    'На мероприятии',
  ],
}
function ensure(ok: unknown): asserts ok {
  if (!ok) throw Error('invalid')
}
function clean(v: unknown, limit: number, optional = false) {
  ensure(
    typeof v === 'string' &&
      v.length <= limit &&
      !/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(v),
  )
  const text = v.trim().replace(/\s+/gu, ' ')
  ensure(optional || /[а-яёa-z0-9]/iu.test(text))
  return optional ? v : text
}
function multi(v: unknown, choices: string[]) {
  ensure(
    Array.isArray(v) && v.length > 0 && v.every((x) => choices.includes(x)) && new Set(v).size === v.length,
  )
  ensure(v.length === 1 || (!v.includes('Не знаю') && !v.includes('Ничего особенного')))
  ensure(!v.includes('Тесно') || !v.includes('Просторно'))
  ensure(!v.includes('В будни') || !v.includes('В выходной'))
  ensure(!v.includes('Яркое') || !v.includes('Приглушённое'))
  return choices.filter((x) => v.includes(x))
}
export function normalize(input: unknown) {
  ensure(input && typeof input === 'object' && !Array.isArray(input))
  const d = input as Record<string, unknown>
  ensure(
    Object.keys(d).every((k) =>
      [
        'id',
        'name',
        'addr',
        'city',
        'kind',
        'target',
        'point',
        'confirmed',
        'light',
        'noise',
        'crowd',
        'features',
        'comment',
        'period',
        'visitDate',
        'conditions',
      ].includes(k),
    ),
  )
  const { id, point, confirmed, noise, crowd, target = '' } = d
  ensure(typeof id === 'string' && /^[a-f0-9]{24}$/.test(id))
  ensure(typeof target === 'string' && /^[a-z0-9_-]{0,52}$/.test(target))
  ensure(
    confirmed === true &&
      Array.isArray(point) &&
      point.length === 2 &&
      point.every(Number.isFinite) &&
      Math.abs(point[0]) <= 85 &&
      Math.abs(point[1]) <= 180,
  )
  const city = clean(d.city, 70),
    name = clean(d.name, 100),
    addr = clean(d.addr, 180),
    kind = clean(d.kind, 80),
    comment = clean(d.comment ?? '', 500, true)
  ensure(target || options.kinds.includes(kind))
  ensure(
    typeof noise === 'string' &&
      options.noise.includes(noise) &&
      typeof crowd === 'string' &&
      options.crowd.includes(crowd),
  )
  const light = multi(d.light, options.light),
    features = multi(d.features, options.features)
  const context: Record<string, unknown> = {}
  if (d.period !== undefined) {
    ensure(typeof d.period === 'string' && options.period.includes(d.period))
    context.period = d.period
  }
  if (d.visitDate !== undefined) {
    ensure(typeof d.visitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.visitDate))
    const visit = new Date(d.visitDate + 'T00:00:00Z')
    ensure(
      visit.toISOString().slice(0, 10) === d.visitDate &&
        visit.getUTCFullYear() >= 1900 &&
        visit.getTime() <= Date.now() + 14 * 3600000,
    )
    context.visitDate = d.visitDate
  }
  if (d.conditions !== undefined) context.conditions = multi(d.conditions, options.conditions)
  const review = [city, name, addr, comment].some((x) =>
    /https?[:/]|www\.|@|(?:\d[ \-()+]*){9}|[<>]|(.)\1{7}|телефон|пишите мне|промокод|паспорт|меня зовут|[\w-]+\.(?:ru|com|net|me)\b|[a-z0-9_-]{32,}/iu.test(
      x,
    ),
  )
  return {
    id,
    target,
    city,
    name,
    addr,
    kind,
    point,
    confirmed,
    noise,
    light,
    crowd,
    features,
    comment,
    ...context,
    review,
  }
}

async function body(req: Request) {
  const reader = req.body?.getReader()
  ensure(reader)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let len = 0,
    text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    len += value.byteLength
    if (len > 24576) {
      await reader.cancel()
      throw Error('size')
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

export async function handle(req: Request) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors })
  }
  if (req.method !== 'POST' || !req.headers.get('content-type')?.startsWith('application/json'))
    return failure(400, 'Нужен запрос JSON.')
  if (req.headers.has('origin') && req.headers.get('origin') !== origin) {
    return failure(403, 'Откройте ТИШЕ в Telegram.')
  }
  const env = (name: string) => Deno.env.get(name) || ''
  const token = env('TELEGRAM_BOT_TOKEN'),
    pepper = env('TISHE_AUTHOR_SECRET'),
    url = env('SUPABASE_URL')
  let secret = env('SUPABASE_SERVICE_ROLE_KEY')
  try {
    secret = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || secret
  } catch {
    /* legacy key */
  }
  if (!token || pepper.length < 32 || !url || !secret) {
    return failure(503, 'Сервер публикации ещё не настроен.')
  }
  let data
  try {
    data = await body(req)
    ensure(data && typeof data === 'object')
  } catch {
    return failure(400, 'Некорректный запрос.')
  }
  const author = await identity(data.initData, token, pepper)
  if (!author) {
    return failure(401, 'Закройте приложение и откройте его снова через своего бота в Telegram.')
  }
  const mine = data.action === 'mine'
  const deleting = data.action === 'forget'
  const args: Record<string, unknown> = { p_author: author }
  try {
    if (mine) {
      ensure(Object.keys(data).every((k) => ['initData', 'action'].includes(k)))
    } else if (deleting) {
      ensure(
        data.confirm === true && Object.keys(data).every((k) => ['initData', 'action', 'confirm'].includes(k)),
      )
    } else {
      ensure(data.action === 'report')
      args.p_data = normalize(data.payload)
    }
  } catch {
    return failure(400, 'Проверьте поля и ответы анкеты.')
  }
  const unavailable = () => failure(503, 'Нет подтверждения от сервера. Повторите запрос позже.')
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      apikey: secret,
    }
    // New sb_secret keys go only in apikey. Legacy service_role keys are JWTs.
    if (secret.startsWith('eyJ')) headers.Authorization = 'Bearer ' + secret
    const result = await fetch(
      url + '/rest/v1/rpc/' + (mine ? 'tishe_mine' : deleting ? 'tishe_forget' : 'tishe_submit'),
      {
        method: 'POST',
        headers,
        body: JSON.stringify(args),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      },
    )
    const value = await result.json()
    if (!result.ok) {
      if (value?.message === 'RATE_LIMIT') {
        return failure(429, 'Слишком много отправок. Подождите час.')
      }
      if (value?.message === 'KEY_REUSED') {
        return failure(409, 'Этот ответ уже отправлен. Проверьте карту перед новой отправкой.')
      }
      if (['22023', '23514', '23505'].includes(value?.code)) {
        return failure(400, 'Проверьте место, город и адрес.')
      }
      return unavailable()
    }
    if (mine)
      return Array.isArray(value) && value.every((id) => typeof id === 'string')
        ? respond(200, { ids: value })
        : unavailable()
    if (deleting && value?.ok === true) return respond(200, { ok: true })
    if (!deleting && value?.status === 'pending') {
      return respond(200, { status: 'pending' })
    }
    if (!deleting && value?.status === 'published' && typeof value.place === 'string') {
      return respond(200, {
        status: 'published',
        place: value.place,
        created: value.created === true,
      })
    }
    return unavailable()
  } catch {
    return unavailable()
  }
}
if (import.meta.main || Deno.env.get('SB_EXECUTION_ID')) Deno.serve(handle)

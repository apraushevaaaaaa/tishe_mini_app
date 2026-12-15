// Telegram supports returning a Bot API method directly in the webhook response.
const app = 'https://apraushevaaaaaa.github.io/tishe_mini_app/'
const welcome = `Привет! Это ТИШЕ — карта мест, где можно чувствовать себя комфортнее.

Узнай заранее, насколько в заведении шумно, ярко и людно, и выбери пространство, которое подходит именно тебе`
const respond = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

function matches(value: string, expected: string) {
  let diff = value.length ^ expected.length
  for (let i = 0; i < expected.length; i++) diff |= value.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

export function startReply(update: any) {
  const message = update?.message
  if (
    !Number.isSafeInteger(update?.update_id) ||
    message?.chat?.type !== 'private' ||
    !Number.isSafeInteger(message.chat.id) ||
    message.from?.is_bot ||
    typeof message.text !== 'string' ||
    !/^\/start(?:@[a-z\d_]+)?(?:\s|$)/i.test(message.text)
  )
    return { ok: true }
  return {
    method: 'sendMessage',
    chat_id: message.chat.id,
    text: welcome,
    reply_markup: {
      inline_keyboard: [[{ text: 'Открыть ТИШЕ', web_app: { url: app } }]],
    },
  }
}

export async function handle(req: Request) {
  if (req.method !== 'POST') return respond(405, { ok: false })
  const secret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') || ''
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(secret))
    return respond(503, { error: 'Проверьте TELEGRAM_WEBHOOK_SECRET.' })
  const header = req.headers.get('X-Telegram-Bot-Api-Secret-Token')
  if (!header || !matches(header, secret)) return respond(403, { ok: false })
  try {
    const data = await req.json()
    if (data?.admin !== 'register') return respond(200, startReply(data))
    // Only the operator can enable registration in the dashboard. Never replace a different webhook.
    if (Deno.env.get('TISHE_ALLOW_REGISTER') !== 'yes') return respond(403, { ok: false })
    const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const url = Deno.env.get('SUPABASE_URL') + '/functions/v1/tishe-start'
    if (!token || !url.startsWith('https://')) return respond(503, { ok: false })
    async function call(method: string, payload: object = {}) {
      const res = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      })
      const json = await res.json()
      if (!res.ok || !json.ok) throw Error()
      return json.result
    }
    const current = (await call('getWebhookInfo')).url
    if (current && current !== url)
      return respond(409, { error: 'У бота уже настроен другой webhook. Адрес сохранён.' })
    await call('setWebhook', {
      url,
      secret_token: secret,
      allowed_updates: ['message'],
      drop_pending_updates: false,
    })
    const after = await call('getWebhookInfo')
    return respond(after.url === url ? 200 : 502, { registered: after.url === url })
  } catch {
    return respond(502, { error: 'Проверьте настройки бота и параметры запроса.' })
  }
}
if (import.meta.main || Deno.env.get('SB_EXECUTION_ID')) Deno.serve(handle)

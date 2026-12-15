// deno test --no-config --no-lock --node-modules-dir=none --allow-env=SB_EXECUTION_ID,TELEGRAM_WEBHOOK_SECRET,TISHE_ALLOW_REGISTER,SUPABASE_URL,TELEGRAM_BOT_TOKEN tests/supabase.test.ts
// No live project, user identity or network request is needed.
import { identity, normalize } from '../supabase/functions/tishe-submit/index.ts'
import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import catalog from '../catalog.json' with { type: 'json' }
import choices from '../feedback.json' with { type: 'json' }
const now = 1800000000
const token = 'only-used-in-local-tests'
const pepper = 'x'.repeat(48)
function signed(age = 0) {
  const fields = new URLSearchParams({
    auth_date: String(now - age),
    query_id: 'test',
    user: JSON.stringify({ id: 42 }),
  })
  const secret = createHmac('sha256', 'WebAppData').update(token).digest()
  const sig = createHmac('sha256', secret)
    .update([...fields].map(([key, v]) => key + '=' + v).join('\n'))
    .digest('hex')
  fields.set('hash', sig)
  return fields.toString()
}
Deno.test('Signed initData, stable pseudonym, tampering, duplicate fields and expiry', async () => {
  const raw = signed()
  const id = await identity(raw, token, pepper, now)
  assert.match(id!, /^[0-9a-f]{64}$/)
  assert.equal(id, await identity(signed(60), token, pepper, now))
  for (const wrong of ['', raw.replace('42', '43'), raw + '&auth_date=' + now, signed(86401), signed(-121)]) {
    assert.equal(await identity(wrong, token, pepper, now), null)
  }
  assert.equal(await identity(raw, token + 'x', pepper, now), null)
})
const { name, addr, kind, city, point } = catalog[0]
const input = {
  id: 'a'.repeat(24),
  name,
  addr,
  kind,
  city,
  point,
  confirmed: true,
  noise: 'Не знаю',
  light: ['Не знаю'],
  crowd: 'Не знаю',
  features: ['Не знаю'],
}
Deno.test('Survey choices and original venue types are accepted without changes', () => {
  for (const kind of choices.kinds) {
    assert.equal(normalize({ ...input, kind }).kind, kind)
  }
  for (const field of ['light', 'features', 'noise', 'crowd'] as const) {
    for (const v of choices[field]) {
      const value = Array.isArray(input[field]) ? [v] : v
      assert.deepEqual(normalize({ ...input, [field]: value })[field], value)
    }
  }
  for (const p of catalog) {
    if (p.point) {
      normalize({
        ...input,
        target: p.id,
        name: p.name,
        addr: p.addr,
        city: p.city,
        point: p.point,
        kind: p.kind,
      })
    }
  }
})
Deno.test('Reject identity injection, invalid points and mutually exclusive answers. Flag spam.', () => {
  for (const invalid of [
    { author_id: 17 },
    { status: 'published' },
    { city: '' },
    { point: [100, 0] },
    { confirmed: false },
    { kind: '?' },
    { noise: null },
    { light: ['Не знаю', 'Мягкое'] },
    { features: ['Просторно', 'Тесно'] },
    { comment: 'A'.repeat(501) },
  ]) {
    assert.throws(() => normalize({ ...input, ...invalid }))
  }
  assert(normalize({ ...input, comment: 'https://example.test/' }).review)
  assert.equal(normalize(input).review, false)
})

import { startReply, handle as webhook } from '../supabase/functions/tishe-start/index.ts'
Deno.test('Preserve exact comments and validate optional context', () => {
  const comment = '   без   правки\nвторая строка  '
  const data = { ...input, comment, period: 'Ночью', visitDate: '2025-01-30', conditions: ['В наушниках'] }
  assert.equal(normalize(data).comment, comment)
  for (const bad of [
    { visitDate: '2025-02-31' },
    { period: 'other' },
    { conditions: ['В будни', 'В выходной'] },
    { conditions: ['email'] },
  ]) {
    assert.throws(() => normalize({ ...data, ...bad }))
  }
})
Deno.test('Telegram start, private only, inline Web App on Pages', async () => {
  const message = { text: '/start fromlink', chat: { id: 123, type: 'private' } }
  const update = { update_id: 99, message }
  const result = startReply(update)
  assert.equal(result.method, 'sendMessage')
  assert.equal(
    result.text,
    'Привет! Это ТИШЕ — карта мест, где можно чувствовать себя комфортнее.\n\nУзнай заранее, насколько в заведении шумно, ярко и людно, и выбери пространство, которое подходит именно тебе',
  )
  assert.deepEqual(result.reply_markup?.inline_keyboard, [
    [{ text: 'Открыть ТИШЕ', web_app: { url: 'https://apraushevaaaaaa.github.io/tishe_mini_app/' } }],
  ])
  assert.deepEqual(startReply({ ...update, message: { ...message, chat: { id: 123, type: 'group' } } }), {
    ok: true,
  })
  assert.deepEqual(startReply({ ...update, message: { ...message, text: '/startspam' } }), { ok: true })
  const secret = 'local'.repeat(8)
  const name = 'TELEGRAM_WEBHOOK_SECRET'
  const original = Deno.env.get(name)
  try {
    Deno.env.set(name, secret)
    const invoke = (key: string) =>
      webhook(
        new Request('https://localhost/test', {
          method: 'POST',
          headers: { 'X-Telegram-Bot-Api-Secret-Token': key },
          body: JSON.stringify(update),
        }),
      )
    assert.equal((await invoke('wrong')).status, 403)
    assert.deepEqual(await (await invoke(secret)).json(), result)
  } finally {
    if (original) Deno.env.set(name, original)
    else Deno.env.delete(name)
  }
})

Deno.test('Dashboard registration requires opt-in and preserves a different webhook', async () => {
  const names = ['TELEGRAM_WEBHOOK_SECRET', 'TISHE_ALLOW_REGISTER', 'SUPABASE_URL', 'TELEGRAM_BOT_TOKEN']
  const original = names.map((n) => Deno.env.get(n))
  const secret = 'local'.repeat(8)
  const network = globalThis.fetch
  let current = 'https://existing.invalid/another'
  let writes = 0
  const invoke = () =>
    webhook(
      new Request('https://localhost/test', {
        method: 'POST',
        headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
        body: JSON.stringify({ admin: 'register' }),
      }),
    )
  try {
    names.forEach((name, i) => Deno.env.set(name, [secret, 'no', 'https://project.invalid', 'local-token'][i]))
    globalThis.fetch = async (url, options) => {
      if (String(url).endsWith('/setWebhook')) {
        const data = JSON.parse(String(options?.body))
        assert.equal(data.secret_token, secret)
        assert.equal(data.drop_pending_updates, false)
        current = data.url
        writes++
        return Response.json({ ok: true, result: true })
      }
      return Response.json({ ok: true, result: { url: current } })
    }
    assert.equal((await invoke()).status, 403)
    Deno.env.set('TISHE_ALLOW_REGISTER', 'yes')
    assert.equal((await invoke()).status, 409)
    assert.equal(writes, 0)
    current = ''
    assert.deepEqual(await (await invoke()).json(), { registered: true })
    assert.equal(writes, 1)
    assert.equal(current, 'https://project.invalid/functions/v1/tishe-start')
  } finally {
    globalThis.fetch = network
    names.forEach((name, i) => {
      const prev = original[i]
      if (prev === undefined) Deno.env.delete(name)
      else Deno.env.set(name, prev)
    })
  }
})

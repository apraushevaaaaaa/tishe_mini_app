// deno test --no-config --no-lock --node-modules-dir=none --allow-env=SB_EXECUTION_ID tests/supabase.test.ts
// No live project, user identity or network request is needed.
import {
  identity,
  normalize,
} from '../supabase/functions/tishe-submit/index.ts'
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
  const sig = createHmac('sha256', secret).update(
    [...fields].map(([key, v]) => key + '=' + v).join('\n'),
  ).digest('hex')
  fields.set('hash', sig)
  return fields.toString()
}
Deno.test('Signed initData, stable pseudonym, tampering, duplicate fields and expiry', async () => {
  const raw = signed()
  const id = await identity(raw, token, pepper, now)
  assert.match(id!, /^[0-9a-f]{64}$/)
  assert.equal(id, await identity(signed(60), token, pepper, now))
  for (
    const wrong of [
      '',
      raw.replace('42', '43'),
      raw + '&auth_date=' + now,
      signed(86401),
      signed(-121),
    ]
  ) {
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
  for (
    const invalid of [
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
    ]
  ) {
    assert.throws(() => normalize({ ...input, ...invalid }))
  }
  assert(normalize({ ...input, comment: 'https://example.test/' }).review)
  assert.equal(normalize(input).review, false)
})

// Isolated real HTTP+SQLite instance. Nothing is submitted to a public service.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'tishe-draft-'))
;(async () => {
  const child = spawn(
    'python3',
    [
      '-c',
      "import server;server.setup();s=server.Server(('127.0.0.1',0),server.Handler);print(s.server_port,flush=True);s.serve_forever()",
    ],
    {
      env: { ...process.env, TISHE_DB: folder + '/db', TELEGRAM_BOT_TOKEN: '', APP_MODE: 'preview' },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  let browser
  try {
    const [port] = await once(child.stdout, 'data'),
      base = 'http://127.0.0.1:' + String(port).trim() + '/'
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
      args: ['--no-sandbox'],
    })
    const opts = {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
      reducedMotion: 'reduce',
    }
    const p = await browser.newPage(opts),
      other = await browser.newPage(opts)
    const errors = []
    for (const page of [p, other]) {
      page.setDefaultTimeout(7500)
      page.on('pageerror', (e) => errors.push(e.message))
    }
    const act = (k, page = p) =>
      page
        .locator('[data-do="' + k + '"]:visible')
        .last()
        .click()
    const check = (field, n, page = p) => page.check('input[name="' + field + '"][value="' + n + '"]')
    const step = async (n) =>
      assert.equal(
        await p.locator('.progress span').textContent(),
        n === 1 ? 'Данные места' : 'Вопрос ' + (n - 1) + ' из 5',
      )
    await p.goto(base + '?add=1')
    await step(1)
    await act('nextpage')
    assert.match(await p.locator('.formerror').innerText(), /название/)
    await p.fill('#name', 'Пена')
    await act('survey:choose:pena')
    await act('survey:change')
    await p.fill('#name', 'Кафе Автотест')
    await p.fill('#addr', 'Улица Теста, 4')
    await p.selectOption('#kind', 'Кофейня')
    await p.check('#confirmPoint')
    await act('nextpage')
    await step(1)
    assert.match(await p.locator('.formerror').innerText(), /на карте/)
    await p.locator('#picker').click({ position: { x: 84, y: 112 } })
    await p.check('#confirmPoint')
    await act('nextpage')
    await step(2)
    await check('noise', 0)
    await act('nextpage')
    await step(3)
    await check('light', 0)
    await check('light', 1)
    await check('light', 6)
    assert.equal(await p.locator('.responseList input:checked').count(), 1)
    await check('light', 0)
    await check('light', 1)
    await act('prevpage')
    await step(2)
    assert(await p.locator('[name=noise][value="0"]').isChecked())
    await act('nextpage')
    assert.equal(await p.locator('.responseList input:checked').count(), 2)
    await p.reload()
    await step(3)
    await act('nextpage')
    await step(4)
    await check('crowd', 0)
    await act('nextpage')
    await step(5)
    await p.locator('summary').last().click()
    await check('features', 0)
    await check('features', 5)
    await check('features', 1)
    assert.equal(await p.locator('.responseList input:checked').count(), 1)
    await p.fill('#visitDate', '2025-03-15')
    await p.selectOption('#period', 'Днём')
    await check('conditions', 2)
    await act('nextpage')
    await p.fill('#comment', 'У окна мягкий свет.')
    await p.route('**/api/report', (r) => r.abort(), { times: 1 })
    await act('sendplace')
    await p.locator('.formerror:not(:empty)').waitFor()
    await step(6)
    assert.equal(await p.locator('[data-screen=published]').count(), 0)
    let request
    p.on('request', (r) => {
      if (r.url().endsWith('/api/report')) request = r
    })
    await act('sendplace')
    await p.locator('[data-screen=published]').waitFor()
    const repeat = await p.request.post(base + 'api/report', {
      headers: { 'X-Session-Key': request.headers()['x-session-key'] },
      data: request.postDataJSON(),
    })
    assert.equal(repeat.status(), 200)
    const id = (await repeat.json()).place
    await act('seeplace:' + id)
    assert.match(await p.locator('.placeContent').innerText(), /Добавлено пользователем/)
    assert.match(await p.locator('.insights').innerText(), /Оценок — 1/)
    assert.match(await p.locator('.review').innerText(), /15.03.2025 · Днём · В наушниках/)
    await act('add:' + id)
    await act('feedback:at_' + id)
    await act('answer:at_' + id + ':1')
    await p.locator('[data-screen=thanks]').waitFor()
    await p.evaluate(() => localStorage.clear())
    await other.goto(base)
    await act('close', other)
    await other.fill('#query', 'Кафе Автотест')
    assert.equal(await other.locator('.card').count(), 1)
    await act('filters', other)
    await act('filter:noise:0', other)
    await act('filter:light:0', other)
    await act('apply', other)
    assert.equal(await other.locator('.card').count(), 1)
    await other.locator('.pin[data-id="' + id + '"]').waitFor()
    await act('open:' + id, other)
    await act('add:' + id, other)

    for (const [field, n] of [
      ['noise', 2],
      ['light', 6],
      ['crowd', 4],
    ]) {
      await check(field, n, other)
      await act('nextpage', other)
    }
    await act('nextpage', other)
    await act('sendplace', other)
    await act('seeplace:' + id, other)
    assert.match(await other.locator('.environment').innerText(), /Оценки различаются/)
    await p.goto(base + '?place=' + id)
    assert.match(await p.locator('.insights').innerText(), /Оценок — 2/)
    await act('back')
    await p.fill('#query', 'Кафе Автотест')
    await act('filters')
    await act('filter:noise:0')
    await act('apply')
    assert.equal(await p.locator('.card').count(), 0)
    await act('reset')
    const cdp = await p.context().newCDPSession(p)
    async function swipe(y, dy) {
      for (let i = 0; i < 11; i++)
        await cdp.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: 155, y: y + (i * dy) / 10 }],
        })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await p.waitForTimeout(360)
    }
    const state = () => p.getAttribute('#root', 'data-size')
    await swipe(726, -220)
    assert.equal(await state(), 'full')
    await swipe(650, -250)
    assert(await p.locator('#results').evaluate((e) => e.scrollTop > 0))
    await p.locator('#results').evaluate((e) => (e.scrollTop = 0))
    await swipe(360, 165)
    assert.equal(await state(), 'mid')
    await act('size')
    assert.equal(await state(), 'full')
    await act('size')
    assert.equal(await state(), 'mini')
    await act('size')
    assert.equal(await state(), 'mid')
    assert.deepEqual(errors, [])
    console.log(
      'Passed five steps, draft, back, lookup, network failure, retries, two sessions, filters, map, gestures and handle.',
    )
  } finally {
    await browser?.close()
    child.kill()
    fs.rmSync(folder, { recursive: true, force: true })
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})

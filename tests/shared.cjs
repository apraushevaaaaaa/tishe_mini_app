// Exercise the embedded Telegram SDK, the Pages bundle and the real Python bot handler.
// Only Telegram delivery and GitHub's Contents API are replaced. No writes leave this process.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const home = 'https://apraushevaaaaaa.github.io/tishe_mini_app/'
const branch = 'https://raw.githubusercontent.com/apraushevaaaaaa/tishe_mini_app/tishe-places/places.json'
const build = path.resolve('docs/index.html')
const send = (payload) =>
  JSON.parse(
    execFileSync(
      'python3',
      [
        '-c',
        `
import json,sys
sys.path.insert(0,"tests")
from test_github_places import GithubPlaces,poll
t=GithubPlaces()
try:
    t.setUp()
    replies=[]
    update={"update_id":8,"message":{"chat":{"type":"private","id":123},"from":{"id":123},"web_app_data":{"data":sys.stdin.read()}}}
    poll.process(update,lambda method,data:replies.append(data))
    print(json.dumps({"doc":json.loads(t.gh.raw),"message":replies[0]}))
finally:
    t.doCleanups()
`,
      ],
      { input: payload, encoding: 'utf8' },
    ),
  )
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  try {
    let doc = { version: 1, places: [] }
    const errors = []
    const page = async () => {
      const p = await b.newPage({
        viewport: { width: 393, height: 852 },
        isMobile: true,
        hasTouch: true,
        locale: 'ru-RU',
      })
      p.setDefaultTimeout(20000)
      p.on('pageerror', (err) => errors.push(String(err)))
      await p.route('**/*', (route) => {
        const url = route.request().url()
        if (url.startsWith(home)) return route.fulfill({ path: build, contentType: 'text/html; charset=utf-8' })
        if (url.startsWith(branch + '?v=')) {
          assert.equal(route.request().method(), 'GET')
          assert(!route.request().headers().authorization)
          return route.fulfill({ json: doc, headers: { 'Access-Control-Allow-Origin': '*' } })
        }
        return route.abort()
      })
      return p
    }
    const act = (p, cmd) =>
      p
        .locator('[data-do="' + cmd + '"]:visible')
        .last()
        .click()
    const a = await page()
    await a.addInitScript(() => {
      window.sent = []
      window.TelegramWebviewProxy = {
        postEvent(type, value) {
          if (type === 'web_app_data_send') window.sent.push(JSON.parse(value).data)
        },
      }
    })
    await a.goto(home + '?via=keyboard&add=1#tgWebAppVersion=8.0&tgWebAppPlatform=ios')
    await a.fill('#name', 'Кафе Автотест')
    assert.equal(await a.locator('.offlineNote').count(), 0)
    await a.fill('#addr', 'Улица Теста, 4')
    await a.selectOption('#kind', 'Кофейня')
    await a.locator('#picker').click({ position: { x: 84, y: 112 } })
    await a.check('#confirmPoint')
    for (const field of ['noise', 'light', 'crowd', 'features']) {
      await act(a, 'nextpage')
      await a
        .locator('input[name="' + field + '"]')
        .first()
        .check()
    }
    await a.fill('#comment', 'Текст вне публичного файла')
    await act(a, 'sendplace')
    assert.equal(await a.locator('[data-screen=published]').count(), 0)
    const outgoing = await a.evaluate(() => window.sent)
    assert.equal(outgoing.length, 1)
    const result = send(outgoing[0])
    assert.match(result.message.text, /Место добавлено/)
    doc = result.doc
    assert.equal(doc.places.length, 1)
    assert(!JSON.stringify(doc).includes('Текст вне'))
    const id = doc.places[0].id
    const other = await page()
    await other.goto(home)
    await act(other, 'close')
    await other.fill('#query', 'Кафе Автотест')
    await other.locator('.pin[data-id="' + id + '"]').waitFor()
    await act(other, 'open:' + id)
    assert.match(await other.locator('.environment').innerText(), /Тихо/)
    assert.match(await other.locator('.insights').innerText(), /Оценок — 1/)
    await other.goto(result.message.reply_markup.inline_keyboard[0][0].web_app.url)
    assert.match(await other.locator('.placeContent h1').innerText(), /Кафе Автотест/)
    doc = { version: 1, places: [{ id: 'malformed' }] }
    await other.goto(home)
    await other.locator('[data-do="open:pena"]').waitFor()
    assert.deepEqual(errors, [])
    console.log(
      'Passed Telegram keyboard → bot → simulated GitHub → second Pages session, deep link and invalid data fallback.',
    )
  } finally {
    await b.close()
  }
})()

// Run with Playwright, Pillow and a local Chromium installation.
// Never upload a test photo outside a temporary local server.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
const { once } = require('node:events')
const places = require('../catalog.json')
const credits = require('../src/credits.json')

;(async () => {
  const folder = mkdtempSync(join(tmpdir(), 'tishe-photo-'))
  const env = { ...process.env, TISHE_DB: join(folder, 'db'), APP_MODE: 'preview', TELEGRAM_BOT_TOKEN: '' }
  const server = spawn(
    'python3',
    [
      '-c',
      "import server;server.setup();s=server.Server(('127.0.0.1',0),server.Handler);print(s.server_port,flush=True);s.serve_forever()",
    ],
    { env, stdio: ['ignore', 'pipe', 'inherit'] },
  )
  let browser
  try {
    const [port] = await once(server.stdout, 'data')
    const base = 'http://127.0.0.1:' + port.toString().trim() + '/'
    const review = (...args) => execFileSync('python3', ['moderate.py', ...args], { env, encoding: 'utf8' })
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
      args: ['--no-sandbox'],
    })
    const p = await browser.newPage({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
    })
    const errors = []
    p.on('pageerror', (err) => errors.push(err.message))
    p.setDefaultTimeout(7500)
    const click = (cmd) =>
      p
        .locator('[data-do="' + cmd + '"]:visible')
        .first()
        .click()
    const visit = async (url, k) => {
      await p.goto(url + '?place=' + k, { waitUntil: 'domcontentloaded' })
      await p.locator('#detail .placeContent').waitFor()
      const links = p.locator('.destination a')
      const expected = require('../src/destinations.json')[k]
      const urls = await links.evaluateAll((items) => items.map((a) => a.href))
      for (const link of [expected].flat()) assert(urls.includes(link), k)
      assert((await links.count()) >= 1, k)
      for (const a of await links.all()) {
        const dest = new URL(await a.getAttribute('href'))
        assert.equal(dest.protocol, 'https:')
        assert.equal(await a.getAttribute('target'), '_blank')
        assert((await a.boundingBox()).height >= 44)
      }
    }
    for (const place of places) {
      await visit(base, place.id)
      if (!credits[place.id]) {
        await p.locator('.cover .placeholder .ripples').waitFor()
        assert.equal(await p.locator('.cover img,.cover .imglabel').count(), 0)
      } else {
        await p.locator('.cover img').evaluate((img) => img.decode())
        await click('credit:' + place.id)
        await p.locator('.bigphoto').evaluate((img) => img.decode())
        assert((await p.locator('.photoCredit').innerText()).includes(credits[place.id].author))
        assert.deepEqual(
          await p.locator('.photoCredit a').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href'))),
          ['source', 'terms', 'original'].map((k) => credits[place.id][k]),
        )
      }
    }
    await p.route('**/images/101.webp', (r) => r.abort())
    await visit(base, 'pushkin')
    await p.locator('.cover .placeholder .ripples').waitFor()
    await visit(base, 'pena')
    await click('upload:pena')
    await p.selectOption('#photoRole', 'representative')
    await p.fill('#photoAuthor', 'Тестовый автор')
    await p.setInputFiles('#photoFile', 'public/images/102.webp')
    await click('sendphoto:pena')
    assert.match(await p.locator('.formerror').innerText(), /права/)
    assert.equal(review('photos'), '')
    await p.check('#photoRights')
    await click('sendphoto:pena')
    await p.locator('dialog').waitFor({ state: 'hidden' })
    const id = review('photos').split(' ')[0]
    assert.match(id, /^[a-f0-9]{24}$/)
    const photo = base + 'media/' + id + '/original.webp'
    assert.equal((await p.request.get(photo)).status(), 404)
    await visit(base, 'pena')
    await p.locator('.cover .placeholder').waitFor()
    review('photo-review', id)
    review('photo-approve', id)
    assert.equal((await p.request.get(photo)).status(), 200)
    await visit(base, 'pena')
    await p.locator('.cover img').evaluate((img) => img.decode())
    await click('credit:pena')
    assert.match(await p.locator('.photoCredit').innerText(), /Тестовый автор/)
    review('photo-reject', id)
    assert.equal((await p.request.get(photo)).status(), 404)
    const pages = base + 'tishe_mini_app/'
    await p.route(pages + '**', (r) =>
      r.fulfill({ path: resolve('docs/index.html'), contentType: 'text/html; charset=utf-8' }),
    )
    await visit(pages, 'ges2')
    await p.locator('.cover img').evaluate((img) => img.decode())
    assert.equal(await p.locator('[data-do^="upload:"]').count(), 0)
    await visit(pages, 'pena')
    await p.locator('.cover .placeholder').waitFor()
    assert.deepEqual(errors, [])
    console.log(
      places.length,
      'cards, venue links, licenses, placeholders, image failure, upload, moderation, removal and offline edition passed.',
    )
  } finally {
    await browser?.close()
    server.kill()
    rmSync(folder, { recursive: true, force: true })
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})

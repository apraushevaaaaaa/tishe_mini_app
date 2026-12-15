// Exercise the Pages build and bundled Telegram SDK, with synthetic launch data on localhost only.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const { once } = require('node:events')

;(async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    fs.createReadStream(require.resolve('../docs/index.html')).pipe(res)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/'
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
      args: ['--no-sandbox'],
    })
    const ctx = await browser.newContext({
      viewport: { width: 393, height: 852 },
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
      reducedMotion: 'reduce',
    })
    const errors = []
    let page
    async function launch(id, start = '', search = '') {
      await page?.close()
      page = await ctx.newPage()
      page.on('pageerror', (e) => errors.push(e.message))
      const data = new URLSearchParams({ query_id: 'test' })
      if (id) data.set('user', JSON.stringify({ id }))
      if (start) data.set('start_param', start)
      const hash = '#tgWebAppVersion=8.0&tgWebAppPlatform=ios&tgWebAppData=' + encodeURIComponent(data)
      await page.goto(base + search + hash, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('#root:not(.starting)', { state: 'attached' })
    }
    const tap = (cmd) =>
      page
        .locator('[data-do="' + cmd + '"]:visible')
        .last()
        .click()
    const intro = async () => {
      await page.waitForSelector('dialog[open][data-first=true] .introBody')
      assert.equal(await page.locator('.interest').count(), 6)
      assert.equal(await page.innerText('.skip'), 'Пропустить')
    }
    const map = async () => {
      await page.waitForSelector('#map .pin')
      assert.equal(await page.locator('dialog[open], #root.personal, #root.welcoming').count(), 0)
    }
    const read = (key) => page.evaluate((k) => localStorage.getItem('tishe:' + k), key)
    const replay = async () => {
      await tap('profile')
      await tap('info')
      await tap('replayIntro')
      await intro()
    }

    await launch(101, 'campaign')
    await intro()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await intro()
    await page.keyboard.press('Escape')
    await map()
    await tap('goal')
    await tap('close')
    assert.equal(await read('tg101lakeIntro'), null)
    await launch(101)
    await intro()
    await tap('setgoal:talk')
    await tap('confirmgoal')
    await map()
    assert.equal(await read('tg101lakeIntro'), 'true')
    assert.equal(await page.locator('.card').count(), 2)
    await page.evaluate(() => {
      localStorage.setItem('tishe:tg101fav', '["pena"]')
      localStorage.setItem('tishe:tg101appearance', '"dark"')
    })
    await launch(102)
    await intro()
    await tap('close')
    await map()
    await launch(102)
    await map()
    await launch(101, 'campaign')
    await map()
    assert.equal(await page.getAttribute('html', 'data-theme'), 'dark')
    const before = await read('tg101settings')
    await replay()
    assert.equal(await page.getAttribute('.interest.talk', 'aria-pressed'), 'true')
    await tap('setgoal:art')
    await tap('close')
    await map()
    assert.equal(await read('tg101settings'), before)
    await replay()
    await tap('setgoal:art')
    await tap('confirmgoal')
    await map()
    assert.equal(JSON.parse(await read('tg101settings')).goal, 'art')
    assert.equal(await read('tg101fav'), '["pena"]')
    await launch(101, 'campaign', '?onboarding=1')
    await intro()
    await tap('close')
    assert.equal(new URL(page.url()).search, '')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await map()

    await launch(103, 'pena')
    await page.waitForSelector('#root.openplace')
    assert.equal(await read('tg103lakeIntro'), null)
    await launch(103, '', '?place=unknown')
    await intro()
    await page.evaluate(() => {
      localStorage.setItem('tishe:tg104lakeIntro', 'true')
      localStorage.setItem('tishe:tg105lakeIntro', '"false"')
      localStorage.setItem('tishe:tglakeIntro', 'true')
    })
    await launch(104)
    await map()
    await launch(105)
    await intro()
    await launch(null)
    await intro()
    await tap('close')
    await map()
    await launch(null)
    await intro()
    assert.deepEqual(errors, [])
    console.log('Passed first launch, interruption, goals, skip, map, replay, account isolation and links')
  } finally {
    await browser?.close()
    server.close()
  }
})()

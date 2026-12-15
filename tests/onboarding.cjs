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
    function fragment(id, start = '', query = 'test') {
      const data = new URLSearchParams({ query_id: query })
      if (id) data.set('user', JSON.stringify({ id }))
      if (start) data.set('start_param', start)
      return '#tgWebAppVersion=8.0&tgWebAppPlatform=ios&tgWebAppData=' + encodeURIComponent(data)
    }
    async function launch(id, start, search = '') {
      // Same profile and persistent storage, but a fully closed and reopened WebView.
      await page?.close()
      page = await ctx.newPage()
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(base + search + fragment(id, start), { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('#root:not(.starting)', { state: 'attached' })
    }
    async function minimizeAndResume() {
      await page.evaluate(() => {
        Telegram.WebView.receiveEvent('visibility_changed', { is_visible: false })
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
        Telegram.WebView.receiveEvent('visibility_changed', { is_visible: true })
      })
    }
    const tap = (cmd) =>
      page
        .locator('[data-do="' + cmd + '"]:visible')
        .last()
        .click()
    const intro = async () => {
      await page.waitForSelector('dialog[open][data-first=true] .introBody')
      assert.equal(await page.locator('.interest').count(), 8)
      assert.equal(await page.getAttribute('.skip', 'aria-label'), 'Закрыть онбординг')
      assert.equal(await page.innerText('#goalHelp'), 'Можно выбрать несколько вариантов')
      assert.equal(await page.locator('.interest[aria-pressed=true]').count(), 0)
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
      await page.waitForSelector('dialog[open][data-first=true] .introBody')
      assert.equal(await page.locator('.interest[aria-pressed=true]').count(), 2)
    }

    const ids = () => page.locator('#results .card').evaluateAll((nodes) => nodes.map((el) => el.dataset.place))
    const snapshot = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('tishe:visit')))
    const legacy = { city: 'Москва', goal: 'walk', filters: { noise: 'Громко' } }

    await launch(101, 'campaign')
    await intro()
    await tap('setgoal:talk')
    await tap('close')
    await map()
    assert.equal((await ids()).length, 17)
    assert.equal(await read('tg101lakeIntro'), null)
    await page.evaluate((settings) => {
      localStorage.setItem('tishe:tg101lakeIntro', 'true')
      localStorage.setItem('tishe:tg101settings', JSON.stringify(settings))
      localStorage.setItem('tishe:tg101fav', '["pena"]')
      localStorage.setItem('tishe:tg101appearance', '"dark"')
      localStorage.setItem('tishe:tg101responsepena', '1')
    }, legacy)

    await launch(101)
    await intro()
    assert.equal(await page.getAttribute('html', 'data-theme'), 'dark')
    await tap('setgoal:eat')
    await tap('setgoal:rest')
    await minimizeAndResume()
    assert.equal(await page.locator('.interest[aria-pressed=true] i:visible').count(), 2)
    assert.equal(await page.innerText('[data-do=confirmgoal]'), 'Показать 9 мест')
    await tap('setgoal:eat')
    assert.equal(await page.locator('.interest[aria-pressed=true]').count(), 1)
    await tap('setgoal:eat')
    await tap('confirmgoal')
    await map()
    assert.deepEqual((await snapshot()).goals, ['rest', 'eat'])
    // Koto matches both goals. Only one copy of each place should remain.
    assert.deepEqual(await ids(), [
      'koto',
      'pena',
      'ges2',
      'pushkin',
      'remy',
      'lib187',
      'bun',
      'gallery',
      'tsar',
    ])
    await tap('filters')
    await tap('filter:noise:0')
    await tap('filter:people:0')
    await minimizeAndResume()
    assert.equal(await page.getAttribute('dialog[open]', 'data-screen'), 'filters')
    await tap('apply')
    assert.deepEqual(await ids(), ['koto', 'pena'])
    await tap('open:pena')
    await minimizeAndResume()
    await page.waitForSelector('#root.openplace')
    await tap('back')
    await tap('profile')
    await tap('maptab')
    await map()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await map()
    assert.deepEqual(await ids(), ['koto', 'pena'])
    await replay()
    await tap('setgoal:walk')
    await tap('close')
    await map()
    assert.deepEqual(await ids(), ['koto', 'pena'])
    assert.deepEqual(JSON.parse(await read('tg101settings')), legacy)
    assert.equal(await read('tg101fav'), '["pena"]')
    assert.equal(await read('tg101responsepena'), '1')

    await launch(101)
    await intro()
    await tap('close')
    await map()
    assert.equal((await ids()).length, 17)
    assert.deepEqual((await snapshot()).filters, {})
    // Reuse a tab and its sessionStorage on another top-level navigation.
    await page.goto(base + '?open=2' + fragment(101), { waitUntil: 'domcontentloaded' })
    await intro()
    await tap('close')
    await minimizeAndResume()
    await map()
    // New Telegram launch data in the same WebView must start a fresh visit.
    await page.evaluate(
      (hash) => {
        location.hash = hash
      },
      fragment(101, '', 'second'),
    )
    await intro()
    await page.keyboard.press('Escape')
    await map()
    await launch(102, 'pena')
    await intro()
    await tap('close')
    await page.waitForSelector('#root.openplace')
    await tap('back')
    await map()
    await launch(102, '', '?add=1')
    await intro()
    await tap('close')
    await page.waitForSelector('dialog[open][data-screen=add] #name')
    await tap('close')
    await map()
    await launch(null)
    await intro()
    assert.deepEqual(errors, [])
    console.log('Passed close/reopen, X, multiselect, OR/AND, ranking, navigation, resume and account data')
  } finally {
    await browser?.close()
    server.close()
  }
})()

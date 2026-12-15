// Run against a local test instance with Playwright available.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const url = process.env.TEST_APP || 'http://127.0.0.1:3000/'
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const p = await b.newPage({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.setDefaultTimeout(7500)
  const cmd = (x) => p.locator('[data-do="' + x + '"]:visible').first()
  const tap = (x) => cmd(x).click()
  const text = (x) => p.getByText(x, { exact: true }).first()
  const count = async (n) => assert.equal(await p.locator('.card').count(), n)
  const ok = async (s) => assert(await p.locator(s).first().isVisible(), s)
  await p.goto(url, { waitUntil: 'domcontentloaded' })
  const heading = await p.locator('.introTitle h2').evaluate((el) => {
    const style = getComputedStyle(el)
    return [style.fontFamily.split(',')[0], style.fontWeight]
  })
  assert.deepEqual(heading, ['Nunito', '600'])
  await tap('close')
  await cmd('open:pena').waitFor({ state: 'visible' })
  await count(17)
  await p.waitForFunction(() => document.querySelector('.basemap')?.width > 100)
  await p.evaluate(() => document.fonts.ready)
  assert.equal(
    await p.evaluate(
      () =>
        document.fonts.check('600 32px Nunito', 'куда') &&
        document.fonts.check('16px Manrope', 'Москва') &&
        document.fonts.check('600 30px Nunito', 'тише'),
    ),
    true,
  )
  await tap('goal')
  await tap('setgoal:talk')
  await tap('confirmgoal')
  await count(2)
  await tap('filters')
  await tap('filter:noise:0')
  await tap('filter:people:0')
  await tap('apply')
  await count(2)
  await tap('filters')
  await tap('filter:noise:2')
  await tap('apply')
  await count(0)
  await tap('reset')
  await count(17)
  await tap('city')
  await text('Санкт-Петербург').click()
  await count(4)
  await tap('city')
  await text('Москва').click()
  await tap('morecats')
  assert.equal(await p.locator('dialog [data-do^="cat:"]').count(), 6)
  await p.locator('dialog [data-do="cat:2"]').click()
  await count(8)
  await tap('open:pushkin')
  await ok('.detailbody .source')
  assert.match(await p.locator('.overview').innerText(), /3, 6 и 10/)
  await tap('back')
  await tap('cat:0')
  await p.locator('#query').fill('Пена')
  await count(1)
  await tap('heart:pena')
  await tap('favs')
  await count(1)
  await tap('favs')
  await tap('open:pena')
  assert.equal(await p.locator('[data-do^="plan:"],[data-do="date"],[data-do="noiseview"],#legend').count(), 0)
  assert.equal(await p.locator('.environment dt').count(), 3)
  await tap('share:pena')
  assert.match(await p.locator('#invite').innerText(), /Пена/)
  await tap('close')
  await tap('add:pena')
  await tap('feedback:at_pena')
  await text('Помогла ли тебе эта информация принять решение о посещении места?').waitFor()
  await text('Да, ожидания совпали с реальностью').waitFor()
  await text('Нет, информации недостаточно').click()
  await text('Спасибо за ответ!').waitFor()
  await tap('close')
  await tap('back')
  await tap('info')
  await tap('privacy')
  await tap('wipe')
  await tap('erase')
  await p.waitForLoadState('domcontentloaded')
  await p.waitForTimeout(650)
  await tap('close')
  await tap('profile')
  await p.evaluate(() => document.fonts.ready)
  assert.match(await p.locator('#hello').evaluate((el) => getComputedStyle(el).fontFamily), /^Lora/)
  assert(await p.evaluate(() => document.fonts.check('500 32px Lora', 'привет')))
  assert.equal(await p.locator('[data-do=inbox]').count(), 0)
  await tap('maptab')
  await p.setViewportSize({ width: 1366, height: 840 })
  await p.reload({ waitUntil: 'domcontentloaded' })
  await p.locator('.pin[data-id=koto]').waitFor()
  await p.locator('.pin[data-id=koto]').click()
  await p.locator('.pin[data-id=remy]').click()
  await ok('.detailbody')
  await tap('back')
  await tap('home')
  await tap('layers')
  await tap('view:low')
  assert.deepEqual(errors, [])
  console.log(
    'Passed: fonts, map, 8 museums, city, goals, filters, empty state, search, favourites, feedback, share preview, deletion, clustering and layers.',
  )
  await b.close()
})().catch((err) => {
  console.error(err)
  process.exit(1)
})

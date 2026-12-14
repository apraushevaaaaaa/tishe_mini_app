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
  await tap('close')
  await cmd('open:pena').waitFor({ state: 'visible' })
  await count(17)
  await p.waitForFunction(() => document.querySelector('.basemap')?.width > 100)
  await p.evaluate(() => document.fonts.ready)
  assert.equal(
    await p.evaluate(
      () => document.fonts.check('16px Manrope', 'Москва') && document.fonts.check('600 30px Nunito', 'тише'),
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
  await tap('cat:2')
  await count(8)
  await tap('open:pushkin')
  await ok('.detailbody .source')
  assert.match(await p.locator('.summary').innerText(), /3, 6 или 10/)
  await tap('back')
  await tap('cat:0')
  await p.locator('#query').fill('Пена')
  await count(1)
  await tap('heart:pena')
  await tap('favs')
  await count(1)
  await tap('favs')
  await tap('open:pena')
  await tap('plan:pena')
  await p.locator('button[data-do^="day:"]').nth(1).click()
  await p.locator('#time').fill('19:15')
  await p.locator('#myzone').fill('Столик у окна')
  await p.locator('#remind').check()
  await tap('savevisit:pena:')
  await p.locator('.ticket').waitFor()
  assert.match(await p.locator('.ticket').innerText(), /Столик у окна/)
  await p.locator('button[data-do^="invite:"]').click()
  assert((await p.locator('#invite').innerText()).includes('19:15'))
  await tap('close')
  await tap('back')
  await p.reload({ waitUntil: 'domcontentloaded' })
  await tap('profile')
  await tap('inbox')
  await p.locator('button[data-do^="visit:"]').click()
  await p.locator('button[data-do^="toggle:"]').click()
  await p.getByText('Напоминание выключено').waitFor()
  await p.locator('dialog button[data-do^="feedback:"]').click()
  await text('Помогла ли тебе эта информация принять решение о посещении места?').waitFor()
  await text('Да, ожидания совпали с реальностью').waitFor()
  await text('Нет, информации недостаточно').click()
  await text('Спасибо за ответ!').waitFor()
  await tap('close')
  await tap('add')
  await p.locator('#place').fill('Проверка <пример>')
  await p.locator('#location').fill('Москва, Условная, 1')
  await tap('nextpage')
  for (const name of [
    'kind',
    'recency',
    'period',
    'noise',
    'light',
    'flicker',
    'crowd',
    'smell',
    'quiet',
    'permission',
  ]) {
    await p
      .locator('input[name="' + name + '"]')
      .first()
      .check()
    if (['period', 'noise', 'flicker', 'smell', 'quiet'].includes(name)) await tap('nextpage')
    if (name === 'quiet') await tap('nextpage')
  }
  await tap('sendplace')
  await tap('favsnew')
  await count(2)
  assert((await p.locator('#results').innerText()).includes('Проверка <пример>'))
  await tap('favs')
  await tap('info')
  await tap('privacy')
  await tap('wipe')
  await tap('erase')
  await p.waitForLoadState('domcontentloaded')
  await p.waitForTimeout(650)
  await tap('close')
  await tap('profile')
  await tap('inbox')
  await text('Пока нет встреч').waitFor()
  await tap('close')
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
  await tap('date')
  await p.locator('button[data-do^="day:"]').nth(1).click()
  await tap('setdate')
  assert.deepEqual(errors, [])
  console.log(
    'Passed: fonts, map, 8 museums, city, goals, filters, empty state, search, favourites, meeting, reminder, feedback, share preview, consent, suggestion, deletion, clustering and layers.',
  )
  await b.close()
})().catch((err) => {
  console.error(err)
  process.exit(1)
})

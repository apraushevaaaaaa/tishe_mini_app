// Run against an isolated preview with Playwright available.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const guides = require('../src/guides.json')
const base = process.env.TEST_APP || 'http://127.0.0.1:3000/'
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.setDefaultTimeout(16000)
  const cmd = (x) => p.locator('[data-do="' + x + '"]:visible').last()
  const tap = (x) => cmd(x).click()
  await p.goto(base, { waitUntil: 'domcontentloaded' })
  await p.locator('.introBody').waitFor()
  await p.evaluate(() => document.fonts.ready)
  assert.equal(await p.locator('.interest').count(), 8)
  assert.equal(await p.locator('.interest[aria-pressed=true]').count(), 0)
  for (const [goal, n] of Object.entries({
    eat: 4,
    walk: 2,
    art: 8,
    study: 3,
    rest: 6,
    together: 13,
    inclusive: 8,
    talk: 2,
  })) {
    const btn = cmd('setgoal:' + goal)
    await btn.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await btn.click()
    assert.equal(await btn.getAttribute('aria-pressed'), 'true')
    assert.equal(await p.locator('.interest[aria-pressed=true]').count(), 1)
    assert.match(await cmd('confirmgoal').textContent(), new RegExp('Показать ' + n + ' мест'))
    if (goal !== 'talk') await btn.click()
  }
  await tap('confirmgoal')
  assert.deepEqual(await p.locator('article').evaluateAll((a) => a.map((e) => e.dataset.place)), [
    'pena',
    'koto',
  ])
  await p.waitForTimeout(300)
  for (const id of ['pena', 'koto']) {
    assert(
      await p.locator('.pin[data-id=' + id + ']').evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
      id + ' must be tappable',
    )
  }
  assert.equal(await p.locator('#legend, [data-do=noiseview]').count(), 0)
  await p.reload({ waitUntil: 'domcontentloaded' })
  await cmd('goal').waitFor()
  assert.equal(await p.locator('.introBody').count(), 0)
  assert.equal(await p.locator('.card').count(), 2)
  await tap('profile')
  await tap('goal')
  assert.equal(await cmd('setgoal:talk').getAttribute('aria-pressed'), 'true')
  await tap('setgoal:talk')
  await tap('setgoal:art')
  await tap('confirmgoal')
  assert.equal(await p.locator('.card').count(), 8)
  let links = 0
  for (const [id, entries] of Object.entries(guides)) {
    await tap('open:' + id)
    await p.locator('.visit-guide .source').first().scrollIntoViewIfNeeded()
    assert.equal(await p.locator('#guideTitle').textContent(), 'Подготовиться к визиту')
    const dest = await p
      .locator('.visit-guide a')
      .evaluateAll((a) => a.map((l) => [l.getAttribute('href'), l.target]))
    assert.deepEqual(
      dest,
      entries.map(([, link]) => [link, '_blank']),
    )
    assert(entries[0][1].startsWith('https://') && !entries[0][1].endsWith('.pdf'))
    assert(
      await p
        .locator('.visit-guide .source')
        .first()
        .evaluate((e) => {
          let r = e.getBoundingClientRect()
          return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }),
      id + ' link',
    )
    links += entries.length
    await tap('back')
  }
  await tap('profile')
  await tap('layers')
  await p.locator('#hideImages').check()
  await tap('close')
  await tap('maptab')
  assert.equal(await p.locator('.photo').count(), 0)
  await tap('open:ges2')
  assert.equal(await p.locator('.cover').count(), 0)
  await tap('onmap')
  assert.equal(await p.locator('#root').getAttribute('data-size'), 'mid')
  await tap('back')
  await tap('goal')
  await p.locator('.where select').selectOption({ label: 'Томск' })
  assert.match(await p.locator('#goalHelp').textContent(), /Мест пока нет/)
  await tap('confirmgoal')
  assert.match(await p.locator('#brandrow').textContent(), /Томск/)
  await p.evaluate(() => localStorage.clear())
  await p.goto(base + '?place=pushkin', { waitUntil: 'domcontentloaded' })
  await p.locator('#guideTitle').waitFor()
  assert.equal(await p.locator('dialog[open]').count(), 0)
  await p.goto(base + '?onboarding=1', { waitUntil: 'domcontentloaded' })
  await tap('close')
  await p.reload({ waitUntil: 'domcontentloaded' })
  await cmd('goal').waitFor()
  assert.equal(await p.locator('dialog[open]').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Passed 8 goals, map, session preferences, optional photos, skip, city, deep links, ' +
      links +
      ' guide links at 8 locations.',
  )
  await b.close()
})().catch((err) => {
  console.error(err)
  process.exit(1)
})

const { chromium } = require('playwright')

const assert = require('node:assert/strict')
;(async () => {
  let browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  let p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    bypassCSP: true,
    reducedMotion: 'reduce',
    colorScheme: process.env.DARK ? 'dark' : 'light',
  })
  p.setDefaultTimeout(20000)
  p.on('pageerror', (err) => console.log('error', err))
  const act = async (cmd) =>
    await p
      .locator('[data-do="' + cmd + '"]:visible')
      .first()
      .click()

  await p.goto(process.env.TEST_APP || 'http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded' })
  await p.waitForSelector('.introFoot')
  await p.evaluate(() => document.fonts.ready)
  await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
  async function audit(n) {
    const data = await p.evaluate(async () => {
      const results = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      })
      const targets = Array.from(
        document.querySelector('dialog[open]')
          ? document.querySelectorAll('dialog :is(button,input,textarea,select,a)')
          : document.querySelectorAll('button,input,textarea,select,a'),
      )
        .map((e) => {
          const bb = (e.closest('label') || e).getBoundingClientRect()
          return [e.dataset.do || e.id || e.className || e.tagName, bb.width.toFixed(1), bb.height.toFixed(1)]
        })
        .filter(([, w, h]) => w > 0 && h > 0 && (w < 44 || h < 44))
      return {
        issues: results.violations.map((v) => [
          v.id,
          v.nodes.length,
          v.nodes.slice(0, 3).map((q) => [q.target, q.failureSummary.slice(0, 225)]),
        ]),
        partial: results.incomplete
          .filter((t) => t.id === 'color-contrast')
          .flatMap((v) => v.nodes.map((n) => n.target[0]).slice(0, 8)),
        targets: targets.slice(0, 8),
      }
    })
    console.log(n, JSON.stringify(data))
    assert.deepEqual(data.issues, [], n + ' axe')
    assert.deepEqual(data.targets, [], n + ' target sizes')
  }

  await audit('intro')
  await act('setgoal:talk')

  await audit('selected')
  await act('confirmgoal')

  await audit('map:talk')
  await act('home')

  await audit('map')
  assert.equal(
    await p
      .locator('.photo img')
      .first()
      .evaluate((e) => getComputedStyle(e).filter),
    'none',
  )
  await act('profile')
  await audit('profile')
  await act('appearance')
  await audit('appearance')
  await act('close')
  await act('maptab')
  await act('filters')
  await act('filter:noise:0')

  await audit('filters')
  await act('close')
  await act('cat:2')
  await act('open:pushkin')

  await act('credit:pushkin')
  await audit('photo')
  assert.equal(await p.locator('.bigphoto').evaluate((e) => getComputedStyle(e).filter), 'none')
  await act('close')
  assert.equal(await p.locator('.cover img').evaluate((e) => getComputedStyle(e).filter), 'none')
  await p.locator('#guideTitle').waitFor()
  await p.waitForTimeout(100)
  await p.locator('.visit-guide').scrollIntoViewIfNeeded()

  await audit('guide')
  await act('add:pushkin')
  await act('feedback:at_pushkin')
  await audit('feedback')
  await act('close')
  await audit('sensory')
  await act('back')
  await act('add')
  await audit('add')
  await act('close')
  await act('city')
  await audit('city')
  await act('close')
  await act('sort')
  await audit('sort')
  await act('close')
  await act('layers')
  await audit('layers')
  await act('close')
  await act('info')
  await audit('info')
  await act('close')
  await act('home')
  await p.setViewportSize({ width: 1280, height: 800 })
  await p.waitForTimeout(600)

  await audit('desktop')
  await act('open:ges2')
  await p.locator('.visit-guide').scrollIntoViewIfNeeded()

  await audit('desktop:guide')
  await browser.close()
})().catch((err) => {
  console.error(err)
  process.exit(1)
})

const { chromium } = require('playwright')
const assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  try {
    const p = await b.newPage({
      viewport: { width: 393, height: 852 },
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(16000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const tap = (k) =>
      p
        .locator('[data-do="' + k + '"]:visible')
        .last()
        .click()
    const url = process.env.TEST_APP || 'http://127.0.0.1:3000/'
    await p.goto(url)
    await tap('close')
    const state = () => p.getAttribute('#root', 'data-size')
    const scheme = () => p.getAttribute('html', 'data-theme')
    const pinPosition = () =>
      p
        .locator('.pin')
        .evaluateAll((nodes) =>
          nodes.map((el) => [
            el.dataset.id,
            ...['x', 'y'].map((k) => Math.round(el.getBoundingClientRect()[k])),
          ]),
        )
    await tap('heart:pena')
    await tap('size')
    assert.equal(await state(), 'full')
    const scroll = () => p.locator('#results').evaluate((el) => el.scrollTop)
    await p.locator('#results').evaluate((el) => (el.scrollTop = 278))
    const top = await scroll()
    assert(top > 150)
    const before = await pinPosition()
    await tap('profile')
    assert.equal(await p.locator('#modal[open],#stage:visible,#handle:visible,[data-do="mine"]').count(), 0)
    assert.equal(await p.innerText('#hello'), 'Привет!')
    assert.equal(await p.innerText('.savedHero b'), '1')
    await tap('appearance')
    await tap('theme:dark')
    assert.equal(await scheme(), 'dark')
    await tap('maptab')
    assert.equal(await state(), 'full')
    assert.equal(await scroll(), top)
    await p.waitForTimeout(300)
    assert.deepEqual(await pinPosition(), before)
    await tap('profile')
    await tap('favsnew')
    assert.equal(await p.locator('#results .card').count(), 1)
    await tap('heart:pena')
    assert.equal(await p.locator('#results .card').count(), 0)
    await tap('maptab')
    await p.reload()
    assert.equal(await scheme(), 'dark')
    await tap('profile')
    assert.equal(await p.innerText('.savedHero b'), '0')
    await tap('appearance')
    await tap('theme:light')
    await p.emulateMedia({ colorScheme: 'dark' })
    assert.equal(await scheme(), 'light')
    await tap('appearance')
    await tap('theme:system')
    assert.equal(await scheme(), 'dark')
    await p.emulateMedia({ colorScheme: 'light' })
    await p.waitForFunction(() => document.documentElement.dataset.theme === 'light')
    await tap('maptab')
    const check = async (label) => {
      const overflow = await p.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            'html,#panel,#results,#finder,#profile,.detailbody,dialog[open],.dialogbody,.profile-content,.settings,.environment,.searchline',
          ),
        )
          .filter((e) => e.clientWidth > 0 && e.scrollWidth - e.clientWidth > 1)
          .map((e) => [e.id || e.className, e.scrollWidth - e.clientWidth]),
      )
      assert.deepEqual(overflow, [], label)
    }
    for (const [w, h] of [
      [320, 568],
      [375, 667],
      [430, 932],
      [700, 362],
      [920, 720],
    ]) {
      await p.setViewportSize({ width: w, height: h })
      for (const size of [100, 135]) {
        const label = w + ' px ' + size + '%'
        await p.evaluate((s) => (document.documentElement.style.fontSize = s + '%'), size)
        await p.waitForTimeout(150)
        await check('map ' + label)
        await tap('profile')
        await check('profile ' + label)
        await tap('maptab')
        if (w <= 760 && (await state()) !== 'full') await tap('size')
        await tap('open:bun')
        await check('details ' + label)
        await tap('add:bun')
        await check('review ' + label)
        await tap('close')
        await tap('back')
      }
    }
    assert.deepEqual(errors, [])
    console.log(
      'Passed theme persistence, system theme, profile, favorites, scroll, map position, 5 sizes at 100% and 135%',
    )
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exit(1)
})

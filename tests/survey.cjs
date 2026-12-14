const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const form = require('../survey.json')
const start = process.env.TEST_APP || 'http://127.0.0.1:3000/'
const url = new URL(start)
url.searchParams.set('add', '1')
const standalone = start.endsWith('.html')
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const p = await b.newPage({
    viewport: { width: Number(process.env.WIDTH || 390), height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    bypassCSP: true,
  })
  p.setDefaultTimeout(7500)
  const cmd = (x) =>
    p
      .locator('dialog [data-do="' + x + '"]')
      .first()
      .click()
  const field = (k) => p.locator('input[name="' + k + '"]')
  const errors = []
  const submissions = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('request', (req) => {
    if (req.url().endsWith('/api/suggest')) submissions.push(req.postDataJSON())
    if (req.url().includes('docs.google.com')) errors.push(req.url())
  })
  await p.goto(url.href, { waitUntil: 'domcontentloaded' })
  await p.locator('#place').waitFor()
  await p.evaluate(() => document.fonts.ready)
  assert.equal(await p.locator('.formLink').getAttribute('href'), form.url)
  await cmd('nextpage')
  assert(await p.locator('.issue').first().innerText())
  const picture = async (n) => {
    if (process.env.PICS) await p.screenshot({ path: process.env.PICS + '/add' + n + '.png' })
  }
  await picture('error')
  for (let i = 0; i < 8; i++) {
    const keys = form.steps[i].keys
    if (i === 2) {
      await cmd('prevpage')
      assert(await field('kind').last().isChecked())
      assert.equal(await field('kindOther').inputValue(), 'Книжное кафе')
      await cmd('nextpage')
      await cmd('close')
      await p.reload({ waitUntil: 'domcontentloaded' })
      await p.locator('[name="noise"]').first().waitFor()
    }
    if (i === 0) await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    if (i === 2) await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    await picture(i)
    const audit = await p.evaluate(async () => {
      const violations = (
        await axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
        })
      ).violations
      const box = document.querySelector('.dialogbody')
      return [
        violations.map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)]),
        box.scrollWidth > box.clientWidth + 1,
      ]
    })
    console.log(i + 1, keys, JSON.stringify(audit))
    assert.deepEqual(audit, [[], false])
    for (const k of keys) {
      const q = form.questions[k]
      assert.equal(await p.locator('#title-' + k).innerText(), q.title)
      if (q.options) {
        assert.deepEqual(await field(k).evaluateAll((els) => els.map((e) => e.value)), q.options)
        if (k === 'permission') {
          await cmd('sendplace')
          assert.equal(submissions.length, 0)
          assert(await p.locator('[data-key=permission] .issue').innerText())
        }
        if (q.other && ['kind', 'sounds', 'aids'].includes(k)) {
          await field(k).last().check()
          if (k === 'kind') {
            await cmd('nextpage')
            assert(await p.locator('[data-key=kind] .issue').innerText())
          }
          await field(k + 'Other').fill(k === 'kind' ? 'Книжное кафе' : 'Наблюдение')
          if (q.type === 'checkbox') await field(k).first().check()
        } else if (k === 'comfort') {
          await field(k).last().check()
          await p.locator('[data-reset=comfort]').click()
          assert(!(await field(k).last().isChecked()))
          await field(k).nth(3).check()
        } else
          await field(k)
            .nth(k === 'permission' ? 1 : 0)
            .check()
      } else {
        await p
          .locator('#' + k)
          .fill(
            {
              place: 'Тест <наблюдение>',
              location: 'Москва, пример',
              note: 'Только для исследования',
              odorDetails: 'Пример',
            }[k],
          )
      }
    }
    if (i < 7) await cmd('nextpage')
  }
  await cmd('sendplace')
  await p.locator('[data-screen=thanks]').waitFor()
  assert.match(await p.locator('dialog').innerText(), /На карте они не появятся/)
  if (!standalone) {
    assert.equal(submissions.length, 1)
    assert.equal(submissions[0].answers.comfort, '4')
    assert.equal(submissions[0].answers.sounds.length, 2)
    assert.equal(
      await p.evaluate(async () => {
        let me = await fetch('api/me', { headers: { 'X-Session-Key': JSON.parse(localStorage['tishe:token']) } })
        return (await me.json()).submissions.length
      }),
      0,
    )
    await p.evaluate(() =>
      fetch('api/me', { method: 'DELETE', headers: { 'X-Session-Key': JSON.parse(localStorage['tishe:token']) } }),
    )
  } else assert.equal(submissions.length, 0)
  await cmd('close')
  await p.locator('#foot [data-do=add]').click()
  assert.equal(await p.locator('#place').inputValue(), '')
  await p.locator('#place').fill('Черновик')
  await cmd('dropdraft')
  await cmd('cleardraft')
  assert.equal(await p.locator('#place').inputValue(), '')
  await picture('first')
  assert.deepEqual(errors, [])
  await b.close()
  console.log('Form, validation, draft, clearing and private answers passed.')
})().catch((err) => {
  console.error(err)
  process.exit(1)
})

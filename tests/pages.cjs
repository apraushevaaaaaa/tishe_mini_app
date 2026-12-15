const { chromium } = require('playwright'),
  assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
;(async () => {
  let b
  const server = spawn(
    'python3',
    [
      '-c',
      "from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler;import os;os.chdir('docs');s=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler);print(s.server_port,flush=True);s.serve_forever()",
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  )
  try {
    const [port] = await once(server.stdout, 'data')
    const url = 'http://127.0.0.1:' + port.toString().trim() + '/'

    b = await chromium.launch({
      executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
      args: ['--no-sandbox'],
    })
    let p = await b.newPage({
      viewport: { width: 393, height: 852 },
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
    })
    const errors = []
    p.setDefaultTimeout(20000)
    p.setDefaultNavigationTimeout(45000)
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('request', (r) => {
      if (r.url().includes('/api/')) errors.push(r.url())
    })
    const act = (k) =>
      p
        .locator('[data-do="' + k + '"]:visible')
        .last()
        .click()
    await p.goto(url + '?add=1')
    await p.fill('#name', 'Пена')
    await act('survey:choose:pena')
    await p.check('#confirmPoint')
    for (const field of ['noise', 'light', 'crowd', 'conditions']) {
      await act('nextpage')
      await p
        .locator('input[name="' + field + '"]')
        .first()
        .check()
    }
    await act('nextpage')
    assert.equal(await p.locator('[data-do=sendplace]').count(), 0)
    await act('survey:draft')
    assert.match(await p.locator('dialog').innerText(), /Публикации не было/)
    await p.reload()
    assert.equal(await p.locator('.progress span').textContent(), 'Вопрос 5 из 5')
    await act('close')
    await p.goto(url + '?onboarding=1')
    await act('close')
    await p.evaluate(() => document.fonts.ready)
    for (let width of [320, 340, 360, 375, 390, 393, 420, 760, 761, 812, 900, 1179, 1181, 1211, 1280]) {
      await p.setViewportSize({ width, height: 844 })
      await p.waitForTimeout(100)
      const x = await p.evaluate(() => {
        let e = document.querySelector('#categories')
        return [e.scrollWidth - e.clientWidth, document.documentElement.scrollWidth - window.innerWidth]
      })
      assert(
        x.every((v) => v <= 1),
        'Horizontal overflow at width ' + width + 'px',
      )
    }
    assert.deepEqual(errors, [])
    console.log('Passed Pages draft, local persistence, no API requests')
  } finally {
    server.kill()
    await b?.close()
  }
})()

// WCAG sRGB contrast checks for CSS, markers and canvas labels.
// In addition to rendered page audits, cover controls and surfaces that scanners skip.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const source = ['public/app.css', 'src/map.js', 'public/icon.svg']
  .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))
  .join(' ')
  .toLowerCase()
function luminance(hex) {
  const values = hex
    .match(/../g)
    .map((c) => parseInt(c, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2]
}
function contrast(a, b) {
  const [l, h] = [a, b].map(luminance).sort((a, b) => a - b)
  return (h + 0.05) / (l + 0.05)
}
const text = [
  ['202632', 'edf1fc'],
  ['525a64', 'edf1fc'],
  ['b4caff', '202632'],
  ['f6f7fa', '2a3651'],
  ['c7cfdf', '303b50'],
  ['202632', 'e0e6f5'],
  ['202632', 'ffffff'],
  ['202632', 'f6f7fa'],
  ['202632', 'f1f1f1'],
  ['161616', 'ffffff'],
  ['191919', 'ffffff'],
  ['3d5db5', 'ffffff'],
  ['525a64', 'ffffff'],
  ['444444', 'ffffff'],
  ['3d5db5', 'f6f7fa'],
  ['282828', 'f2f2f2'],
  ['252525', 'ffffff'],
  ['e1e9fa', '1b2331'],
  ['e1e9fa', '244562'],
  ['b4caff', '2a3651'],
  ['525a64', 'dce5fa'],
  ['5d5d5d', 'ffffff'],
  ['6a6a6a', 'f9f9f9'],
  ['333333', 'bdd0d4'],
  ['5e5e5e', 'ffffff'],
  ['585858', 'ffffff'],
  ['6a6a6a', 'ffffff'],
  ['656565', 'ffffff'],
  ['202020', 'ffffff'],
  ['272727', 'ffffff'],
  ['525a64', 'f6f7fa'],
  ['232323', 'ffffff'],
  ['3d5db5', 'ffffff'],
  ['3d5db5', 'f4f4f4'],
  ['3d5db5', 'edf1fc'],
  ['4e4e4e', 'ffffff'],
  ['717171', 'ffffff'],
]
const icons = [
  ['5578d4', 'ffffff'],
  ['83899a', 'ffffff'],
  ['838383', 'ffffff'],
  ['717171', 'fbfbfb'],
  ['717171', 'f6f7fa'],
  ['717171', 'ffffff'],
  ['303030', 'ffffff'],
  ['1a1a1a', 'ffffff'],
  ['222222', 'ffffff'],
  ['212121', 'ffffff'],
  ['3d5db5', 'ffffff'],
  ['464646', 'ffffff'],
  ['3d5db5', 'f1f1f1'],
  ['3d5db5', 'f6f7fa'],
]
function test(pairs, min) {
  const scores = pairs.map(([a, b]) => {
    for (const c of [a, b]) assert(source.includes('#' + c), 'Unknown colour ' + c)
    const score = contrast(a, b)
    assert(score >= min, a + ' on ' + b + ' is ' + score)
    return score
  })
  console.log(pairs.length + ' pairs, minimum ' + Math.min(...scores).toFixed(2) + ':1')
}
test(text, 4.5)
test(icons, 3)
console.log('Accent on white ' + contrast('3d5db5', 'ffffff').toFixed(2) + ':1')

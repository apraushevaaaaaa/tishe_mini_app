import { decode } from './decode.js'
import index from './mapindex.json'
import { ic, esc, symbol, noiseNames } from './ui.js'
const known = new Set(Object.keys(index)),
  cache = new Map()
const DELTA = 256 * 2 ** 14,
  remote = 'https://tiles.openfreemap.org/planet'
let planet
const OSM = 'https://www.openstreetmap.org/copyright'
const roads = {
  rail: 1,
  path: 1.05,
  service: 1.45,
  minor: 3.3,
  tertiary: 5.2,
  secondary: 6.4,
  primary: 7.8,
  trunk: 8.6,
  motorway: 9,
}
const names = [
  [55.7507, 37.6177, 'Кремль', 'land'],
  [55.7674, 37.647, 'БАСМАННЫЙ', 'area'],
  [55.7549, 37.586, 'АРБАТ', 'area'],
  [55.7697, 37.611, 'ТВЕРСКОЙ', 'area'],
  [55.7378, 37.635, 'ЗАМОСКВОРЕЧЬЕ', 'area'],
  [55.731, 37.5848, 'ХАМОВНИКИ', 'area'],
  [55.755, 37.6655, 'Курская', 'metro'],
  [55.7644, 37.6385, 'Чистые пруды', 'metro'],
  [55.7654, 37.6074, 'Пушкинская', 'metro'],
  [55.769, 37.575, 'ПРЕСНЕНСКИЙ', 'area'],
  [55.7385, 37.6562, 'Таганская', 'metro'],
  [55.743, 37.568, 'Киевская', 'metro'],
  [55.776, 37.656, 'Комсомольская', 'metro'],
  [55.7307, 37.611, 'Парк Горького', 'park'],
  [55.765, 37.5998, 'Тверской бул.', 'road', 40],
  [55.735, 37.604, 'Парк культуры', 'metro'],
  [55.76, 37.577, 'Краснопресненская', 'metro'],
  [55.7407, 37.625, 'Третьяковская', 'metro'],
  [55.7552, 37.632, 'Китай-город', 'metro'],
  [55.7522, 37.5986, 'Арбатская', 'metro'],
  [55.7771, 37.5862, 'Белорусская', 'metro'],
  [55.781, 37.6339, 'Проспект Мира', 'metro'],
  [55.745, 37.6801, 'ТАГАНСКИЙ', 'area'],
  [55.722, 37.609, 'ЯКИМАНКА', 'area'],
  [55.751, 37.575, 'Москва-река', 'river', 15],
  [55.746, 37.619, 'Москва-река', 'river', -15],
  [55.7486, 37.633, 'Москва-река', 'river', 24],
  [55.7348, 37.6001, 'Москва-река', 'river', -58],
  [55.7779, 37.5662, 'Ленинградский просп.', 'road', 36],
  [55.7576, 37.6188, 'Театральная', 'metro'],
  [55.7712, 37.6203, 'Цветной бульвар', 'metro'],
  [55.7501, 37.6283, 'Зарядье', 'park'],
  [55.7707, 37.6086, 'Сад Эрмитаж', 'park'],
  [55.7642, 37.5918, 'Патриаршие пруды', 'park'],
  [55.762, 37.577, 'Московский зоопарк', 'park'],
  [55.7794, 37.6559, 'КРАСНОСЕЛЬСКИЙ', 'area'],
  [55.7795, 37.6166, 'МЕЩАНСКИЙ', 'area'],
  [55.7812, 37.6788, 'СОКОЛЬНИКИ', 'area'],
  [55.7085, 37.6277, 'ДАНИЛОВСКИЙ', 'area'],
  [55.81, 37.515, 'СОКОЛ', 'area'],
  [55.79, 37.792, 'ИЗМАЙЛОВО', 'area'],
  [55.71, 37.554, 'ГАГАРИНСКИЙ', 'area'],
  [55.72, 37.676, 'ЮЖНОПОРТОВЫЙ', 'area'],
  [55.812, 37.587, 'САВЁЛОВСКИЙ', 'area'],
  [55.817, 37.64, 'ОСТАНКИНСКИЙ', 'area'],
  [55.805, 37.702, 'Парк Сокольники', 'park'],
  [55.78, 37.71, 'Сокольники', 'metro'],
  [55.769, 37.649, 'Красные Ворота', 'metro'],
  [55.741, 37.657, 'Марксистская', 'metro'],
  [55.72, 37.569, 'Спортивная', 'metro'],
  [55.732, 37.631, 'Павелецкая', 'metro'],
  [55.788, 37.558, 'БЕГОВОЙ', 'area'],
  [55.715, 37.5535, 'Лужники', 'park'],
]
// Web Mercator coordinates use the OpenMapTiles extent of 4096 units.
function paths(data) {
  let item = { labels: data.labels || [] }
  for (let key of ['park', 'landcover', 'water', 'building', ...Object.keys(roads)]) {
    if (!data[key]) continue
    let path = new Path2D()
    for (let group of data[key]) {
      for (let line of roads[key] ? [group] : group) {
        path.moveTo(line[0], line[1])
        for (let i = 2; i < line.length; i += 2) path.lineTo(line[i], line[i + 1])
        if (!roads[key]) path.closePath()
      }
    }
    item[key] = path
  }
  return item
}
const packs = new Map()
async function pack(group) {
  if (window.OFFLINE) {
    const b = Uint8Array.from(atob(window.OFFLINE[group]), (c) => c.charCodeAt(0))
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
  }
  const r = await fetch('atlas/' + group + '.gz')
  if (!r.ok) throw Error('map')
  return r.headers.get('Content-Encoding')
    ? r.json()
    : new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
}
async function tile(x, y, z) {
  let key = (z === 14 ? '' : z + '-') + x + '-' + y
  if (known.has(key)) {
    const group = index[key]
    if (!packs.has(group)) {
      if (packs.size > 25) packs.delete(packs.keys().next().value)
      packs.set(
        group,
        pack(group).catch((e) => {
          packs.delete(group)
          throw e
        }),
      )
    }
    return paths((await packs.get(group))[key])
  }
  if (window.OFFLINE || !navigator.onLine) throw Error('offline')
  planet ??= fetch(remote)
    .then((r) => r.json())
    .then((j) => j.tiles[0])
    .catch(() => null)
  let url = await planet
  if (!url?.startsWith(remote + '/')) throw Error('tiles')
  let res = await fetch(url.replace('{x}', x).replace('{y}', y).replace('{z}', z))
  if (!res.ok) throw Error('map')
  return paths(decode(await res.arrayBuffer(), z))
}
function get(x, y, z) {
  const key = [x, y, z].join('/')
  if (!cache.has(key)) {
    if (cache.size > 165) cache.delete(cache.keys().next().value)
    cache.set(
      key,
      tile(x, y, z).catch(() => {
        cache.delete(key)
        return null
      }),
    )
  }
  return cache.get(key)
}
// Style vector geometry before painting, so photographs and icons keep their own colors.
const night = () => document.documentElement.dataset.theme === 'dark'
const palette = {
  park: '#30463f',
  landcover: '#35433f',
  water: '#244562',
  building: '#333d4e',
  edge: '#202632',
  road: '#525e70',
  path: '#414d5e',
  ground: '#293140',
  halo: '#1b2331',
  text: '#e1e9fa',
}
function renderTile(ctx, t, x, y, width, z) {
  ctx.save()
  ctx.translate(x, y)
  ctx.beginPath()
  ctx.rect(-0.4, -0.4, width + 0.8, width + 0.8)
  ctx.clip()
  const scale = width / 4096
  ctx.scale(scale, scale)
  function fill(key, color) {
    if (!t[key]) return
    ctx.fillStyle = color
    ctx.fill(t[key])
  }
  fill('park', night() ? palette.park : '#d2d2d2')
  fill('landcover', night() ? palette.landcover : '#d6d6d6')
  fill('water', night() ? palette.water : '#bdd0d4')
  if (z >= 12.2)
    fill('building', night() ? palette.building : z < 13.75 ? '#e8e8e8' : z < 14.4 ? '#e6e6e6' : '#e2e2e2')
  ctx.lineJoin = ctx.lineCap = 'round'
  const adjust = Math.min(3, 2 ** ((z - 13.52) * 0.7))
  for (let i = 0; i < 2; i++)
    for (let [k, w] of Object.entries(roads)) {
      if (!t[k] || (z < 13.45 && k === 'path') || (z < 13.9 && k === 'service') || (i === 0 && w < 5)) continue
      ctx.lineWidth = ((w + (i ? 0 : 1.9)) * adjust) / scale
      ctx.strokeStyle = night()
        ? !i
          ? palette.edge
          : w < 5
            ? palette.path
            : palette.road
        : !i
          ? '#dedede'
          : k === 'rail'
            ? '#d2d2d2'
            : k === 'path'
              ? '#f9f9f9'
              : k === 'service'
                ? '#f9f9f9'
                : '#fff'
      ctx.stroke(t[k])
    }
  ctx.restore()
}
const norm = (v) =>
  v
    .replace('улица ', 'ул. ')
    .replace('набережная', 'наб.')
    .replace('переулок', 'пер.')
    .replace('проспект', 'просп.')
    .replace('бульвар', 'бул.')
    .replace('площадь', 'пл.')
export function setupMap(onOpen, onMove, el = document.querySelector('#map')) {
  const picker = el.id !== 'map'
  const map = L.map(el, {
    center: [55.756, 37.619],
    zoom: 13,
    zoomSnap: 0.05,
    zoomDelta: 0.75,
    minZoom: 10,
    maxZoom: 18,
    zoomControl: false,
    attributionControl: false,
    zoomAnimation: false,
    fadeAnimation: false,
    markerZoomAnimation: false,
    inertia: false,
    worldCopyJump: true,
    preferCanvas: true,
  })
  const canvas = L.DomUtil.create('canvas', 'basemap leaflet-zoom-hide', map.getPane('tilePane'))
  const ctx = canvas.getContext('2d')
  const church = new Image()
  church.src = window.CHURCH || 'moscow.svg'
  church.onload = () => {
    if (ready) update()
  }
  const pins = L.layerGroup().addTo(map)
  let ready = false,
    places = [],
    selected,
    location,
    job = 0,
    labels = [],
    minimal = false,
    active = '',
    timer,
    fitMode = false
  const coords = (p) => map.latLngToContainerPoint(p)
  let disposed = false
  const height = () => el.clientHeight
  const width = () => el.clientWidth
  function paintLabels(w, h, pad, tiles) {
    let z = map.getZoom(),
      occupied = labels.map((i) => i.slice()),
      used = []
    ctx.save()
    ctx.translate(pad, pad)
    function label(x, y, name, type, deg = 0) {
      if (x < -80 || y < -40 || x > w + 80 || y > h + 40) return
      const metro = type === 'metro',
        area = type === 'area'
      const font = area
        ? 13
        : type === 'land'
          ? 14
          : metro
            ? 12
            : type === 'minor'
              ? 11.5
              : type === 'road'
                ? 11
                : 12
      ctx.font =
        (area || type === 'land' ? '700' : metro ? '620' : '560') + ' ' + font + 'px Manrope,sans-serif'
      const l = ctx.measureText(name).width + (metro ? 17 : 0),
        angle = (deg * Math.PI) / 180
      const dx = Math.abs((l / 2) * Math.cos(angle)) + 4,
        dy = Math.abs((l / 2) * Math.sin(angle)) + 8
      if (occupied.some(([a, b, c, d]) => Math.abs(a - x) < c + dx + 2 && Math.abs(b - y) < d + dy + 3)) return
      if (used.some(([a, b, s]) => s === name && Math.hypot(a - x, b - y) < 300)) return
      used.push([x, y, name])
      occupied.push([x, y, dx, dy])
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 3.1
      ctx.strokeStyle = night() ? palette.halo : area ? '#f9f9f9' : '#ffffff'
      ctx.fillStyle = night()
        ? palette.text
        : {
            metro: '#5d5d5d',
            area: '#6a6a6a',
            river: '#333333',
            land: '#5e5e5e',
            park: '#585858',
            minor: '#6a6a6a',
          }[type] || '#656565'
      if (type === 'river') {
        ctx.font = '600 12px Manrope'
        ctx.strokeStyle = night() ? palette.water : '#bdd0d4'
      }
      ctx.strokeText(name, metro ? 8 : 0, 0)
      ctx.fillText(name, metro ? 8 : 0, 0)
      if (metro) {
        ctx.translate(-l / 2 + 6, 0)
        ctx.beginPath()
        ctx.arc(0, 0, 6.6, 0, Math.PI * 2)
        ctx.fillStyle = '#fff'
        ctx.fill()
        ctx.lineWidth = 2
        ctx.strokeStyle = '#464646'
        ctx.beginPath()
        ctx.moveTo(-4, 3)
        ctx.lineTo(-2.6, -2.4)
        ctx.lineTo(0, 2)
        ctx.lineTo(2.6, -2.4)
        ctx.lineTo(4, 3)
        ctx.stroke()
      }
      ctx.restore()
    }
    if (z >= 12.1 && z <= 15.6 && church.naturalWidth && !minimal) {
      const p = coords([55.7525, 37.6231]),
        sz = z < 12.7 ? 55 : Math.min(90, 75 * 2 ** ((z - 13) * 0.38))
      if (
        !labels.some(
          ([x, y, a, b]) => Math.abs(p.x - x) < a + sz * 0.35 && Math.abs(p.y - sz * 0.4 - y) < sz * 0.32 + b,
        )
      ) {
        ctx.save()
        ctx.shadowColor = '#3d3d3d33'
        ctx.shadowBlur = 6
        ctx.shadowOffsetY = 3
        ctx.drawImage(church, p.x - sz * 0.5, p.y - sz * 0.86, sz, sz * 0.96)
        ctx.restore()
        occupied.push([p.x, p.y - 0.36 * sz, sz * 0.45, sz * 0.5])
      }
    }
    if (z < 12.1) {
      let a = coords([55.753, 37.62])
      label(a.x, a.y, 'Москва', 'land')
    }
    for (const [a, b, n, t, angle] of names) {
      if (
        (minimal && t !== 'area' && t !== 'river') ||
        (z < 12.3 && t === 'metro') ||
        (z > 14.7 && t === 'area')
      )
        continue
      let pt = coords([a, b])
      label(pt.x, pt.y, t === 'area' ? n.split('').join(' ') : n, t, angle)
    }
    let paths = []
    if (!minimal)
      for (let { t, x, y, size } of tiles) {
        if (!t) continue
        for (let [n, kind, line] of t.labels) {
          if (z < 14 && kind === 'minor') continue
          let l = Math.floor((line.length - 1) / 2) * 2
          let a = line[0],
            b = line[1],
            c = line[l],
            d = line[l + 1]
          let length = (Math.hypot(a - c, b - d) * size) / 4096
          let angle = (Math.atan2(d - b, c - a) * 180) / Math.PI
          n = norm(n)
          if (length < n.length * 5.5) continue
          if (angle > 90) angle -= 180
          if (angle < -90) angle += 180
          paths.push([
            length,
            x - pad + (((a + c) / 2) * size) / 4096,
            y - pad + (((b + d) / 2) * size) / 4096,
            n,
            kind,
            angle,
          ])
        }
      }
    for (let [, x, y, n, k, a] of paths.sort((a, b) => b[0] - a[0]))
      label(x, y, n, k === 'minor' ? 'minor' : 'road', a)
    ctx.restore()
  }
  async function redraw() {
    let id = ++job,
      z = map.getZoom(),
      pad = 38,
      w = width(),
      h = height()
    if (!h || !w || !ready) return
    let edge = map.getPixelBounds().min.subtract([pad, pad]),
      left = map.containerPointToLayerPoint([-pad, -pad])
    const base = z >= 12.15 ? 14 : 12,
      size = 256 * 2 ** (z - base),
      jobs = [],
      sent = new Set()
    for (let i = Math.floor(edge.x / size); i < (edge.x + w + 2 * pad) / size; i++) {
      for (let j = Math.floor(edge.y / size); j < (edge.y + h + 2 * pad) / size; j++) {
        let ix = i,
          iy = j,
          lvl = base,
          s = size
        if (lvl === 14 && !known.has(i + '-' + j)) {
          ix = i >> 2
          iy = j >> 2
          lvl = 12
          s = size * 4
          if (z >= 14.15 && !window.OFFLINE && !known.has('12-' + ix + '-' + iy)) {
            ix = i
            iy = j
            lvl = 14
            s = size
          }
        }
        let key = ix + '/' + iy + '/' + lvl
        if (sent.has(key)) continue
        sent.add(key)
        jobs.push({ x: ix * s - edge.x, y: iy * s - edge.y, size: s, lvl, read: get(ix, iy, lvl) })
      }
    }
    const ratio = Math.min(2, Math.max(1.3, window.devicePixelRatio || 1))
    let scheduled = false,
      first = true
    function draw() {
      if (id !== job) return
      scheduled = false
      if (first) {
        canvas.width = (w + pad * 2) * ratio
        canvas.height = (h + pad * 2) * ratio
        canvas.style.width = w + 2 * pad + 'px'
        canvas.style.height = h + 2 * pad + 'px'
        L.DomUtil.setPosition(canvas, left)
        ctx.scale(ratio, ratio)
        first = false
      }
      ctx.fillStyle = night() ? palette.ground : '#efefef'
      ctx.fillRect(0, 0, w + pad * 2, h + pad * 2)
      for (let { t, x, y, size, lvl } of jobs)
        if (t) {
          if (lvl !== base) {
            renderTile(ctx, t, x, y, size, z)
            continue
          }
          ctx.fillStyle = night() ? palette.ground : '#efefef'
          ctx.fillRect(x, y, size, size)
          renderTile(ctx, t, x, y, size, z)
        }
      paintLabels(w, h, pad, jobs)
    }
    jobs.sort((a, b) => a.lvl - b.lvl)
    const all = jobs.map(async (j) => {
      j.t = await j.read
    })
    const partial = setTimeout(() => {
      if (id === job && jobs.some((j) => j.t)) draw()
    }, 450)
    await Promise.all(all)
    clearTimeout(partial)
    if (id === job) {
      if (!scheduled) draw()
      if (picker) {
        const error = el.parentElement?.querySelector('.unmapped')
        if (error) error.hidden = jobs.some((j) => j.t)
      } else document.querySelector('#mapOffline').hidden = jobs.some((j) => j.t)
    }
  }
  function updatePins() {
    pins.clearLayers()
    labels = []
    let z = map.getZoom(),
      boxes = [],
      mobile = width() < 540,
      small = mobile || z < 12.4
    const sorted = places
      .filter((p) => p.point)
      .sort((a, b) => Number(b.id === selected) - Number(a.id === selected))
    for (let p of sorted) {
      let pt = coords(p.point)
      if (pt.x < -100 || pt.x > width() + 100 || pt.y < -20 || pt.y > height() + 110) continue
      let overlap = boxes.find((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < (small ? 39 : 45))
      if (overlap && z < 17 && overlap.p.id !== selected) {
        overlap.group.push(p)
        continue
      }
      boxes.push({ x: pt.x, y: pt.y, p, group: [p] })
    }
    for (let b of boxes) {
      const { p, group, x, y } = b,
        focus = p.id === selected
      const caption =
        {
          koto: 'Котофейня',
          ges2: 'ГЭС-2',
          garage: 'Гараж',
          imp: 'Музей импрессионизма',
          pushkin: 'Пушкинский музей',
          gallery: 'Галерея',
          arbat: 'Арбат',
          jewish: 'Еврейский музей',
          zotov: 'Зотов',
          remy: 'Remy Kitchen',
          lib187: 'Библиотека № 187',
        }[p.id] || p.name
      const many = group.length > 1,
        showName = !minimal && (!small || focus || z > 13.65 || p.id === 'arbat' || p.id === 'ges2')
      const dir = boxes.some((q) => q !== b && Math.abs(q.x - x) < 66 && q.y > y && q.y - y < 61)
      const shortName = many && p.id === 'koto' ? 'Кафе у Курской' : caption
      const tip = showName && !dir ? '<span class="pinname">' + esc(shortName) + '</span>' : ''
      labels.push([x, y - 22, 25, 26])
      if (tip) labels.push([x, y + 11, caption.length * 3.7, 10])
      let title = many
        ? group.map((v) => v.name).join(', ') + '. Увеличить'
        : p.name + ' · ' + (p.noiseLabel || noiseNames[p.noise])
      if (many) title = group.length + (tip ? shortName + '. ' : ' места. ') + title
      else if (tip && shortName !== p.name) title = shortName + '. ' + title
      const html =
        '<button data-id="' +
        p.id +
        '" title="' +
        esc(title) +
        '" aria-label="' +
        esc(title) +
        '" class="pin n' +
        p.noise +
        (focus || active === p.id ? ' picked' : '') +
        '">' +
        '<span class="drop">' +
        ic(symbol(p), small ? 19 : 21) +
        '</span>' +
        (many ? '<span class="amount">' + group.length + '</span>' : '') +
        tip +
        '</button>'
      let marker = L.marker(p.point, {
        keyboard: false,
        zIndexOffset: focus ? 1000 : 0,
        icon: L.divIcon({ className: 'marker', html, iconSize: [46, 48], iconAnchor: [23, 48] }),
      }).addTo(pins)
      let button = marker.getElement().querySelector('button')
      L.DomEvent.disableClickPropagation(button)
      button.onclick = () => (many ? fit(group, false, Math.min(18, z + 2.35)) : onOpen(p.id))
    }
    if (location)
      L.marker(location, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'me', iconSize: [20, 20] }),
      }).addTo(pins)
  }
  function update() {
    if (disposed) return
    updatePins()
    clearTimeout(timer)
    timer = setTimeout(redraw, 10)
  }
  map.on('moveend', update).on('dragstart', () => {
    fitMode = false
    onMove()
  })
  map.on('click', () => onMove(true))
  const observer = new ResizeObserver(() => {
    map.invalidateSize({ pan: false })
    update()
  })
  observer.observe(el)
  document.fonts.ready.then(update)
  function fit(list, home = false, zoom = 15) {
    map.invalidateSize({ pan: false, animate: false })
    const rail = document.querySelector('#categories')
    const railBottom = rail?.offsetHeight
      ? Math.max(...[...rail.children].map((c) => c.getBoundingClientRect().bottom))
      : 0
    // The canvas stays the same size while the list moves over it.
    const mobileMap = el.id === 'map' && window.innerWidth <= 760
    const covered = mobileMap
      ? Math.min(
          height() * 0.6,
          parseFloat(document.querySelector('#root').style.getPropertyValue('--mid')) || height() * 0.48,
        )
      : 0
    const available = height() - covered
    const topPadding = Math.min(available * 0.62, (railBottom || 114) + 48)
    let pts = list.filter((p) => p.point).map((p) => p.point)
    if (!pts.length) return
    const side =
      window.innerWidth > 760 ? document.querySelector('#panel').getBoundingClientRect().right + 18 : 0
    const area = width() - side
    if (home && list[0].city === 'Москва') {
      let z = Math.min(
        13.55,
        Math.max(12.35, 12.92 + Math.log2(Math.max(0.68, Math.min(area / 910, available / 765)))),
      )
      if (width() < 540) z = Math.min(12.55, 12.41 + Math.log2(width() / 390))
      const xy = map.project(width() < 540 ? [55.7585, 37.6288] : [55.7594, 37.6178], z)
      map.setView(map.unproject(xy.subtract([side / 2, side ? -9 : -20 - covered / 2]), z), z, {
        animate: false,
      })
    } else
      map.fitBounds(pts, {
        paddingTopLeft: [side + Math.min(74, area * 0.15), topPadding],
        paddingBottomRight: [Math.min(100, area * 0.245), covered + Math.min(105, available * 0.24)],
        animate: false,
        maxZoom: zoom,
      })
    update()
  }
  return {
    map,
    destroy() {
      disposed = true
      job++
      clearTimeout(timer)
      observer.disconnect()
      map.remove()
    },
    fit,
    show(a, id, low) {
      ready = true
      places = a
      selected = id
      minimal = low
      update()
    },
    highlight(id) {
      active = id
      for (let b of el.querySelectorAll('.pin'))
        b.classList.toggle('picked', b.dataset.id === id || b.dataset.id === selected)
    },
    locate(pt) {
      location = pt
      fit([{ point: pt }])
      update()
    },
    refresh() {
      map.invalidateSize({ pan: false })
      update()
    },
    attribution: OSM,
  }
}

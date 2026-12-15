import { setupSheet } from './sheet.js'
import { myAdditions, publishedCatalog, writeToSupabase, followPlaces } from './supabase.js'
import { surveyUI } from './survey.js'
import { sensory, description, secondary, reports } from './environment.js'
import { activities } from './activities.js'
import { setupMap } from './map.js'
import { ic, esc, catnames, caticons, cat, noiseNames, question, answers, wave } from './ui.js'
import { image, placeholder, gallery, photosFor, uploadForm, uploadPhoto } from './photos.js'
import guides from './guides.json'
import destinations from './destinations.json'
const $ = (s) => document.querySelector(s),
  root = $('#root'),
  modal = $('#modal'),
  q = $('#query'),
  panel = $('#panel')
const mobile = () => window.matchMedia('(max-width:760px)').matches
const saved = (key, def) => {
  try {
    return JSON.parse(localStorage.getItem('tishe:' + key)) ?? def
  } catch {
    return def
  }
}
const save = (key, data) => {
  try {
    localStorage.setItem('tishe:' + key, JSON.stringify(data))
  } catch {}
}
const tg = window.Telegram?.WebApp,
  telegram = !!tg?.initData,
  standalone = !!window.OFFLINE
// The hosted Pages build uses Supabase. Preserve the portable offline file and Python deployments.
const cloud = standalone && location.hostname === 'apraushevaaaaaa.github.io'
const canPost = cloud && telegram
const demo = { places: window.CATALOG }
let catalogVersion = 0,
  refreshing = false,
  reloadAgain = false
async function syncCatalog() {
  if (refreshing || loading) {
    reloadAgain = true
    return
  }
  refreshing = true
  const version = ++catalogVersion
  try {
    const next = await publishedCatalog()
    if (version !== catalogVersion) return
    if (loading) {
      reloadAgain = true
      return
    }
    const prior = focusId && find(focusId)
    loadCatalog(next)
    if (focusId && !find(focusId)) leavePlace(false)
    if (focusId && prior && JSON.stringify(prior) !== JSON.stringify(find(focusId))) {
      if (modal.open) pendingDetail = true
      else {
        const offset = $('.detailbody').scrollTop
        openPlace(focusId, false)
        $('.detailbody').scrollTop = offset
      }
    }
    updateList(false, true)
    if (modal.dataset.screen === 'onboarding' && modal.open) refreshGoal()
    if (personal && !modal.open) {
      profile.querySelector('.savedHero b').textContent = String(fav.filter(find).length)
    }
  } catch {
    /* A transient outage must not replace the live list with an empty map. */
  } finally {
    refreshing = false
    if (reloadAgain && !loading) {
      reloadAgain = false
      void syncCatalog()
    }
  }
}
const token =
  saved('token', '') ||
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')
save('token', token)
// Local preference namespace only. The API verifies signed initData independently.
const owner = telegram ? 'tg' + (tg.initDataUnsafe?.user?.id || '') : standalone ? 'offline' : 'browser'
const read = (k, d) => saved(owner + k, d),
  put = (k, d) => save(owner + k, d)
let config = {},
  places = [],
  fav = read('fav', []),
  hidePictures = read('hidePictures', false),
  low = read('low', false)
const pref = read('settings', {})
let city = pref.city || 'Москва',
  category = 0,
  filters = {},
  goalIds = [],
  sort = 'best'
let pendingDetail = false,
  previousView = 'mid',
  focusId = '',
  current = [],
  lastY = 0,
  myPos,
  view = 'mid',
  draft = {},
  toaster,
  geoWatch = 0
let showFav = false,
  loading = false
const find = (id) => places.find((p) => p.id === id)
const cityList = () => [...new Set(places.filter((p) => !p.personal).map((p) => p.city))]
const textMatch = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]/g, '')
const action = (name, body, cls = '', attrs = '') =>
  '<button type="button" class="' + cls + '" data-do="' + esc(name) + '" ' + attrs + '>' + body + '</button>'
const iconBtn = (cmd, label, i, s = 22, cls = '') =>
  action(cmd, ic(i, s), 'iconbtn ' + cls, 'aria-label="' + esc(label) + '" title="' + esc(label) + '"')
const closeBtn = () => iconBtn('close', 'Закрыть', 'X', 22, 'pale')
const chevron = ic('ChevronDown', 16)
const count = (n, a = 'место', b = 'места', c = 'мест') =>
  n + ' ' + (n % 100 >= 11 && n % 100 <= 14 ? c : n % 10 === 1 ? a : [2, 3, 4].includes(n % 10) ? b : c)
function persist() {
  put('settings', { ...pref, city })
  saveVisit()
  put('fav', fav)
  put('low', low)
  put('hidePictures', hidePictures)
}
function notice(msg, delay = 3300) {
  const t = $('#toast')
  clearTimeout(toaster)
  t.hidden = false
  t.textContent = msg
  toaster = setTimeout(() => (t.hidden = true), delay)
}
document.addEventListener(
  'error',
  (event) => {
    const img = event.target
    if (!img.matches?.('img[data-photo]')) return
    const place = find(img.dataset.photo)
    if (!place) return
    if (place.photos?.length === 1) img.closest('.cover')?.querySelector('.imglabel')?.remove()
    img.outerHTML = placeholder(place)
  },
  true,
)
async function request(path, data, method) {
  if (cloud) {
    if (path === 'catalog') return publishedCatalog()
    if (path === 'report') return writeToSupabase(tg?.initData, data)
    if (path === 'me' && method === 'DELETE') return writeToSupabase(tg?.initData, null, true)
    throw Error('Действие недоступно.')
  }
  if (standalone) return demo
  const response = await fetch('api/' + path, {
    method: method || (data ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      'X-Telegram-Init-Data': tg?.initData || '',
      'X-Session-Key': token,
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  const j = await response.json().catch(() => ({}))
  if (!response.ok) throw Error(j.error || 'Не удалось сохранить. Проверьте соединение и повторите.')
  return j
}
function adaptTG() {
  if (!telegram) return
  // Telegram may reuse a WebView with a new launch fragment. The SDK reads it
  // once at load time. Merely returning from the background is not a launch.
  window.addEventListener('hashchange', () => {
    const data = new URLSearchParams(location.hash.slice(1)).get('tgWebAppData')
    if (data && data !== tg.initData) location.reload()
  })
  tg.ready()
  tg.expand()
  if (tg.isVersionAtLeast('6.1')) {
    tg.BackButton.onClick(back)
  }
  if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes()
  function viewport() {
    for (const [prop, side] of [
      ['--top', 'top'],
      ['--safe', 'bottom'],
    ]) {
      const inset = (tg.contentSafeAreaInset?.[side] || 0) + (tg.safeAreaInset?.[side] || 0)
      document.documentElement.style.setProperty(
        prop,
        'max(env(safe-area-inset-' + side + ', 0px), ' + inset + 'px)',
      )
    }
    const h = tg.viewportStableHeight || innerHeight
    const visual = window.visualViewport
    const height = visual?.scale === 1 ? Math.min(h, visual.height) : h
    root.style.height = height + 'px'
    document.documentElement.style.setProperty('--viewport', height + 'px')
  }
  window.visualViewport?.addEventListener('resize', viewport)
  tg.onEvent('viewportChanged', viewport)
  tg.onEvent('safeAreaChanged', viewport)
  tg.onEvent('contentSafeAreaChanged', viewport)
  viewport()
}
function tgBack() {
  if (telegram && tg.isVersionAtLeast('6.1'))
    modal.open || personal || focusId || showFav || view === 'full'
      ? tg.BackButton.show()
      : tg.BackButton.hide()
}
const cart = setupMap(openPlace, (tap) => {
  if (personal) return
  if (tap && focusId) leavePlace()
  else if (!focusId && mobile() && view !== 'mini') setHeight('mini')
  q.blur()
})
const goals = {
  talk: ['Спокойно поговорить', 'MessageCircle', 'Поговорить'],
  eat: ['Поесть или выпить кофе', 'Coffee', 'Поесть'],
  walk: ['Погулять', 'Trees', 'Прогулка'],
  art: ['Посетить выставку или музей', 'Landmark', 'В музей'],
  study: ['Поработать или поучиться', 'BookOpen', 'Поработать'],
  rest: ['Отдохнуть', 'Headphones', 'Отдохнуть'],
  together: ['Провести время с близкими', 'UsersRound', 'С близкими'],
  inclusive: ['Посетить инклюзивное пространство', 'Accessibility', 'Инклюзия'],
}
let intent = [],
  destination = ''

// In-memory state survives minimize/activate and BFCache. The tab snapshot is
// only for a restored document, never a new navigation, even in a reused tab.
const visitKey = 'tishe:visit'
let visitId = '',
  introClosed = false
async function restoreVisit() {
  try {
    if (telegram) {
      // Do not store signed launch data or query IDs in preferences.
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tg.initData))
      visitId = Array.from(new Uint8Array(hash)).join('.')
    } else visitId = owner
    const navigation = performance.getEntriesByType('navigation')[0]
    if (!['reload', 'back_forward'].includes(navigation?.type)) return
    const snapshot = JSON.parse(sessionStorage.getItem(visitKey))
    if (snapshot?.id !== visitId || snapshot.city !== city || !snapshot.closed) return
    if (!Array.isArray(snapshot.goals) || !snapshot.filters || typeof snapshot.filters !== 'object') return
    goalIds = [...new Set(snapshot.goals.filter((id) => Object.hasOwn(goals, id)))]
    filters = snapshot.filters
    introClosed = true
  } catch {
    // Storage may be disabled. Normal navigation still works in memory.
  }
}
function saveVisit() {
  if (!visitId) return
  try {
    sessionStorage.setItem(
      visitKey,
      JSON.stringify({ id: visitId, city, goals: goalIds, filters, closed: introClosed }),
    )
  } catch {}
}
function goalLabel(full = false) {
  if (goalIds.length === 1) return goals[goalIds[0]][full ? 0 : 2]
  return goalIds.length ? count(goalIds.length, 'цель', 'цели', 'целей') : full ? 'Выбрать' : 'Цель визита'
}

function chooseGoal(first = false) {
  intent = [...goalIds]
  destination = city
  modal.dataset.screen = 'onboarding'
  modal.dataset.first = String(first)
  modal.oninput = modal.onchange = null
  modal.setAttribute('aria-labelledby', 'modalTitle')
  const logo = '<div class="logo"><img alt="" src="' + (window.LOGO || 'icon.svg') + '"><span>тише</span></div>'
  modal.innerHTML =
    '<div class="scene" aria-hidden="true">' +
    logo +
    '</div>' +
    '<div class="scroll dialogbody welcome"><div class="introBody">' +
    '<div class="welcomeBar">' +
    logo +
    '<label class="where">' +
    ic('MapPin', 17) +
    '<span></span>' +
    chevron +
    '<select aria-label="Город">' +
    cityList()
      .map((c) => '<option ' + (c === city ? 'selected' : '') + '>' + esc(c) + '</option>')
      .join('') +
    '</select></label>' +
    (first ? iconBtn('close', 'Закрыть онбординг', 'X', 22, 'skip') : action('close', 'Отмена', 'skip')) +
    '</div>' +
    '<div class="introTitle"><h2 id="modalTitle" tabindex="-1" autofocus>куда сегодня<br> пойдём?</h2>' +
    (first ? waves : '') +
    '</div>' +
    '<p id="goalHelp" aria-live="polite"></p>' +
    '<div class="interests" role="group" aria-labelledby="modalTitle" aria-describedby="goalHelp">' +
    Object.entries(goals)
      .map(([v, [n]]) =>
        action(
          'setgoal:' + v,
          (activities[v] || ic(goals[v][1], 40)) + '<span>' + n + '</span><i>' + ic('Check', 16) + '</i>',
          'interest ' + v,
          'aria-pressed="false"',
        ),
      )
      .join('') +
    '</div><div class="introFoot">' +
    action('confirmgoal', '', 'primary', 'aria-live="polite"') +
    '</div></div></div>'
  modal.querySelector('select').onchange = (e) => {
    destination = e.target.value
    refreshGoal()
  }
  refreshGoal()
  if (!modal.open) modal.showModal()
  $('#modalTitle').focus({ preventScroll: true })
  modal.querySelector('.welcome').scrollTop = 0
  root.classList.add('welcoming')
  tgBack()
}
function goalResults() {
  const f = destination === city ? filters : {}
  return places.filter((p) => !p.personal && p.city === destination && matchScore(p, f, intent) >= 0)
}
function refreshGoal() {
  const n = goalResults().length
  for (const btn of modal.querySelectorAll('.interest'))
    btn.setAttribute('aria-pressed', String(intent.includes(btn.dataset.do.slice('setgoal:'.length))))
  $('.where span').textContent = destination
  $('#goalHelp').textContent = n
    ? 'Можно выбрать несколько вариантов'
    : 'Можно выбрать несколько вариантов. Мест пока нет. Измените выбор или город.'
  const confirm = modal.querySelector('[data-do="confirmgoal"]')
  confirm.innerHTML =
    '<span>' +
    (n
      ? intent.length || (destination === city && Object.keys(filters).length)
        ? 'Показать ' + count(n)
        : 'Все места на карте'
      : 'Показать · 0 мест') +
    '</span>' +
    ic('ArrowRight', 23)
}
const choices = {
  area: ['Район или метро', []],
  noise: ['Уровень шума', ['Тихо', 'Умеренно', 'Громко', 'По зонам']],
  music: ['Музыка', ['Тихая', 'Тихая или без музыки', 'Слышна', 'Без музыки']],
  people: ['Людность', ['Мало людей', 'Умеренно', 'Многолюдно', 'Тесно']],
  light: [
    'Освещение',
    ['Мягкое', 'Умеренное', 'Дневное', 'Регулируемое', 'Яркое', 'Естественное', 'Приглушённое', 'Мерцающее'],
  ],
}
const checks = {
  quiet: 'Есть место для отдыха от шума',
  flicker: 'Мерцания не заметили',
  smell: 'Без заметных запахов',
  guide: 'Есть рекомендации площадки',
}
function matchesGoal(p, id) {
  switch (id) {
    case 'eat':
      return cat(p) === 1
    case 'walk':
      return ['arbat', 'tsar'].includes(p.id) || ['Парк', 'Улицы', 'Сквер'].includes(p.kind)
    case 'talk':
      return cat(p) === 1 && p.noise === 0 && p.crowd === 'Мало людей' && p.music !== 'Громкая'
    case 'study':
      return p.noise === 0 && [1, 3].includes(cat(p)) && ['Мало людей', 'Умеренно'].includes(p.crowd)
    case 'rest':
      return p.quiet
    case 'art':
      return cat(p) === 2
    case 'together':
      return [1, 2].includes(cat(p)) || matchesGoal(p, 'walk')
    case 'inclusive':
      return Boolean(guides[p.id]?.length)
  }
}

// -1 excludes a place. Each matching goal adds one point after all filters pass.
function matchScore(p, f, ids) {
  // Fill only gaps for matching. Keep the original and the visitor evidence separate in the card.
  const visitor = p.reports?.traits
  const visitorLight = p.community || (visitor && (!p.light || p.light === 'Нет данных'))
  if (visitor)
    p = {
      ...p,
      noise: p.noise == null || p.noise === 4 ? visitor.noise : p.noise,
      crowd: !p.crowd || p.crowd === 'Нет данных' ? visitor.crowd : p.crowd,
      quiet: p.quiet ?? visitor.quiet,
      consistentLight: visitor.consistentLight,
    }
  if (f.area && p.area !== f.area && p.district !== f.area) return -1
  if (f.noise && noiseNames[p.noise] !== f.noise) return -1
  if (
    f.music &&
    !(f.music === 'Тихая или без музыки'
      ? ['Тихая', 'Не было'].includes(p.music)
      : f.music === 'Без музыки'
        ? p.music === 'Не было'
        : p.music === f.music)
  )
    return -1
  if (f.people && p.crowd !== f.people) return -1
  if (f.light) {
    const wanted = f.light === 'Естественное' ? 'днев' : f.light.toLowerCase().slice(0, 4)
    if (
      visitorLight
        ? !p.consistentLight?.some(
            (x) =>
              x === (f.light === 'Дневное' ? 'Естественное' : f.light) ||
              (f.light === 'Умеренное' && x === 'Умеренное искусственное'),
          )
        : !p.light?.toLowerCase().includes(wanted)
    )
      return -1
  }
  if (
    (f.quiet && !p.quiet) ||
    (f.flicker && p.flicker !== 'Нет') ||
    (f.smell && !p.smell?.startsWith('Не заметил') && !p.smell?.startsWith('Выраженных')) ||
    (f.guide && !p.source)
  )
    return -1
  if (!ids.length) return 0
  const hits = ids.filter((id) => matchesGoal(p, id)).length
  return hits || -1
}
function results(f = filters) {
  const scores = new Map()
  const query = textMatch(q.value)
  let a = places.filter((p) => {
    if (showFav)
      return (
        (collection?.mine ? additions : fav).includes(p.id) &&
        (!query || textMatch(p.name + p.addr + p.area + p.city).includes(query))
      )
    if (p.personal || p.city !== city || (category && cat(p) !== category)) return false
    const score = matchScore(p, f, goalIds)
    if (score < 0) return false
    scores.set(p, score)
    return (
      !query ||
      textMatch(
        [p.name, p.kind, p.addr, p.area, p.district, p.tags, p.feature, p.city, catnames[cat(p)]].join(' '),
      ).includes(query)
    )
  })
  // Stable sort keeps goal relevance as a tie-breaker for explicit sort orders.
  if (!showFav && goalIds.length > 1) a.sort((a, b) => scores.get(b) - scores.get(a))
  if (sort === 'quiet') a.sort((a, b) => a.noise - b.noise)
  if (sort === 'abc') a.sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  if (sort === 'near' && myPos) a.sort((a, b) => distance(a) - distance(b))
  return a
}
function distance(p) {
  return p.point && myPos ? L.latLng(myPos).distanceTo(p.point) : Infinity
}
function heart(p) {
  const on = fav.includes(p.id)
  return action(
    'heart:' + p.id,
    ic('Heart', 22),
    'love iconbtn ' + (on ? 'on' : ''),
    'aria-label="' +
      (on ? 'Убрать из избранного' : 'В избранное') +
      ' · ' +
      esc(p.name) +
      '" aria-pressed="' +
      on +
      '"',
  )
}
function card(p) {
  const d = distance(p)
  const extra = showFav && p.city !== city ? p.city : p.area || p.city
  const level = p.source
    ? p.feature
    : p.noiseLabel?.includes(' · ')
      ? 'Оценки различаются'
      : p.noiseLabel || noiseNames[p.noise]

  return (
    '<article class="card" data-place="' +
    p.id +
    '"><button class="placebody" data-do="open:' +
    p.id +
    '">' +
    (hidePictures ? '' : '<span class="photo">' + image(p) + '</span>') +
    '<span class="about">' +
    '<b class="name">' +
    esc(p.name) +
    '</b><span class="meta">' +
    esc(p.kind) +
    (p.kind.length + extra.length < 34 ? ' · ' + esc(extra) : '') +
    (d < 50000 && sort === 'near' ? ' · ' + (d / 1000).toFixed(1) + ' км' : '') +
    '</span>' +
    '<span class="tags"><span class="noise n' +
    p.noise +
    '">' +
    (p.source ? ic(p.quiet ? 'Leaf' : p.id === 'garage' ? 'Headphones' : 'Info', 16) : wave(16)) +
    esc(level) +
    '</span>' +
    (!p.source && p.crowd !== 'Нет данных'
      ? '<span class="crowd">' +
        ic('UsersRound', 15) +
        esc(p.crowd.includes(' · ') ? 'По-разному' : p.crowd) +
        '</span>'
      : '') +
    '</span>' +
    '<span class="last">' +
    (p.community
      ? 'Добавлено пользователем'
      : p.source || p.light === 'Нет данных'
        ? ic('MapPin', 15) + esc(p.addr)
        : ic('Sun', 16) + esc(p.light) + ' свет') +
    '</span></span></button>' +
    heart(p) +
    '</article>'
  )
}
function drawHead() {
  const c = Object.keys(filters).length
  $('#brandrow').innerHTML =
    action(
      'home',
      '<img alt="" src="' + (window.LOGO || 'icon.svg') + '"><span>тише</span>',
      'logo',
      'aria-label="Тише. К началу"',
    ) +
    action('city', ic('MapPin', 18) + '<span>' + esc(city) + '</span>' + chevron, 'city') +
    iconBtn('favs', 'Избранное', 'Heart', 22, 'favorite ' + (showFav ? 'on' : ''))
  $('#glass').innerHTML = ic('Search', 22)
  $('#clear').innerHTML = ic('X', 19)
  $('#clear').hidden = !q.value
  $('#filters').innerHTML = ic('SlidersHorizontal', 23) + (c ? '<b>' + c + '</b>' : '')
  $('#when').innerHTML = action(
    'goal',
    ic(goals[goalIds[0]]?.[1] || 'MessageCircle', 18) + '<span>' + goalLabel() + '</span>' + chevron,
    'pill ' + (goalIds.length ? 'active' : ''),
    'aria-label="Цель визита' +
      (goalIds.length ? ' · ' + goalIds.map((id) => esc(goals[id][0])).join(', ') : '') +
      '"',
  )
  $('#categories').innerHTML =
    catnames
      .slice(0, 5)
      .map((n, i) =>
        action(
          'cat:' + i,
          ic(caticons[i], 18) + n,
          'chip ' + (category === i && !showFav ? 'chosen' : ''),
          'aria-pressed="' + (category === i && !showFav) + '"',
        ),
      )
      .join('') +
    action('cat:5', ic('Ellipsis', 18) + 'Другие', 'chip optional ' + (category === 5 ? 'chosen' : '')) +
    action(
      'morecats',
      ic('Ellipsis', 22),
      'chip morecats ' + (category > 2 && !showFav ? 'chosen' : ''),
      'aria-label="Все категории" aria-haspopup="dialog"',
    )
  $('#controls').innerHTML =
    iconBtn('layers', 'Вид карты', 'Layers', 22, 'tool layers') +
    '<div class="zoom">' +
    iconBtn('plus', 'Приблизить', 'Plus', 24, 'tool') +
    iconBtn('minus', 'Отдалить', 'Minus', 24, 'tool') +
    '</div>' +
    iconBtn('geo', 'Моё местоположение', 'Navigation', 22, 'tool geo') +
    iconBtn('fit', 'Все результаты на карте', 'Maximize', 20, 'tool fit')
  $('#foot').innerHTML =
    action(
      'maptab',
      ic('Map', 23) + 'Карта',
      'navitem' + (personal ? '' : ' current'),
      personal ? '' : 'aria-current="page"',
    ) +
    action('add', ic('CirclePlus', 24) + 'Добавить место', 'navitem') +
    action(
      'profile',
      ic('UserRound', 23) + 'Моё',
      'navitem' + (personal ? ' current' : ''),
      personal ? 'aria-current="page"' : '',
    )
  panel.classList.toggle('favmode', showFav)
}
function updateList(fit = false, keep = false) {
  let list = results(),
    y = $('#results').scrollTop
  current = list
  $('#clear').hidden = !q.value
  const heading = showFav
    ? collection?.mine
      ? 'Мои добавления'
      : 'Избранное'
    : q.value
      ? 'Результаты'
      : goalIds.length || category || Object.keys(filters).length
        ? 'Подходящие места'
        : 'Места в городе'
  $('#result-head').innerHTML =
    '<h1 aria-live="polite">' +
    heading +
    ' <small>' +
    list.length +
    '</small></h1>' +
    (showFav
      ? iconBtn('favs', 'К результатам', 'X')
      : action(
          'sort',
          ic('ArrowUpDown', 16) +
            { best: 'Сортировка', quiet: 'По тишине', abc: 'По алфавиту', near: 'По близости' }[sort],
          'sort',
        ))
  $('#results').innerHTML =
    (list.length
      ? list.map(card).join('')
      : '<div class="empty">' +
        waves +
        ic(showFav ? (collection?.mine ? 'MapPin' : 'Heart') : 'Search', 32) +
        '<h2>' +
        (showFav ? 'Здесь пока пусто' : 'Мест с такими условиями пока нет') +
        '</h2><p>' +
        (showFav
          ? collection?.mine
            ? 'Здесь будут места, которые вы добавите на карту.'
            : 'Нажмите на сердечко в карточке места, чтобы вернуться к нему позже.'
          : 'Попробуйте другой район или менее строгие фильтры.') +
        '</p>' +
        action('reset', showFav ? 'Все места' : 'Сбросить условия', 'soft') +
        '</div>') + action('info', ic('Info', 17) + 'О данных и сервисе', 'bottomlink')
  $('#results').scrollTop = keep ? y : 0
  cart.show(list, focusId, low)
  if (fit && list.length)
    cart.fit(list, !q.value && !category && !goalIds.length && !Object.keys(filters).length && !showFav)
}
function render(fit = false, keep = false) {
  persist()
  drawHead()
  updateList(fit, keep)
  tgBack()
}
function setHeight(h) {
  if (h !== 'full' && view !== h) $('#results').scrollTop = 0
  $('#handle').setAttribute('aria-expanded', String(h === 'full'))
  $('#handle').setAttribute(
    'aria-label',
    h === 'full' ? 'Свернуть список' : h === 'mini' ? 'Увеличить список' : 'Раскрыть список',
  )
  view = h
  root.dataset.size = h
  requestAnimationFrame(() => cart.refresh())
  tgBack()
}
function reset() {
  collection = null
  if (personal) showProfile(false)
  q.value = ''
  showFav = false
  filters = {}
  goalIds = []
  category = 0
  sort = 'best'
  leavePlace(false)
  render(true)
  setHeight('mid')
}
function leavePlace(redraw = true) {
  const wasOpen = !!focusId
  focusId = ''
  $('#detail').hidden = true
  $('#detail').innerHTML = ''
  panel.classList.remove('inspecting')
  root.classList.remove('openplace')
  if (redraw) {
    render(false, true)
    $('#results').scrollTop = lastY
    if (cart.map._prior) {
      const v = cart.map._prior
      cart.map.setView(v.center, v.zoom)
      cart.map._prior = null
    }
  }
  if (mobile() && wasOpen) {
    setHeight(previousView)
    if (redraw) $('#results').scrollTop = lastY
  }
  tgBack()
}
function external(url, label) {
  return (
    '<a class="source" href="' +
    esc(url) +
    '" target="_blank" rel="noopener noreferrer">' +
    label +
    ic('ExternalLink', 16) +
    '</a>'
  )
}
function venueLinks(p) {
  const url = destinations[p.id]
  if (Array.isArray(url)) {
    return external(url[0], 'Старый Арбат в Яндекс Картах') + external(url[1], 'Новый Арбат в Яндекс Картах')
  }
  if (url && p.id !== 'green') {
    return external(url, url.startsWith('https://yandex.ru/maps/') ? 'Открыть в Яндекс Картах' : 'Сайт места')
  }
  const query = [p.name, p.city, p.point && p.addr].filter(Boolean).join(', ')
  const search = external('https://yandex.ru/maps/?text=' + encodeURIComponent(query), 'Найти в Яндекс Картах')
  if (p.id !== 'green') return search
  return (
    search +
    '<p class="caption">Возможное совпадение. Адрес в анкете не указан.</p>' +
    external(url, '«Зелёное место» на Плесецкой, 14')
  )
}

function guideLinks(p) {
  const links = guides[p.id] || [['Рекомендации площадки', p.source]]
  const domain = new URL(links[0][1]).hostname.replace(/^www[.]/, '')
  return (
    '<section class="visit-guide" aria-labelledby="guideTitle"><h2 id="guideTitle" tabindex="-1">Подготовиться к визиту</h2>' +
    '<p>' +
    esc(domain) +
    ' · Официальный сайт</p>' +
    links.map(([title, url]) => external(url, esc(title))).join('') +
    '</section>'
  )
}
const reviewsObserver = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const btn = target.nextElementSibling
    if (btn && btn.getAttribute('aria-expanded') === 'false')
      btn.hidden = target.scrollHeight <= target.clientHeight + 1
  }
})
function openPlace(id, recenter = true) {
  const p = find(id)
  if (!p) return
  clearTimeout(typing)
  if (!focusId) {
    previousView = view
    lastY = $('#results').scrollTop
    cart.map._prior = { center: cart.map.getCenter(), zoom: cart.map.getZoom() }
  }
  pendingDetail = false
  focusId = id
  panel.classList.add('inspecting')
  root.classList.add('openplace')
  const detail = $('#detail')
  detail.hidden = false
  detail.classList.toggle('noPic', hidePictures)
  if (recenter && mobile()) setHeight('full')
  const src = p.photos?.length,
    guide = p.source
  detail.innerHTML =
    '<div class="detailbar">' +
    iconBtn('back', 'Назад к списку', 'ArrowLeft', 24) +
    heart(p) +
    (p.point ? iconBtn('share:' + id, 'Поделиться местом', 'Share', 21) : '') +
    '</div>' +
    '<div class="scroll detailbody">' +
    (hidePictures
      ? ''
      : '<div class="cover">' +
        image(p) +
        (src
          ? action('credit:' + p.id, ic('Image', 14) + (src > 1 ? 'Фото · ' + src : 'Фотография'), 'imglabel')
          : '') +
        '</div>') +
    '<div class="placeContent"><h1>' +
    esc(p.name) +
    '</h1><p class="meta">' +
    esc(p.kind) +
    ' · ' +
    esc(p.city) +
    '</p>' +
    '<p class="venueAddress">' +
    ic('MapPin', 17) +
    esc(p.addr) +
    '</p>' +
    sensory(p) +
    description(p) +
    reports(p) +
    secondary(p) +
    (guide ? guideLinks(p) : '') +
    '<div class="destination">' +
    venueLinks(p) +
    '</div>' +
    action(
      'add:' + id,
      ic('MessageCircle', 19) + 'Оставить отзыв' + ic('ChevronRight', 18),
      'rowlink reviewAction',
    ) +
    (config.photoUpload && !standalone && !p.personal
      ? action('upload:' + id, ic('Image', 19) + 'Добавить фото' + ic('ChevronRight', 18), 'rowlink')
      : '') +
    '</div></div><div class="detailfoot">' +
    (p.point
      ? action('route:' + id, ic('Navigation', 20) + 'Маршрут', 'primary')
      : action('share:' + id, ic('Share', 20) + 'Поделиться местом', 'primary')) +
    (p.point ? iconBtn('onmap', 'Показать место на карте', 'Map', 22, 'soft') : '') +
    '</div>'
  cart.show(current.some((v) => v.id === id) ? current : [...current, p], id, low)
  if (recenter) {
    requestAnimationFrame(() => {
      cart.refresh()
      if (p.point) cart.fit([p])
    })
  }
  const scroll = $('.detailbody')
  reviewsObserver.disconnect()
  for (const text of scroll.querySelectorAll('.verbatim')) reviewsObserver.observe(text)
  if (recenter) $('.detailbar button').focus({ preventScroll: true })
  scroll.onscroll = () => detail.classList.toggle('scrolled', scroll.scrollTop > 90)
  detail.classList.remove('scrolled')
  tgBack()
}

function dialog(id, title, body, foot = '') {
  modal.dataset.screen = id
  modal.oninput = modal.onchange = null
  modal.innerHTML =
    '<header><h2 id="modalTitle">' +
    title +
    '</h2>' +
    closeBtn() +
    '</header><div class="scroll dialogbody">' +
    body +
    '</div>' +
    (foot ? '<footer>' + foot + '</footer>' : '')
  modal.setAttribute('aria-labelledby', 'modalTitle')
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
  modal.querySelector('.dialogbody').scrollTop = 0
  tgBack()
}
function close() {
  if (modal.dataset.screen === 'onboarding') {
    if (modal.dataset.first === 'true') {
      introClosed = true
      saveVisit()
    }
    root.classList.remove('welcoming')
    const here = new URL(location.href)
    if (here.searchParams.has('onboarding')) {
      here.searchParams.delete('onboarding')
      try {
        history.replaceState(history.state, '', here.href)
      } catch {}
    }
  }
  if (modal.dataset.screen === 'add') surveyForm.release()
  modal.dataset.screen = ''
  modal.close()
  if (pendingDetail && focusId) {
    const y = $('.detailbody').scrollTop
    openPlace(focusId, false)
    $('.detailbody').scrollTop = y
  }
  if (personal) {
    const focus = profile.querySelector(':focus')?.dataset.do
    profileContent()
    if (focus) profile.querySelector('[data-do="' + focus + '"]')?.focus({ preventScroll: true })
  }
  tgBack()
}
function back() {
  if (loading) return
  if (modal.open && modal.dataset.screen === 'add' && surveyForm.canBack) surveyForm.prev()
  else if (modal.open) close()
  else if (personal) showProfile(false)
  else if (focusId) leavePlace()
  else if (showFav) {
    if (restoreCollection()) return
    showFav = false
    render(true)
  } else setHeight('mid')
}
const submit = (cmd, title) => action(cmd, title, 'primary wide')
const option = (cmd, label, sel, sub = '', ico = '') =>
  action(
    cmd,
    (ico ? '<span class="square">' + ic(ico) + '</span>' : '') +
      '<span><b>' +
      esc(label) +
      '</b>' +
      (sub ? '<small>' + esc(sub) + '</small>' : '') +
      '</span><i>' +
      (sel ? ic('Check', 18) : '') +
      '</i>',
    'option ' + (sel ? 'active' : ''),
    'aria-pressed="' + !!sel + '"',
  )
const check = (id, title, sub, sel = false) =>
  '<label class="switch"><span>' +
  title +
  (sub ? '<small>' + sub + '</small>' : '') +
  '</span><input type="checkbox" role="switch" id="' +
  id +
  '" ' +
  (sel ? 'checked' : '') +
  '></label>'
const select = (id, label, a, value = '', placeholder = '') =>
  '<label class="field">' +
  label +
  '<select id="' +
  id +
  '">' +
  (placeholder ? '<option value="">' + placeholder + '</option>' : '') +
  a.map((t) => '<option ' + (t === value ? 'selected' : '') + '>' + esc(t) + '</option>').join('') +
  '</select></label>'
function filterDialog() {
  draft = { ...filters }
  const areas = [
    ...new Set(
      places
        .filter((p) => p.city === city)
        .flatMap((p) => [p.area, p.district])
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b, 'ru'))
  let body = areas.length > 1 ? select('area', 'Район или метро', areas, draft.area, 'Все районы') : ''
  for (const [k, [label, opts]] of Object.entries(choices)) {
    if (k !== 'area')
      body +=
        '<fieldset><legend>' +
        label +
        '</legend><div class="wrap">' +
        opts
          .map((t, i) =>
            action(
              'filter:' + k + ':' + i,
              esc(t),
              'choice ' + (draft[k] === t ? 'active' : ''),
              'aria-pressed="' + (draft[k] === t) + '"',
            ),
          )
          .join('') +
        '</div></fieldset>'
    if (k === 'music') body += '<p class="caption">Если музыку не отметили, её громкость неизвестна.</p>'
  }
  body += Object.entries(checks)
    .map(([k, t]) => check(k, t, '', draft[k]))
    .join('')
  dialog('filters', 'Фильтры', body, action('unfilter', 'Сбросить', 'textbutton') + submit('apply', 'Показать'))
  const update = () => {
    Object.keys(checks).forEach((k) => {
      if ($('#' + k)?.checked) draft[k] = true
      else delete draft[k]
    })
    if ($('#area')?.value) draft.area = $('#area').value
    else delete draft.area
    const n = results(draft).length
    $('[data-do=apply]').textContent = n ? 'Показать ' + count(n) : 'Показать · 0 мест'
  }
  modal.onchange = update
  update()
}
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
function feedback(id) {
  const p = find(id.slice(3)),
    answered = read('response' + p?.id, 0)
  if (!p) return
  dialog(
    'feedback',
    'После визита',
    '<p class="caption">' +
      esc(p.name) +
      '</p>' +
      (answered
        ? '<h3>Спасибо за ответ!</h3><p>' + answers[answered - 1] + '</p>'
        : '<h2 class="question">' +
          question +
          '</h2>' +
          answers.map((a, i) => action('answer:' + id + ':' + (i + 1), a, 'answer')).join('') +
          '<p class="caption">Ответ добровольный. Он поможет улучшить карточку места.</p>'),
    answered ? submit('close', 'Готово') : action('later:' + id, 'Не сейчас', 'textbutton wide'),
  )
}
function share(id) {
  const p = find(id)
  let url = p.point
    ? 'https://www.openstreetmap.org/?mlat=' +
      p.point[0] +
      '&mlon=' +
      p.point[1] +
      '#map=17/' +
      p.point.join('/')
    : ''
  if (config.bot && !p.personal) url = 'https://t.me/' + config.bot + '?startapp=' + p.id
  const text = '«' + p.name + '» · ' + p.city + '\n' + p.addr + '\n' + url
  dialog(
    'share',
    'Поделиться местом',
    '<p class="hint pre" id="invite">' +
      esc(text) +
      '</p>' +
      action('copy', ic('Copy') + 'Скопировать текст', 'rowlink') +
      (navigator.share ? action('systemshare', ic('Share') + 'Другие приложения', 'rowlink') : ''),
    submit('telegram', ic('Send', 19) + 'Отправить в Telegram'),
  )
}
function loadCatalog(data) {
  config = data
  places = data.places
  for (const p of places) p.photos = photosFor(p, data.photos)
}
const surveyForm = surveyUI({
  dialog,
  modal,
  action,
  submit,
  read,
  put,
  offline: standalone,
  cloud,
  canPost,
  request,
  uid,
  notice,
  city: () => city,
  places: () => places,
  photos: () => config.photoUpload,
  async publish(result) {
    catalogVersion++
    const fresh = await request('catalog')
    loadCatalog(fresh)
    const p = find(result.place)
    if (!p) throw Error('Не удалось получить карточку. Обновите карту.')
    city = p.city
    reset()
    if (result.created) additions = null
    if (p.point) cart.fit([p])
  },
})
function info() {
  dialog(
    'info',
    'О карте «тише»',
    '<p>Ищите места по уровню шума, освещению и числу посетителей. Значки показывают тип места. Нажмите на группу с цифрой, чтобы приблизить карту.</p><h3>Откуда данные</h3><p>В карточках собраны рекомендации площадок, ответы опроса «тише» за ноябрь и декабрь 2026 года и оценки посетителей. Они описывают конкретный визит. Условия зависят от времени и зоны.</p><p>Волны и значок категории означают, что снимка пока нет. Нажмите на подпись фото, чтобы открыть снимок и узнать автора.</p>' +
      (config.downloads
        ? '<a class="source" href="downloads/tishe.zip" download>Скачать исходный код · ZIP</a><a class="source" href="downloads/tishe.html" download>Скачать автономную версию · HTML</a>'
        : '') +
      action('replayIntro', 'Пройти онбординг ещё раз' + ic('ChevronRight', 18), 'rowlink') +
      action('privacy', 'Данные и конфиденциальность' + ic('ChevronRight', 18), 'rowlink') +
      external(cart.attribution, '© OpenStreetMap contributors · ODbL') +
      external('https://openfreemap.org/', 'OpenFreeMap') +
      external('https://openmaptiles.org/', 'OpenMapTiles'),
    submit('close', 'Понятно'),
  )
}
function geo() {
  const seq = ++geoWatch
  const failure = () => {
    if (seq !== geoWatch) return
    dialog(
      'geofail',
      'Местоположение недоступно',
      '<p>Можно продолжить без геолокации. Выберите город или район и найдите места по адресу.</p>',
      action('city', 'Город', 'soft') + submit('filters', 'Выбрать район'),
    )
  }
  if (!navigator.geolocation) {
    failure()
    return
  }
  notice('Определяем местоположение…', 4500)
  navigator.geolocation.getCurrentPosition(
    (a) => {
      if (seq !== geoWatch) return
      myPos = [a.coords.latitude, a.coords.longitude]
      const nearest = places.filter((x) => x.point).sort((a, b) => distance(a) - distance(b))[0]
      if (distance(nearest) > 70000) {
        notice('Пока нет мест поблизости. Выберите город из списка.')
        return
      }
      if (nearest.city !== city) {
        city = nearest.city
        reset()
      }
      sort = 'near'
      render()
      cart.locate(myPos)
      notice('Сначала ближайшие места. Расстояния по прямой.')
    },
    failure,
    { timeout: 8500, maximumAge: 60000 },
  )
}
async function perform(cmd, b) {
  const [a, k, i] = cmd.split(':')
  switch (a) {
    case 'readreview': {
      const open = b.getAttribute('aria-expanded') !== 'true'
      b.setAttribute('aria-expanded', String(open))
      b.previousElementSibling.classList.toggle('whole', open)
      b.textContent = open ? 'Свернуть' : 'Читать полностью'
      if (!open) b.previousElementSibling.scrollIntoView({ block: 'nearest' })
      break
    }
    case 'onmap':
      if (mobile()) setHeight(view === 'full' ? 'mid' : 'full')
      cart.refresh()
      if (find(focusId)?.point) cart.fit([find(focusId)])
      break
    case 'maptab':
      if (personal) {
        showProfile(false)
        restoreCollection()
        break
      }
      if (restoreCollection()) break
      if (showFav) {
        showFav = false
        q.value = ''
        render(true)
        setHeight('mid')
      } else if (mobile()) setHeight(view === 'mini' ? 'mid' : 'mini')
      else cart.fit(current, true)
      break
    case 'profile':
      if (personal) profile.scrollTop = 0
      else {
        restoreCollection()
        showProfile(true)
      }
      break
    case 'appearance':
      dialog(
        'appearance',
        'Оформление',
        Object.entries(themes)
          .map(([v, [label, icon]]) => option('theme:' + v, label, v === appearance, '', icon))
          .join(''),
      )
      break
    case 'theme':
      appearance = k
      put('appearance', k)
      theme()
      close()
      profile.querySelector('[data-do="appearance"]').focus({ preventScroll: true })
      break
    case 'home':
    case 'reset':
      close()
      reset()
      break
    case 'back':
      back()
      break
    case 'close':
      close()
      break
    case 'size':
      setHeight(
        focusId
          ? view === 'full'
            ? 'mid'
            : 'full'
          : view === 'full'
            ? 'mini'
            : view === 'mini'
              ? 'mid'
              : 'full',
      )
      break
    case 'city':
      dialog(
        'city',
        'Выберите город',
        cityList()
          .map((c, idx) =>
            option(
              'choosecity:' + idx,
              c,
              c === city,
              count(places.filter((p) => !p.personal && p.city === c).length),
              'MapPin',
            ),
          )
          .join(''),
      )
      break
    case 'choosecity':
      city = cityList()[k]
      close()
      reset()
      break
    case 'heart': {
      const had = fav.includes(k)
      fav = had ? fav.filter((id) => id !== k) : [...fav, k]
      b.setAttribute('aria-pressed', String(!had))
      b.classList.toggle('on', !had)
      b.setAttribute('aria-label', (had ? 'В избранное' : 'Убрать из избранного') + ' · ' + find(k).name)
      persist()
      if (showFav && !focusId) updateList(false, true)
      notice(had ? 'Убрано из избранного' : 'Сохранено в избранном', 1600)
      break
    }
    case 'mine':
    case 'favsnew':
    case 'favs':
      close()
      leavePlace(false)
      if (restoreCollection()) break
      if (personal) showProfile(false)
      collection = {
        mine: a === 'mine',
        view,
        center: cart.map.getCenter(),
        zoom: cart.map.getZoom(),
        query: q.value,
        y: $('#results').scrollTop,
      }
      showFav = true
      q.value = ''
      render(true)
      setHeight(showFav ? 'full' : 'mid')
      break
    case 'clear':
      q.value = ''
      updateList(true)
      q.focus()
      break
    case 'morecats':
      dialog(
        'morecats',
        'Категории',
        catnames
          .map((name, i) =>
            action(
              'cat:' + i,
              ic(caticons[i], 20) + name + (category === i && !showFav ? ic('Check', 20) : ''),
              'rowlink',
              'aria-pressed="' + (category === i && !showFav) + '"',
            ),
          )
          .join(''),
      )
      break
    case 'cat':
      if (modal.open) close()
      leavePlace(false)
      showFav = false
      collection = null
      category = Number(k)
      if (
        !category ||
        !places.some(
          (p) => p.city === city && !p.personal && cat(p) === category && matchScore(p, {}, goalIds) >= 0,
        )
      )
        goalIds = []
      render(true)
      setHeight('mid')
      break
    case 'filters':
      filterDialog()
      break
    case 'filter': {
      let value = choices[k][1][i]
      if (draft[k] === value) delete draft[k]
      else draft[k] = value
      for (let btn of b.closest('fieldset').querySelectorAll('button')) {
        let chosen = btn.textContent === draft[k]
        btn.classList.toggle('active', chosen)
        btn.setAttribute('aria-pressed', String(chosen))
      }
      modal.onchange()
      break
    }
    case 'apply':
      filters = { ...draft }
      close()
      render(true)
      setHeight('mid')
      break
    case 'unfilter':
      draft = {}
      modal.querySelectorAll('input').forEach((v) => (v.checked = false))
      if ($('#area')) $('#area').value = ''
      modal.querySelectorAll('.choice').forEach((v) => {
        v.classList.remove('active')
        v.setAttribute('aria-pressed', 'false')
      })
      modal.onchange()
      break
    case 'sort':
      dialog(
        'sort',
        'Сортировка',
        [
          ['best', 'Рекомендуемые'],
          ['quiet', 'Сначала тихие'],
          ['near', 'По расстоянию'],
          ['abc', 'По алфавиту'],
        ]
          .map(([v, n]) => option('sortby:' + v, n, sort === v))
          .join(''),
      )
      break
    case 'sortby':
      close()
      if (k === 'near' && !myPos) {
        geo()
        break
      }
      sort = k
      render()
      break
    case 'goal':
      chooseGoal()
      break
    case 'replayIntro':
      if (personal) showProfile(false)
      chooseGoal(true)
      break
    case 'setgoal':
      intent = intent.includes(k) ? intent.filter((id) => id !== k) : [...intent, k]
      refreshGoal()
      break
    case 'confirmgoal': {
      if (city !== destination) {
        filters = {}
      }
      collection = null
      if (personal) showProfile(false)
      city = destination
      goalIds = [...intent]
      q.value = ''
      category = 0
      showFav = false
      close()
      leavePlace(false)
      render(true)
      setHeight('mid')
      break
    }
    case 'open':
      openPlace(k)
      break
    case 'feedback':
      surveyForm.release()
      feedback(k)
      break
    case 'later':
      close()
      break
    case 'answer': {
      const place = k.slice(3)
      if (!standalone) await request('answer', { id: k, place, answer: Number(i) })
      put('response' + place, Number(i))
      if (focusId) openPlace(focusId, false)
      else updateList(false, true)
      drawHead()
      dialog(
        'thanks',
        'Спасибо за ответ!',
        '<p>' + answers[i - 1] + '</p><p class="caption">Ответ сохранён.</p>',
        submit('close', 'Готово'),
      )
      break
    }
    case 'nextpage':
      surveyForm.next()
      break
    case 'prevpage':
      surveyForm.prev()
      break
    case 'dropdraft':
      surveyForm.clear()
      break
    case 'cleardraft':
      surveyForm.reset()
      break
    case 'add':
      surveyForm.open(k ? find(k) : null)
      break
    case 'sendplace':
      await surveyForm.finish()
      break
    case 'seeplace':
      close()
      openPlace(k)
      break
    case 'survey':
      await surveyForm.act(k, i)
      break
    case 'info':
      info()
      break
    case 'credit': {
      const p = find(k)
      dialog('credit', p.photos.length > 1 ? 'Фотографии' : 'Фотография', gallery(p, external))
      break
    }
    case 'upload':
      if (config.photoUpload && !standalone) {
        dialog(
          'upload',
          'Добавить фото',
          uploadForm(find(k)),
          submit('sendphoto:' + k, 'Отправить на проверку'),
        )
        $('#photoFile').onchange = (e) => {
          $('#fileName').textContent = e.target.files[0]?.name || ''
        }
      }
      break
    case 'sendphoto':
      if (standalone || !config.photoUpload) break
      await uploadPhoto(k, uid(), request)
      close()
      notice('Фото отправлено на проверку.')
      break
    case 'privacy':
      dialog(
        'privacy',
        'Данные и настройки',
        '<p>Избранное, поиск по фильтрам и черновики хранятся на устройстве. Координаты не записываются в профиль. При загрузке новых участков карты OpenFreeMap может видеть адрес устройства и область просмотра.</p><p>' +
          (cloud
            ? 'Анкеты хранятся в Supabase. Опубликованные оценки и комментарии видны всем. Не указывайте личные данные. Для удаления своих анкет откройте ТИШЕ из того же аккаунта Telegram.'
            : standalone
              ? 'В автономной версии черновик и ответы остаются на устройстве. Для публикации нужен сервер.'
              : 'Сервис хранит добровольные ответы, фотографии и заявки. При поиске адреса город и адрес отправляются в геокодер Nominatim. В открытом каталоге нет Telegram ID. Не указывайте личные данные в комментариях.') +
          '</p>' +
          action('wipe', 'Удалить мои данные', 'rowlink'),
      )
      break
    case 'wipe':
      dialog(
        'wipe',
        'Очистить данные?',
        '<p>Ваши ответы, фото, ранее сохранённые данные, избранное и настройки будут удалены.</p>',
        action('close', 'Отмена', 'soft') + submit('erase', 'Удалить'),
      )
      break
    case 'erase':
      if (!standalone || canPost) await request('me', null, 'DELETE')
      Object.keys(localStorage)
        .filter((k) => k.startsWith('tishe:' + owner) && !/^\d/.test(k.slice(('tishe:' + owner).length)))
        .forEach((k) => localStorage.removeItem(k))
      try {
        sessionStorage.removeItem(visitKey)
      } catch {}
      location.reload()
      break
    case 'share':
      share(k)
      break
    case 'copy': {
      try {
        await navigator.clipboard.writeText($('#invite').innerText)
        b.textContent = 'Скопировано'
      } catch {
        let r = document.createRange()
        r.selectNodeContents($('#invite'))
        getSelection().removeAllRanges()
        getSelection().addRange(r)
        if (document.execCommand('copy')) b.textContent = 'Скопировано'
        else b.textContent = 'Выделите текст и скопируйте'
      }
      break
    }
    case 'telegram': {
      const text = $('#invite').innerText,
        href = text.match(/https:\/\/\S+$/)?.[0] || ''
      const link =
        'https://t.me/share/url?url=' +
        encodeURIComponent(href || 'https://www.openstreetmap.org/') +
        '&text=' +
        encodeURIComponent(text.replace(href, '').trim())
      if (telegram) tg.openTelegramLink(link)
      else window.open(link, '_blank', 'noopener')
      break
    }
    case 'systemshare':
      await navigator.share({ text: $('#invite').innerText })
      break
    case 'route': {
      const p = find(k)
      const link =
        'https://www.openstreetmap.org/directions?to=' +
        encodeURIComponent(p.point.join(',')) +
        '#map=17/' +
        p.point.join('/')
      if (telegram) tg.openLink(link)
      else window.open(link, '_blank', 'noopener')
      break
    }
    case 'layers':
      dialog(
        'layers',
        'Вид карты',
        option('view:normal', 'Подробная карта', !low, 'Улицы, метро и названия мест', 'Map') +
          option('view:low', 'Меньше подписей', low, 'Метки мест и районы', 'Leaf') +
          check('hideImages', 'Скрыть фотографии', 'В списке и карточках мест', hidePictures) +
          action('info', 'О карте и источниках' + ic('Info', 17), 'rowlink'),
      )
      $('#hideImages').onchange = (e) => {
        hidePictures = e.target.checked
        persist()
        if (focusId) openPlace(focusId, false)
        updateList(false, true)
      }
      break
    case 'view':
      low = k === 'low'
      persist()
      cart.show(current, focusId, low)
      close()
      break
    case 'plus':
      cart.map.zoomIn(0.8)
      break
    case 'minus':
      cart.map.zoomOut(0.8)
      break
    case 'geo':
      geo()
      break
    case 'fit':
      cart.fit(current)
      if (mobile()) setHeight('mini')
      break
  }
}
document.addEventListener('click', async (e) => {
  const link = e.target.closest('.visit-guide a, .photoCredit a, .destination a, a.formLink')
  if (
    link &&
    telegram &&
    link.protocol === 'https:' &&
    tg.isVersionAtLeast('6.1') &&
    !e.metaKey &&
    !e.ctrlKey
  ) {
    try {
      tg.openLink(link.href)
      e.preventDefault()
    } catch {}
    return
  }
  const b = e.target.closest('button[data-do]')
  if (!b || loading) return
  const cmd = b.dataset.do
  const wait = /^(sendphoto|sendplace|answer|erase)\b/.test(cmd)
  if (wait) {
    loading = true
    b.disabled = true
    b.setAttribute('aria-busy', 'true')
  }
  try {
    await perform(cmd, b)
  } catch (err) {
    if (err.name === 'AbortError') {
      notice('Нет ответа сервера. Повторите попытку.')
      return
    }
    const p = modal.querySelector('.formerror') || document.createElement('p')
    p.className = 'formerror'
    p.textContent = err.message
    if (modal.open) {
      p.setAttribute('role', 'alert')
      modal.querySelector('.dialogbody').append(p)
    } else notice(err.message)
    p.scrollIntoView({ block: 'nearest' })
  } finally {
    if (wait) {
      loading = false
      if (cloud && reloadAgain && !refreshing) {
        reloadAgain = false
        void syncCatalog()
      }
      b.disabled = false
      b.removeAttribute('aria-busy')
    }
  }
})
modal.addEventListener('cancel', (e) => {
  e.preventDefault()
  if (!loading) back()
})
modal.addEventListener('close', () => {
  if (!modal.open) {
    modal.innerHTML = ''
    modal.onchange = null
    modal.oninput = null
    tgBack()
  }
})
modal.addEventListener('click', (e) => {
  if (e.target === modal && !loading) {
    const a = modal.getBoundingClientRect()
    if (e.clientY < a.top || e.clientY > a.bottom || e.clientX < a.left || e.clientX > a.right) close()
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modal.open) {
    if (q === document.activeElement) q.blur()
    else back()
  }
})
q.addEventListener('focus', () => {
  if (mobile()) setHeight('full')
})
let typing
q.oninput = () => {
  clearTimeout(typing)
  updateList(false)
  typing = setTimeout(() => {
    if (current.length)
      cart.fit(current, !q.value && !category && !goalIds.length && !Object.keys(filters).length)
  }, 260)
}
q.onkeydown = (e) => {
  if (e.key === 'Enter') {
    q.blur()
    setHeight('mid')
    updateList(true)
  }
}
$('#results').addEventListener('pointerover', (e) => {
  if (e.pointerType === 'mouse') cart.highlight(e.target.closest('.card')?.dataset.place)
})
$('#results').addEventListener('pointerleave', () => cart.highlight(''))
const themes = { light: ['Светлая', 'Sun'], dark: ['Тёмная', 'Moon'], system: ['Системная', 'Smartphone'] }
let appearance = read('appearance', 'system')
if (!Object.hasOwn(themes, appearance)) appearance = 'system'
const device = matchMedia('(prefers-color-scheme: dark)')
function theme() {
  const dark =
    appearance === 'system' ? (telegram ? tg.colorScheme === 'dark' : device.matches) : appearance === 'dark'
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  const color = dark ? '#202632' : '#ffffff'
  $('meta[name=theme-color]').content = color
  if (telegram) {
    if (tg.isVersionAtLeast('6.1')) {
      tg.setHeaderColor(tg.isVersionAtLeast('6.9') ? color : 'bg_color')
      tg.setBackgroundColor(color)
    }
    if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor?.(color)
  }
  cart.refresh()
}
const profile = $('#profile')
let personal = false,
  additions = null,
  collection = null,
  profileOffset = 0
const waves =
  '<svg aria-hidden="true" class="profile-waves" viewBox="0 0 360 160" preserveAspectRatio="none">' +
  Array.from(
    { length: 8 },
    (_, n) =>
      '<path d="M-20 ' +
      (152 + n * 8) +
      ' C100 ' +
      (88 + n * 12) +
      ' 158 ' +
      (210 + n * 4) +
      ' 248 ' +
      (83 + n * 10) +
      ' S366 ' +
      (6 + n * 14) +
      ' 400 ' +
      (42 + n * 15) +
      '"/>',
  ).join('') +
  '</svg>'
function profileContent() {
  const name = tg?.initDataUnsafe?.user?.first_name?.trim()
  const nav = (cmd, icon, label, value = '') =>
    action(
      cmd,
      ic(icon, 21) +
        '<span>' +
        label +
        '</span>' +
        (value ? '<small>' + esc(value) + '</small>' : '') +
        ic('ChevronRight', 18),
      'setting',
    )
  const compact = (cmd, icon, label, value) =>
    action(
      cmd,
      ic(icon, 24) + ic('ChevronRight', 18) + '<span>' + label + '</span><b>' + esc(value) + '</b>',
      'shortcut',
    )
  profile.innerHTML =
    '<div class="profile-content"><div class="profile-logo"><img src="' +
    (window.LOGO || 'icon.svg') +
    '" alt="">тише</div>' +
    '<h1 id="hello" tabindex="-1">Привет' +
    (name ? ', ' + esc(name) : '') +
    '!</h1><p>Твоё пространство для спокойствия</p>' +
    action(
      'favsnew',
      waves +
        '<span>' +
        ic('Heart', 24) +
        'Любимые места' +
        ic('ChevronRight', 20) +
        '</span><b>' +
        fav.filter(find).length +
        '</b><small>Все сохранённые места</small>',
      'savedHero',
    ) +
    '<div class="shortcuts">' +
    (additions ? compact('mine', 'MapPin', 'Мои добавления', String(additions.length)) : '') +
    compact('goal', goals[goalIds[0]]?.[1] || 'Compass', 'Цель визита', goalLabel(true)) +
    '</div>' +
    '<h2>Настройки</h2><div class="settings">' +
    nav('city', 'MapPin', 'Город', city) +
    nav('appearance', themes[appearance][1], 'Оформление', themes[appearance][0]) +
    nav('layers', 'Layers', 'Вид карты и фото', low ? 'Меньше подписей' : 'Подробная') +
    nav('privacy', 'ShieldCheck', 'Конфиденциальность') +
    nav('info', 'Info', 'О сервисе') +
    '</div></div>'
}
let profileRequest = 0
function showProfile(show) {
  if (show) {
    clearTimeout(typing)
    profileOffset = $('#results').scrollTop
  }
  personal = show
  profile.hidden = !show
  root.classList.toggle('personal', show)
  for (const node of [
    $('#stage'),
    $('#brandrow'),
    $('#finder'),
    $('#results'),
    $('#result-head'),
    $('#handle'),
  ])
    node.inert = show
  if (!show) $('#results').scrollTop = profileOffset
  const serial = ++profileRequest
  if (show) {
    profileContent()
    profile.scrollTop = 0
    $('#hello').focus({ preventScroll: true })
    if (canPost)
      myAdditions(tg.initData)
        .then((ids) => {
          if (serial !== profileRequest) return
          additions = ids
          const prior = profile.querySelector(':focus')?.dataset.do
          profileContent()
          if (prior) profile.querySelector('[data-do="' + prior + '"]')?.focus({ preventScroll: true })
        })
        .catch(() => {
          if (serial === profileRequest) {
            additions = null
            profileContent()
          }
        })
  }
  drawHead()
  tgBack()
}
function restoreCollection() {
  if (!collection) return false
  const prev = collection
  collection = null
  showFav = false
  q.value = prev.query
  setHeight(prev.view)
  render()
  cart.map.setView(prev.center, prev.zoom, { animate: false })
  $('#results').scrollTop = prev.y
  return true
}

setupSheet(
  root,
  panel,
  () => mobile() && !personal && !focusId,
  () => view,
  setHeight,
)
async function init() {
  adaptTG()
  theme()
  if (telegram) tg.onEvent('themeChanged', theme)
  device.addEventListener?.('change', theme)
  if (cloud) {
    try {
      loadCatalog(await publishedCatalog())
    } catch {
      loadCatalog(demo)
      notice('Общая карта недоступна. Показываем исходный каталог.', 5500)
    }
  } else loadCatalog(standalone ? demo : await request('catalog'))
  if (!standalone) {
    const me = await request('me')
    for (const a of me.replies) if (a.id.startsWith('at_')) put('response' + a.place, a.answer)
  }
  await restoreVisit()
  if (!cityList().includes(city)) city = 'Москва'
  root.dataset.size = 'mid'
  render(true)
  const params = new URLSearchParams(location.search)
  const start = find(tg?.initDataUnsafe?.start_param) || find(params.get('place'))
  if (params.has('onboarding')) {
    chooseGoal(true)
  } else if (start) {
    if (!introClosed) {
      city = start.city
      reset()
      openPlace(start.id)
      if (telegram) chooseGoal(true)
    }
  } else if (telegram && !introClosed) {
    chooseGoal(true)
    // Keep an explicit survey link actionable after the launch sheet closes.
    if (params.has('add')) modal.addEventListener('close', () => surveyForm.open(), { once: true })
  } else if (params.has('add')) {
    surveyForm.open()
  } else if (config.downloads && params.has('downloads')) {
    dialog(
      'downloads',
      'Файлы «тише»',
      '<p>Сохраните копию приложения на устройстве.</p>' +
        '<a class="source" href="downloads/tishe.zip" download>Исходный код и инструкция · ZIP' +
        ic('Archive', 20) +
        '</a>' +
        '<p class="caption">Внутри находятся сервер, клиент, каталог мест и инструкция README.md по подключению Telegram.</p>' +
        '<a class="source" href="downloads/tishe.html" download>Автономная версия · HTML' +
        ic('Map', 20) +
        '</a>' +
        '<p class="caption">Откройте скачанный файл в современном браузере. Черновики сохраняются на устройстве.</p>',
      submit('close', 'К карте'),
    )
  } else if (!introClosed) chooseGoal(true)
  $('#startup')?.remove()
  root.classList.remove('starting')
  if (cloud) followPlaces(syncCatalog, telegram ? tg : null)
  window.addEventListener('online', () => cart.refresh())

  let wide = !mobile()
  window.addEventListener('resize', () => {
    if (wide === mobile()) {
      wide = !mobile()
      cart.refresh()
      cart.fit(
        focusId ? [find(focusId)] : current,
        !focusId && !q.value && !category && !goalIds.length && !showFav && !Object.keys(filters).length,
      )
    }
  })
}
init().catch((err) => {
  dialog(
    'failure',
    'Не удалось открыть карту',
    '<p>' + esc(err.message) + '</p>',
    '<button class="primary wide" id="retry">Повторить</button>',
  )
  $('#retry').onclick = () => location.reload()
})

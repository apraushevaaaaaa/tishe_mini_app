import { surveyUI, localSummary } from './survey.js'
import { activities } from './activities.js'
import { setupMap } from './map.js'
import { ic, esc, catnames, caticons, cat, noiseMark, noiseNames, cityTZ, question, answers, wave } from './ui.js'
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
const demo = { places: window.CATALOG, reminders: false }
const token =
  saved('token', '') ||
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')
save('token', token)
const owner = telegram ? 'tg' + (tg.initDataUnsafe.user?.id || '') : standalone ? 'offline' : 'browser'
const read = (k, d) => saved(owner + k, d),
  put = (k, d) => save(owner + k, d)
let config = {},
  places = [],
  plans = read('plans', []),
  fav = read('fav', []),
  local = read('places', []),
  noiseMode = read('noiseMode', false),
  hidePictures = read('hidePictures', false),
  low = read('low', false)
let pref = read('settings', {}),
  city = pref.city || 'Москва',
  category = 0,
  filters = pref.filters || {},
  goal = pref.goal || '',
  sort = 'best',
  when = pref.when || null
let focusId = '',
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
const byId = (id) => plans.find((v) => v.id === id)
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
const fmtDate = (x) =>
  new Date(x + 'T12:00Z')
    .toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' })
    .replace('.', '')
function zone(c = city) {
  return cityTZ[c] || 'Europe/Moscow'
}
function localTime(c = city, date = Date.now()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone(c),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  )
  return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute }
}
function timestamp(w, c = city) {
  const raw = Date.parse(w.date + 'T' + w.time + ':00Z'),
    v = localTime(c, raw)
  return raw * 2 - Date.parse(v.date + 'T' + v.time + ':00Z')
}
function dateName(w, c = city) {
  if (!w) return 'Дата и время'
  const d =
    w.date === localTime(c).date
      ? 'Сегодня'
      : w.date === localTime(c, Date.now() + 86400000).date
        ? 'Завтра'
        : fmtDate(w.date)
  return d + ', ' + w.time
}
function proposed(c) {
  const v = localTime(c)
  return { date: v.time >= '19:00' ? localTime(c, Date.now() + 86400000).date : v.date, time: '19:00' }
}
function predict(w) {
  if (!w) return ''
  return w.time < '12:00' ? 'Утром' : w.time < '17:00' ? 'Днём' : 'Вечером'
}
function persist() {
  put('settings', { city, filters, goal, when })
  put('fav', fav)
  put('plans', plans)
  put('low', low)
  put('hidePictures', hidePictures)
  put('places', local)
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
  tg.ready()
  tg.expand()
  if (tg.isVersionAtLeast('6.1')) {
    tg.setHeaderColor('#ffffff')
    tg.setBackgroundColor('#ffffff')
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
    if (tg.viewportStableHeight > 0) root.style.height = tg.viewportStableHeight + 'px'
  }
  tg.onEvent('viewportChanged', viewport)
  tg.onEvent('safeAreaChanged', viewport)
  tg.onEvent('contentSafeAreaChanged', viewport)
  viewport()
}
function tgBack() {
  if (telegram && tg.isVersionAtLeast('6.1'))
    modal.open || focusId || showFav || view === 'full' ? tg.BackButton.show() : tg.BackButton.hide()
}
const cart = setupMap(openPlace, (tap) => {
  if (tap && focusId) leavePlace()
  else if (!focusId && mobile() && view !== 'mini') setHeight('mini')
  q.blur()
})
const goals = {
  talk: ['Спокойно поговорить', 'MessageCircle', 'Тихие кафе, где во время визита было мало людей.', 'Поговорить'],
  eat: ['Поесть или выпить кофе', 'Coffee', 'Кафе, пекарни и рестораны с отзывами об обстановке.', 'Поесть'],
  walk: ['Погулять', 'Trees', 'Улицы и парки. Для «Царицына» есть схема прогулки.', 'Прогулка'],
  art: ['Сходить в музей', 'Landmark', 'Музеи и культурные центры с советами для визита.', 'В музей'],
  study: ['Почитать или поработать', 'BookOpen', 'Кафе и библиотеки, где было тихо и немноголюдно.', 'Поработать'],
  rest: ['Отдохнуть от шума', 'Headphones', 'Места с тихой зоной или отдельной комнатой для отдыха.', 'Отдохнуть'],
}
let intent = '',
  destination = ''
function chooseGoal(first = false) {
  intent = goal
  destination = city
  modal.dataset.screen = 'onboarding'
  modal.dataset.first = String(first)
  modal.oninput = modal.onchange = null
  modal.setAttribute('aria-labelledby', 'modalTitle')
  const logo = '<div class="logo"><img alt="" src="' + (window.LOGO || 'icon.svg') + '"><span>тише</span></div>'
  modal.innerHTML =
    '<div class="scene" aria-hidden="true">' +
    logo +
    '<i class="glint"></i><i class="glint second"></i></div>' +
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
    action('close', first ? 'Пропустить' : 'Отмена', 'skip') +
    '</div>' +
    '<div class="introTitle"><h2 id="modalTitle" tabindex="-1" autofocus>куда сегодня<br> пойдём?</h2><i class="smallPin" aria-hidden="true"></i></div>' +
    '<p id="goalHelp" aria-live="polite"></p>' +
    '<div class="interests" role="group" aria-labelledby="modalTitle" aria-describedby="goalHelp">' +
    Object.entries(goals)
      .map(([v, [n]]) =>
        action(
          'setgoal:' + v,
          activities[v] + '<span>' + n + '</span><i>' + ic('Check', 16) + '</i>',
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
  return places.filter((p) => !p.personal && p.city === destination && passes(p, f, intent))
}
function refreshGoal() {
  const n = goalResults().length
  for (const btn of modal.querySelectorAll('.interest'))
    btn.setAttribute('aria-pressed', String(btn.dataset.do === 'setgoal:' + intent))
  $('.where span').textContent = destination
  const hint = intent ? goals[intent][2] : 'Выберите занятие. Мы учтём шум, свет и количество людей.'
  $('#goalHelp').textContent = n ? hint : 'Мест пока нет. Попробуйте другую цель или город.'
  const confirm = modal.querySelector('[data-do="confirmgoal"]')
  confirm.innerHTML =
    '<span>' +
    (n
      ? intent || (destination === city && Object.keys(filters).length)
        ? 'Показать ' + count(n)
        : 'Все места на карте'
      : 'Показать все места') +
    '</span>' +
    ic('ArrowRight', 23)
}
const choices = {
  area: ['Район или метро', []],
  noise: ['Уровень шума', ['Тихо', 'Умеренно', 'Громко', 'По зонам']],
  music: ['Музыка', ['Тихая или не отмечена', 'Тихая или без музыки', 'Не отмечена', 'Без музыки']],
  people: ['Людность', ['Мало людей', 'Умеренно', 'Многолюдно', 'Тесно']],
  light: ['Освещение', ['Мягкое', 'Умеренное', 'Дневное', 'Регулируемое', 'Яркое']],
}
const checks = {
  quiet: 'Есть место для отдыха от шума',
  flicker: 'Мерцания не заметили',
  smell: 'Без заметных запахов',
  same: 'Есть отзыв на это время суток',
  guide: 'Есть рекомендации площадки',
}
function passes(p, f = filters, g = goal) {
  if (g === 'eat' && cat(p) !== 1) return false
  if (g === 'walk' && !['arbat', 'tsar'].includes(p.id) && !['Парк', 'Улицы', 'Сквер'].includes(p.kind))
    return false
  if (g === 'talk' && !(cat(p) === 1 && p.noise === 0 && p.crowd === 'Мало людей' && p.music !== 'Громкая'))
    return false
  if (g === 'study' && !(p.noise === 0 && [1, 3].includes(cat(p)) && ['Мало людей', 'Умеренно'].includes(p.crowd)))
    return false
  if (g === 'rest' && !p.quiet) return false
  if (g === 'art' && cat(p) !== 2) return false
  if (f.area && p.area !== f.area && p.district !== f.area) return false
  if (f.noise && noiseNames[p.noise] !== f.noise) return false
  if (f.music) {
    const idx = choices.music[1].indexOf(f.music)
    if (
      !(idx === 0
        ? ['Тихая', 'Не отмечена', 'Не было'].includes(p.music)
        : idx === 1
          ? ['Тихая', 'Не было'].includes(p.music)
          : idx === 2
            ? p.music === 'Не отмечена'
            : p.music === 'Не было')
    )
      return false
  }
  if (f.people && p.crowd !== f.people) return false
  if (
    f.light &&
    ![p.light.slice(0, 4).toLowerCase(), ...(p.light.includes('дневной') ? ['днев'] : [])].includes(
      f.light.slice(0, 4).toLowerCase(),
    )
  )
    return false
  if (
    (f.quiet && !p.quiet) ||
    (f.flicker && p.flicker !== 'Нет') ||
    (f.smell && !p.smell?.startsWith('Не заметил') && !p.smell?.startsWith('Выраженных')) ||
    (f.same && (!when || p.period !== predict(when))) ||
    (f.guide && !p.source)
  )
    return false
  return true
}
function results(f = filters, g = goal) {
  const query = textMatch(q.value)
  let a = places.filter((p) => {
    if (showFav)
      return fav.includes(p.id) && (!query || textMatch(p.name + p.addr + p.area + p.city).includes(query))
    if (p.personal || p.city !== city || (category && cat(p) !== category) || !passes(p, f, g)) return false
    return (
      !query ||
      textMatch(
        [p.name, p.kind, p.addr, p.area, p.district, p.tags, p.feature, p.city, catnames[cat(p)]].join(' '),
      ).includes(query)
    )
  })
  if (sort === 'quiet') a.sort((a, b) => a.noise - b.noise)
  if (sort === 'abc') a.sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  if (sort === 'near' && myPos) a.sort((a, b) => distance(a) - distance(b))
  if (sort === 'best' && when)
    a.sort((a, b) => Number(b.period === predict(when)) - Number(a.period === predict(when)))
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
  const match = when && p.period === predict(when),
    d = distance(p)
  const extra = showFav && p.city !== city ? p.city : p.area
  const level = p.source ? p.feature : noiseNames[p.noise]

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
      ? '<span class="crowd">' + ic('UsersRound', 15) + esc(p.crowd) + '</span>'
      : '') +
    '</span>' +
    '<span class="last">' +
    (match
      ? ic('Clock', 15) + 'Отзыв за это время'
      : p.source || p.light === 'Нет данных'
        ? ic('MapPin', 15) + esc(p.addr)
        : ic('Sun', 16) + esc(p.light) + ' свет') +
    '</span></span></button>' +
    heart(p) +
    '</article>'
  )
}
function drawLegend() {
  const key = noiseNames.map((n, i) => '<span>' + noiseMark(i, 15) + n + '</span>').join('')
  $('#legend').innerHTML = noiseMode
    ? action('info', key, 'legend', 'title="Уровень шума и информация о сервисе"') +
      iconBtn('noiseview', 'Вернуть значки мест', 'X', 19, 'cancelSignal')
    : action('noiseview', ic('AudioLines', 19) + 'Шум на карте', 'showSignal', 'aria-pressed="false"') +
      iconBtn('info', 'О карте и сервисе', 'Info', 18, 'aboutMap')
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
    iconBtn(
      'favs',
      'Избранное',
      'Heart',
      22,
      'favorite ' + (showFav ? 'on' : '') + (plans.some((p) => p.remind && !p.answer) ? ' dot' : ''),
    )
  $('#glass').innerHTML = ic('Search', 22)
  $('#clear').innerHTML = ic('X', 19)
  $('#clear').hidden = !q.value
  $('#filters').innerHTML = ic('SlidersHorizontal', 23) + (c ? '<b>' + c + '</b>' : '')
  $('#when').innerHTML =
    action('date', ic('CalendarDays', 18) + dateName(when) + chevron, 'pill ' + (when ? 'active' : '')) +
    action(
      'goal',
      ic(goal ? goals[goal][1] : 'MessageCircle', 18) +
        '<span>' +
        (goal ? goals[goal][3] : 'Цель визита') +
        '</span>' +
        chevron,
      'pill ' + (goal ? 'active' : ''),
      'aria-label="Цель визита' + (goal ? ' · ' + esc(goals[goal][3]) + ' · ' + esc(goals[goal][0]) : '') + '"',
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
    action('cat:5', ic('Ellipsis', 18) + 'Другие', 'chip optional ' + (category === 5 ? 'chosen' : ''))
  $('#controls').innerHTML =
    iconBtn('layers', 'Вид карты', 'Layers', 22, 'tool layers') +
    '<div class="zoom">' +
    iconBtn('plus', 'Приблизить', 'Plus', 24, 'tool') +
    iconBtn('minus', 'Отдалить', 'Minus', 24, 'tool') +
    '</div>' +
    iconBtn('geo', 'Моё местоположение', 'Navigation', 22, 'tool geo') +
    iconBtn('fit', 'Все результаты на карте', 'Maximize', 20, 'tool fit')
  drawLegend()
  $('#foot').innerHTML =
    action('maptab', ic('Map', 23) + 'Карта', 'navitem' + (showFav ? '' : ' current')) +
    action('add', ic('CirclePlus', 24) + 'Добавить место', 'navitem') +
    action(
      'profile',
      ic('UserRound', 23) + 'Моё',
      'navitem' + (showFav ? ' current' : '') + (plans.some((p) => p.remind && !p.answer) ? ' dot' : ''),
    )
  panel.classList.toggle('favmode', showFav)
}
function updateList(fit = false, keep = false) {
  let list = results(),
    y = $('#results').scrollTop
  current = list
  $('#clear').hidden = !q.value
  const heading = showFav
    ? 'Избранное'
    : q.value
      ? 'Результаты'
      : goal || category || Object.keys(filters).length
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
  const pending = plans.find(
    (v) => !v.answer && v.due <= Date.now() && !read('hide' + v.id, false) && find(v.place),
  )
  const prompt = pending
    ? '<div class="feedbackline">' +
      action(
        'feedback:' + pending.id,
        ic('MessageCircle', 19) +
          '<span>Как прошёл визит?<small>' +
          esc(find(pending.place).name) +
          '</small></span>',
        'rowlink',
      ) +
      iconBtn('skip:' + pending.id, 'Скрыть вопрос', 'X', 19) +
      '</div>'
    : ''
  const plansRow =
    showFav && plans.length
      ? action('inbox', ic('CalendarDays') + 'Мои встречи · ' + plans.length + ic('ChevronRight'), 'rowlink')
      : ''
  $('#results').innerHTML =
    prompt +
    plansRow +
    (list.length
      ? list.map(card).join('')
      : '<div class="empty">' +
        ic(showFav ? 'Heart' : 'Search', 32) +
        '<h2>' +
        (showFav ? 'Здесь пока пусто' : 'Мест с такими условиями пока нет') +
        '</h2><p>' +
        (showFav
          ? 'Нажмите на сердечко в карточке места, чтобы вернуться к нему позже.'
          : 'Попробуйте другой район, время или менее строгие фильтры.') +
        '</p>' +
        action('reset', showFav ? 'Все места' : 'Сбросить условия', 'soft') +
        '</div>') +
    action('info', ic('Info', 17) + 'О данных и сервисе', 'bottomlink')
  $('#results').scrollTop = keep ? y : 0
  cart.show(list, focusId, low)
  if (fit && list.length)
    cart.fit(list, !q.value && !category && !goal && !Object.keys(filters).length && !showFav)
}
function render(fit = false, keep = false) {
  persist()
  drawHead()
  updateList(fit, keep)
  tgBack()
}
function setHeight(h) {
  view = h
  root.dataset.size = h
  requestAnimationFrame(() => cart.refresh())
  tgBack()
}
function reset() {
  q.value = ''
  showFav = false
  filters = {}
  goal = ''
  category = 0
  when = null
  sort = 'best'
  leavePlace(false)
  render(true)
  setHeight('mid')
}
function leavePlace(redraw = true) {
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
  if (mobile()) setHeight('mid')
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
function timeHint(p, w) {
  if (p.period === 'Время не указано') return 'Время визита не указано · ' + p.date
  if (!w) return p.period ? 'Наблюдение · ' + p.period.toLowerCase() + ' · ' + p.date : 'Рекомендации площадки'
  return p.period === predict(w)
    ? 'Есть отзыв за это время суток. Условия могут измениться.'
    : p.period
      ? 'Отзыв оставили по итогам визита ' +
        p.period.toLowerCase() +
        '. Для выбранного времени наблюдений пока нет.'
      : 'Для выбранного времени наблюдений пока нет.'
}
function openPlace(id, recenter = true) {
  const p = find(id)
  if (!p) return
  clearTimeout(typing)
  if (!focusId) {
    lastY = $('#results').scrollTop
    cart.map._prior = { center: cart.map.getCenter(), zoom: cart.map.getZoom() }
  }
  focusId = id
  panel.classList.add('inspecting')
  root.classList.add('openplace')
  const detail = $('#detail')
  detail.hidden = false
  detail.classList.toggle('noPic', hidePictures)
  if (recenter && mobile()) setHeight('full')
  const src = p.photos?.length,
    guide = p.source,
    known = plans.find((x) => x.place === id)
  const metrics = [
    ['AudioLines', 'Шум', p.noise === 4 ? 'Нет данных' : p.id === 'ges2' ? 'Тихая комната' : noiseNames[p.noise]],
    ['Sun', 'Свет', p.light],
    ['UsersRound', 'Людность', p.crowd],
  ]
  detail.innerHTML =
    '<div class="detailbar">' +
    iconBtn('back', 'Назад к списку', 'ArrowLeft', 24) +
    heart(p) +
    iconBtn('share:' + id, 'Поделиться местом', 'Share', 21) +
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
    (p.point
      ? action(
          'route:' + id,
          ic('MapPin', 17) + '<span>' + esc(p.addr) + '</span>' + ic('ExternalLink', 16),
          'address',
        )
      : '<p>' + esc(p.addr) + '</p>') +
    '<div class="destination">' +
    venueLinks(p) +
    '</div>' +
    (guide
      ? action('guide', ic('BookOpen', 18) + 'Подготовиться к визиту' + ic('ChevronDown', 17), 'jumpGuide')
      : '') +
    '<div class="metrics">' +
    metrics
      .map(([i, k, v]) => '<div>' + ic(i, 20) + '<span>' + k + '</span><b>' + esc(v) + '</b></div>')
      .join('') +
    '</div>' +
    (p.source && p.noise === 3 ? '<p class="caption">Условия указаны для отдельных зон.</p>' : '') +
    '<section class="summary"><h2>' +
    esc(p.feature) +
    '</h2><p>' +
    esc(p.note) +
    (id === 'tsar' ? ' Об уровне шума в парке данных пока нет.' : '') +
    '</p><small>' +
    esc(p.personal ? 'Ваше наблюдение' : timeHint(p, null)) +
    '</small></section>' +
    (guide
      ? guideLinks(p)
      : '<h3>Что ещё заметили</h3>' +
        [
          ['Music2', 'Музыка', p.music],
          ['Volume1', 'Источники звука', p.sound],
          ['Lightbulb', 'Мерцание', p.flicker],
          ['Wind', 'Запахи', p.smell],
          ['Volume1', 'Место потише', p.quietDetail],
          ['Navigation', 'Ориентироваться', p.navigation],
          ['Map', 'Ориентиры', p.aids],
          ['Heart', 'Комфорт', p.comfort ? p.comfort + ' из 5' : ''],
          ['CalendarDays', 'Визит на момент ответа', p.recency],
        ]
          .filter((v) => v[2])
          .map(([i, k, v]) => '<div class="row"><span>' + ic(i, 17) + k + '</span><b>' + esc(v) + '</b></div>')
          .join('') +
        (p.music === 'Не отмечена'
          ? '<p class="caption">Музыку не отметили в анкете. Это не гарантирует её отсутствие.</p>'
          : '')) +
    action(
      'plan:' + id,
      ic('CalendarDays', 19) + (when ? dateName(when, p.city) : 'Выбрать время') + ic('ChevronRight', 18),
      'rowlink',
    ) +
    (when ? '<p class="caption">' + timeHint(p, when) + '</p>' : '') +
    (config.photoUpload && !standalone && !p.personal
      ? action('upload:' + id, ic('Image', 19) + 'Добавить фото' + ic('ChevronRight', 18), 'rowlink')
      : '') +
    action(
      'feedback:' + (known?.id || 'at_' + id),
      ic('MessageCircle', 18) +
        ((known ? known.answer : read('response' + id, 0))
          ? 'Ответ сохранён'
          : 'Уже были здесь? Оценить информацию'),
      'bottomlink',
    ) +
    '</div>' +
    '</div><div class="detailfoot">' +
    action(
      known ? 'visit:' + known.id : 'plan:' + id,
      ic(known ? 'CalendarDays' : 'Check') + (known ? 'Моя встреча' : 'Выбрать место'),
      'primary',
    ) +
    iconBtn('onmap', 'Показать место на карте', 'Map', 22, 'soft') +
    '</div>'
  cart.show(current.some((v) => v.id === id) ? current : [...current, p], id, low)
  if (recenter) {
    requestAnimationFrame(() => {
      cart.refresh()
      if (p.point) cart.fit([p])
    })
  }
  const scroll = $('.detailbody')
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
    root.classList.remove('welcoming')
    put('lakeIntro', true)
    const here = new URL(location.href)
    if (here.searchParams.has('onboarding')) {
      here.searchParams.delete('onboarding')
      try {
        history.replaceState(history.state, '', here.href)
      } catch {}
    }
  }
  modal.dataset.screen = ''
  modal.close()
  tgBack()
}
function back() {
  if (modal.open && modal.dataset.screen === 'add' && surveyForm.canBack) surveyForm.prev()
  else if (modal.open) close()
  else if (focusId) leavePlace()
  else if (showFav) {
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
const input = (id, label, type = 'text', value = '', opts = '') =>
  '<label class="field">' +
  label +
  '<input type="' +
  type +
  '" id="' +
  id +
  '" value="' +
  esc(value) +
  '" ' +
  opts +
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
    .filter(([k]) => when || k !== 'same')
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
function showTime(id = '', edit = '') {
  const p = find(id),
    plan = byId(edit),
    c = p?.city || city
  let v = plan ? localTime(c, plan.at) : when && timestamp(when, c) > Date.now() ? when : proposed(c)
  let start = localTime(c).date
  const calendar =
    '<div class="wrap day">' +
    [0, 1, 2]
      .map((d, i) => {
        const a = localTime(c, Date.now() + d * 86400000).date
        return action(
          'day:' + a,
          i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : fmtDate(a),
          'choice ' + (v.date === a ? 'active' : ''),
        )
      })
      .join('') +
    '</div><div class="two">' +
    input(
      'day',
      'Дата',
      'date',
      v.date,
      'min="' + start + '" max="' + localTime(c, Date.now() + 365 * 86400000).date + '"',
    ) +
    input('time', 'Время', 'time', v.time) +
    '</div>'
  const zones = [...new Set([...(p?.zones || []), 'Уточнить на месте'])]
  dialog(
    id ? 'plan' : 'date',
    id ? (edit ? 'Изменить встречу' : 'Запланировать визит') : 'Дата и время',
    (p ? '<h3>' + esc(p.name) + '</h3>' : '') +
      '<p class="caption">Местное время · ' +
      esc(c) +
      '</p>' +
      calendar +
      (p
        ? select('zone', 'Где встретиться', zones, plan?.zone || zones[0]) +
          input(
            'myzone',
            'Другая зона, если нужно',
            'text',
            plan && !zones.includes(plan.zone) ? plan.zone : '',
            'maxlength="65" placeholder="Например, столик у окна"',
          ) +
          '<p class="hint" id="observation">' +
          timeHint(p, v) +
          '</p>' +
          check(
            'remind',
            'Напомнить об отзыве',
            config.reminders
              ? 'Сообщение от бота в Telegram после визита.'
              : 'Внутри приложения, когда вы его откроете после визита.',
            !!plan?.remind,
          ) +
          '<div id="delaybox" ' +
          (plan?.remind ? '' : 'hidden') +
          '>' +
          select(
            'delay',
            'После начала визита',
            ['Через 1 час', 'Через 2 часа', 'Через 3 часа'],
            plan?.delay === 1 ? 'Через 1 час' : plan?.delay === 3 ? 'Через 3 часа' : 'Через 2 часа',
          ) +
          '<small>С 22:00 до 09:00 напоминания отложены до утра.</small></div><p class="caption">План сохраняется без бронирования. Проверьте часы работы перед поездкой.</p>'
        : '<p class="hint">Сначала покажем места с отзывами за выбранное время суток. День и время сохранятся для встречи.</p>') +
      '<p class="formerror" role="alert"></p>',
    id
      ? submit('savevisit:' + id + ':' + edit, 'Сохранить встречу')
      : action('undate', 'Сбросить', 'textbutton') + submit('setdate', 'Применить'),
  )
  modal.onchange = () => {
    if (p) {
      $('#delaybox').hidden = !$('#remind').checked
      $('#observation').textContent = timeHint(p, { time: $('#time').value })
    }
    for (const b of modal.querySelectorAll('.day button'))
      b.classList.toggle('active', b.dataset.do === 'day:' + $('#day').value)
  }
}
function formTime(c) {
  const v = { date: $('#day').value, time: $('#time').value }
  if (!v.time || !v.date || !$('#day').checkValidity() || timestamp(v, c) <= Date.now()) {
    $('.formerror').textContent = 'Выберите будущее время в пределах года.'
    return
  }
  return v
}
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
async function saveVisit(id, edit) {
  const p = find(id),
    v = formTime(p.city)
  if (!v) return
  const prev = byId(edit)
  let entry = {
    id: prev?.id || uid(),
    place: id,
    zone: $('#myzone').value.trim() || $('#zone').value,
    remind: $('#remind').checked,
    at: timestamp(v, p.city),
    delay: $('#delay').selectedIndex + 1,
  }
  let t = entry.at + entry.delay * 3600000,
    hm = localTime(p.city, t)
  if (hm.time >= '22:00' || hm.time < '09:00')
    t = timestamp(
      { date: hm.time >= '22:00' ? localTime(p.city, t + 86400000).date : hm.date, time: '09:00' },
      p.city,
    )
  entry.due = t
  if (entry.remind && config.reminders && tg?.isVersionAtLeast('6.9')) {
    try {
      const ok = await new Promise((r) => tg.requestWriteAccess(r))
      if (!ok) entry.localOnly = true
    } catch {
      entry.localOnly = true
    }
  }
  await sync(entry)
  put('seen' + entry.id, false)
  put('hide' + entry.id, false)
  when = v
  persist()
  if (focusId === id) openPlace(id, false)
  else render(false, true)
  visit(entry.id)
}
async function sync(entry, remove = false) {
  if (!standalone) {
    const res = await request('visits', { ...entry, remove })
    if (!remove) Object.assign(entry, res)
  }
  plans = plans.filter((x) => x.id !== entry.id)
  if (!remove) plans.unshift(entry)
  persist()
}
function visit(id) {
  const v = byId(id),
    p = find(v?.place)
  if (!p) return
  let when = localTime(p.city, v.at),
    rem = localTime(p.city, v.due)
  dialog(
    'visit',
    'Моя встреча',
    '<div class="ticket"><div class="eyebrow">' +
      ic('CircleCheck') +
      'План сохранён</div><h2>' +
      esc(p.name) +
      '</h2><p>' +
      esc(p.city) +
      ' · ' +
      esc(p.addr) +
      '</p><div>' +
      ic('CalendarDays') +
      dateName(when, p.city) +
      '</div><div>' +
      ic('MapPin') +
      esc(v.zone) +
      '</div></div>' +
      '<div class="planrow">' +
      (v.answer
        ? action('plan:' + v.place, ic('Plus', 17) + 'Новая встреча', 'textbutton')
        : action('edit:' + id, ic('Pencil', 17) + 'Изменить', 'textbutton')) +
      action('remove:' + id, ic('Trash2', 17) + 'Удалить', 'textbutton') +
      '</div>' +
      (v.answer
        ? '<p class="hint">Ответ сохранён. Спасибо!</p>'
        : '<div class="hint"><b>' +
          ic(v.remind ? 'Bell' : 'BellOff', 17) +
          (v.remind ? 'Напоминание · ' + dateName(rem, p.city) : 'Напоминание выключено') +
          '</b><p>' +
          (v.remind
            ? config.reminders && !v.localOnly
              ? 'Бот напишет в Telegram.'
              : 'Вопрос появится при открытии приложения.'
            : 'Можно включить его в настройках встречи.') +
          '</p>' +
          action('toggle:' + id, v.remind ? 'Отключить' : 'Настроить', 'textbutton') +
          '</div>' +
          action('feedback:' + id, 'Уже были здесь? Ответить на вопрос' + ic('ChevronRight', 18), 'rowlink')) +
      '<p class="caption">Это план визита. Столик и билеты не забронированы.</p>',
    submit('invite:' + id, ic('Share', 20) + 'Поделиться встречей'),
  )
}
function inbox() {
  dialog(
    'inbox',
    'Встречи и напоминания',
    plans.length
      ? plans
          .slice()
          .sort((a, b) => a.at - b.at)
          .map((v) => {
            const p = find(v.place)
            if (!p) return ''
            return action(
              'visit:' + v.id,
              ic(v.answer ? 'CircleCheck' : v.remind ? 'Bell' : 'CalendarDays') +
                '<span><b>' +
                esc(p.name) +
                '</b><small>' +
                dateName(localTime(p.city, v.at), p.city) +
                ' · ' +
                (v.answer ? 'Ответ сохранён' : v.remind ? 'С напоминанием' : 'Без напоминания') +
                '</small></span>' +
                ic('ChevronRight', 19),
              'rowlink',
            )
          })
          .join('')
      : '<div class="empty">' +
          ic('CalendarDays', 35) +
          '<h3>Пока нет встреч</h3><p>Откройте карточку места, выберите время и зону. При сохранении можно включить напоминание об отзыве.</p></div>',
    submit('close', 'Готово'),
  )
}
function feedback(id) {
  const v = byId(id),
    p = find(v?.place || id.slice(3)),
    answered = v?.answer || (!v && read('response' + p?.id, 0))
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
function checkDue() {
  if (document.hidden || modal.open || q === document.activeElement) return
  let due = plans.find(
    (v) => v.remind && !v.answer && v.due <= Date.now() && !read('seen' + v.id, false) && find(v.place),
  )
  if (!due) return
  const time = localTime(find(due.place).city).time
  if (time >= '22:00' || time < '09:00') return
  put('seen' + due.id, true)
  feedback(due.id)
}
function share(id, invite = false) {
  const v = invite ? byId(id) : null,
    p = find(v?.place || id)
  let url = p.point
    ? 'https://www.openstreetmap.org/?mlat=' + p.point[0] + '&mlon=' + p.point[1] + '#map=17/' + p.point.join('/')
    : ''
  if (config.bot && !p.personal) url = 'https://t.me/' + config.bot + '?startapp=' + p.id
  const text =
    (v
      ? 'Предлагаю встретиться в «' +
        p.name +
        '» · ' +
        fmtDate(localTime(p.city, v.at).date) +
        ', ' +
        localTime(p.city, v.at).time +
        ' (' +
        p.city +
        ').\n' +
        v.zone
      : '«' + p.name + '» · ' + p.city) +
    '\n' +
    p.addr +
    '\n' +
    url
  dialog(
    'share',
    v ? 'Пригласить на встречу' : 'Поделиться местом',
    '<p class="hint pre" id="invite">' +
      esc(text) +
      '</p>' +
      action('copy', ic('Copy') + 'Скопировать текст', 'rowlink') +
      (navigator.share ? action('systemshare', ic('Share') + 'Другие приложения', 'rowlink') : ''),
    submit('telegram', ic('Send', 19) + 'Отправить в Telegram'),
  )
}
const surveyForm = surveyUI({ dialog, modal, action, submit, read, put, offline: standalone, send: addSend })
function personalPlace(v, id) {
  return {
    id,
    name: v.pname,
    kind: v.pkind,
    city: v.pcity,
    area: v.pcity,
    addr: v.paddr,
    noise: noiseNames.indexOf(v.pnoise),
    period: v.pperiod,
    light: v.plight,
    crowd: v.pcrowd,
    music: v.pmusic,
    quiet: v.pquiet === 'Да',
    sound: v.sound,
    flicker: v.flicker,
    smell: v.smell,
    navigation: v.navigation,
    quietDetail: v.quietDetail,
    recency: v.recency,
    comfort: v.comfort,
    aids: v.aids,
    feature: standalone ? 'Сохранено на устройстве' : 'На проверке',
    note: v.pnote || 'Ваше наблюдение',
    personal: true,
    zones: [],
    date: fmtDate(localTime().date),
  }
}
async function addSend(answers, allow) {
  const id = uid()
  let data
  if (standalone) {
    put('observations', [...read('observations', []), { id, answers }])
    data = localSummary(answers, city)
  } else {
    const response = await request('suggest', { id, answers, city })
    data = response.submission
  }
  if (!allow) {
    dialog(
      'thanks',
      standalone ? 'Ответы сохранены' : 'Спасибо за наблюдение!',
      '<p>' +
        (standalone
          ? 'Ответы сохранены только на устройстве. В исследование они не отправлены.'
          : 'Ответы будут использованы только для внутреннего исследования «тише».') +
        ' На карте они не появятся.</p>',
      submit('close', 'Готово'),
    )
    return
  }
  const p = personalPlace(data, id)
  local.unshift(p)
  places.unshift(p)
  fav.unshift(p.id)
  persist()
  dialog(
    'thanks',
    standalone ? 'Место сохранено' : 'Спасибо за наблюдение!',
    '<p>' +
      (standalone
        ? 'В автономной версии место доступно только на этом устройстве.'
        : 'Наблюдение отправлено на проверку. До публикации оно доступно только вам и команде «тише».') +
      ' Вы найдёте его в избранном.</p>',
    submit('favsnew', 'Открыть избранное'),
  )
}
function info() {
  dialog(
    'info',
    'О карте «тише»',
    '<p>Ищите места по уровню шума, освещению и числу посетителей. В карточках собраны анонимные наблюдения и рекомендации самих площадок.</p><h3>Метки на карте</h3>' +
      [
        'Можно говорить обычным голосом',
        'Слышен фоновый шум',
        'Приходится повышать голос',
        'Условия зависят от зоны',
        'Шум не оценивали',
      ]
        .map(
          (t, i) =>
            '<div class="key">' + noiseMark(i, 20) + '<b>' + noiseNames[i] + '</b><span>' + t + '</span></div>',
        )
        .join('') +
      '<p>По умолчанию значки показывают тип места. Нажмите «Шум на карте», чтобы увидеть уровень шума. Цифра на метке показывает, сколько мест рядом. Нажмите, чтобы приблизить карту.</p><h3>Откуда данные</h3><p>Срез опроса «тише» за ноябрь и декабрь 2026 года. Оценки описывают конкретный визит. Прогнозов и замеров в реальном времени нет. Отсутствие сведений не означает отсутствие раздражителя.</p><p>Для музеев ссылки на источники приведены в карточках. Волны и значок категории означают, что снимка пока нет. Нажмите на подпись фото, чтобы открыть снимок и узнать автора.</p>' +
      (config.downloads
        ? '<a class="source" href="downloads/tishe.zip" download>Скачать исходный код · ZIP</a><a class="source" href="downloads/tishe.html" download>Скачать автономную версию · HTML</a>'
        : '') +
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
    case 'onmap':
      if (mobile()) setHeight(view === 'full' ? 'mid' : 'full')
      cart.refresh()
      if (find(focusId)?.point) cart.fit([find(focusId)])
      break
    case 'maptab':
      if (showFav) {
        showFav = false
        q.value = ''
        render(true)
        setHeight('mid')
      } else if (mobile()) setHeight(view === 'mini' ? 'mid' : 'mini')
      else cart.fit(current, true)
      break
    case 'profile': {
      const nav = (cmd, icon, text, sub = '') =>
        action(
          cmd,
          ic(icon, 21) + '<span>' + text + '</span><small>' + esc(sub) + '</small>' + ic('ChevronRight', 18),
          'rowlink',
        )
      dialog(
        'profile',
        'моё',
        '<div class="myShortcuts">' +
          action(
            'favsnew',
            ic('Heart', 24) + '<span>Избранное</span><b>' + fav.filter(find).length + '</b>',
            'shortcut',
          ) +
          action('inbox', ic('CalendarDays', 24) + '<span>Встречи</span><b>' + plans.length + '</b>', 'shortcut') +
          '</div>' +
          nav('city', 'MapPin', 'Город', city) +
          nav('goal', 'MessageCircle', 'Цель визита', goal ? goals[goal][3] : 'Любая') +
          nav('inbox', 'Bell', 'Напоминания', String(plans.filter((p) => p.remind && !p.answer).length)) +
          nav('layers', 'Layers', 'Вид карты и фото') +
          nav('privacy', 'Settings2', 'Конфиденциальность') +
          nav('info', 'Info', 'О сервисе'),
      )
      break
    }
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
        focusId ? (view === 'full' ? 'mid' : 'full') : view === 'full' ? 'mid' : view === 'mini' ? 'mid' : 'full',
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
    case 'favsnew':
    case 'favs':
      close()
      leavePlace(false)
      showFav = a === 'favsnew' || !showFav
      q.value = ''
      render(true)
      setHeight(showFav ? 'full' : 'mid')
      break
    case 'clear':
      q.value = ''
      updateList(true)
      q.focus()
      break
    case 'cat':
      leavePlace(false)
      showFav = false
      category = Number(k)
      if (
        !category ||
        !places.some((p) => p.city === city && !p.personal && cat(p) === category && passes(p, {}, goal))
      )
        goal = ''
      render(true)
      setHeight('mid')
      break
    case 'guide': {
      if (mobile()) setHeight('full')
      const target = $('.visit-guide')
      const pane = $('.detailbody')
      pane.scrollTop += target.getBoundingClientRect().top - pane.getBoundingClientRect().top - 70
      $('#guideTitle').focus({ preventScroll: true })
      break
    }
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
    case 'setgoal':
      intent = k === intent ? '' : k
      refreshGoal()
      break
    case 'confirmgoal': {
      const empty = !goalResults().length
      if (city !== destination || empty) {
        filters = {}
        when = null
      }
      city = destination
      goal = empty ? '' : intent
      q.value = ''
      category = 0
      showFav = false
      close()
      leavePlace(false)
      render(true)
      setHeight('mid')
      break
    }
    case 'date':
      showTime()
      break
    case 'setdate': {
      const v = formTime(city)
      if (v) {
        when = v
        close()
        render(true)
      }
      break
    }
    case 'undate':
      when = null
      delete filters.same
      close()
      render(true)
      break
    case 'day':
      $('#day').value = k
      modal.onchange()
      break
    case 'open':
      openPlace(k)
      break
    case 'plan':
      showTime(k)
      break
    case 'edit':
      showTime(byId(k).place, k)
      break
    case 'savevisit':
      await saveVisit(k, i)
      break
    case 'inbox':
      inbox()
      break
    case 'visit':
      visit(k)
      break
    case 'remove':
      dialog(
        'remove',
        'Удалить встречу?',
        '<p>План и напоминание будут удалены.</p>',
        action('visit:' + k, 'Отмена', 'soft') + submit('delete:' + k, 'Удалить'),
      )
      break
    case 'delete':
      await sync(byId(k), true)
      if (focusId) openPlace(focusId, false)
      drawHead()
      inbox()
      break
    case 'toggle': {
      let v = byId(k)
      if (!v.remind) showTime(v.place, k)
      else {
        await sync({ ...v, remind: false })
        visit(k)
        drawHead()
      }
      break
    }
    case 'feedback':
      feedback(k)
      break
    case 'later':
      close()
      break
    case 'skip':
      put('hide' + k, true)
      updateList(false, true)
      break
    case 'answer': {
      let v = byId(k),
        place = v?.place || k.slice(3)
      if (!standalone) await request('answer', { id: k, place, answer: Number(i) })
      if (v) {
        v.remind = false
        v.answer = Number(i)
        persist()
      } else put('response' + place, Number(i))
      if (focusId) openPlace(focusId, false)
      else updateList(false, true)
      drawHead()
      dialog(
        'thanks',
        'Спасибо за ответ!',
        '<p>' +
          answers[i - 1] +
          '</p><p class="caption">Ответ сохранён. По этому визиту напоминаний больше не будет.</p>',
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
      surveyForm.open()
      break
    case 'sendplace':
      await surveyForm.finish()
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
        dialog('upload', 'Добавить фото', uploadForm(find(k)), submit('sendphoto:' + k, 'Отправить на проверку'))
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
          (standalone
            ? 'Это автономная версия. Встречи, новые места и ответы сохраняются на этом устройстве.'
            : 'Сервис хранит планы встреч, добровольные ответы, фото и заявки в базе. Бот использует ID Telegram для включённых напоминаний. Перед отправкой можно проверить текст приглашения.') +
          '</p>' +
          action('wipe', 'Удалить мои данные', 'rowlink'),
      )
      break
    case 'wipe':
      dialog(
        'wipe',
        'Очистить данные?',
        '<p>Встречи, ответы, ваши фото, заявки, избранное и настройки будут удалены.</p>',
        action('close', 'Отмена', 'soft') + submit('erase', 'Удалить'),
      )
      break
    case 'erase':
      if (!standalone) await request('me', null, 'DELETE')
      Object.keys(localStorage)
        .filter((k) => k.startsWith('tishe:' + owner))
        .forEach((k) => localStorage.removeItem(k))
      location.reload()
      break
    case 'share':
      share(k)
      break
    case 'invite':
      share(k, true)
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
        'https://www.openstreetmap.org/?mlat=' +
        p.point[0] +
        '&mlon=' +
        p.point[1] +
        '#map=18/' +
        p.point.join('/')
      if (telegram) tg.openLink(link)
      else window.open(link, '_blank', 'noopener')
      break
    }
    case 'noiseview': {
      const focusMode = b.matches(':focus-visible') && !modal.open
      noiseMode = !noiseMode
      put('noiseMode', noiseMode)
      drawLegend()
      cart.mode(noiseMode)
      if (focusMode) $('#legend [data-do="noiseview"]').focus({ preventScroll: true })
      break
    }
    case 'layers':
      dialog(
        'layers',
        'Вид карты',
        option('view:normal', 'Подробная карта', !low, 'Улицы, метро и названия мест', 'Map') +
          option('view:low', 'Меньше подписей', low, 'Метки мест и районы', 'Leaf') +
          check('showNoise', 'Шум на карте', 'Показывать уровень шума вместо типа места', noiseMode) +
          check('hideImages', 'Скрыть фотографии', 'В списке и карточках мест', hidePictures) +
          action('info', 'О карте и источниках' + ic('Info', 17), 'rowlink'),
      )
      $('#showNoise').onchange = (e) => perform('noiseview', e.target)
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
  if (link && telegram && link.protocol === 'https:' && tg.isVersionAtLeast('6.1') && !e.metaKey && !e.ctrlKey) {
    try {
      tg.openLink(link.href)
      e.preventDefault()
    } catch {}
    return
  }
  const b = e.target.closest('button[data-do]')
  if (!b || loading) return
  const cmd = b.dataset.do
  const wait = /^(savevisit|sendphoto|sendplace|answer|erase|delete|toggle)\b/.test(cmd)
  if (wait) {
    loading = true
    b.disabled = true
    b.setAttribute('aria-busy', 'true')
  }
  try {
    await perform(cmd, b)
  } catch (err) {
    if (err.name === 'AbortError') return
    const p = modal.querySelector('.formerror') || document.createElement('p')
    p.className = 'formerror'
    p.textContent = err.message
    if (modal.open) modal.querySelector('.dialogbody').append(p)
    else notice(err.message)
    p.scrollIntoView({ block: 'nearest' })
  } finally {
    if (wait) {
      loading = false
      b.disabled = false
      b.removeAttribute('aria-busy')
    }
  }
})
modal.addEventListener('cancel', (e) => {
  e.preventDefault()
  close()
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
    if (current.length) cart.fit(current, !q.value && !category && !goal && !Object.keys(filters).length)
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
let y0,
  base,
  dragging = false,
  ignoreTap = 0
const handle = $('#handle')
handle.onpointerdown = (e) => {
  y0 = e.clientY
  base = panel.offsetHeight
  dragging = true
  handle.setPointerCapture(e.pointerId)
}
handle.onpointermove = (e) => {
  if (!dragging) return
  let diff = y0 - e.clientY
  if (Math.abs(diff) > 6) {
    ignoreTap = Date.now()
    root.style.setProperty('--sheet', Math.max(104, Math.min(innerHeight - 64, base + diff)) + 'px')
  }
}
handle.onpointerup = handle.onpointercancel = (e) => {
  if (!dragging) return
  dragging = false
  root.style.removeProperty('--sheet')
  if (Math.abs(y0 - e.clientY) > 16) {
    ignoreTap = Date.now()
    setHeight(
      y0 > e.clientY
        ? view === 'mini' && y0 - e.clientY < innerHeight * 0.45
          ? 'mid'
          : 'full'
        : view === 'full' && e.clientY - y0 < innerHeight * 0.45
          ? 'mid'
          : 'mini',
    )
  }
}
handle.addEventListener('click', (e) => {
  if (Date.now() - ignoreTap < 350) e.stopPropagation()
})
async function init() {
  adaptTG()
  config = standalone ? demo : await request('catalog')
  if (!standalone) {
    const me = await request('me')
    plans = me.plans
    const allowed = new Set(me.submissions.map((v) => v.id))
    local = local.filter((p) => allowed.has(p.id))
    for (let v of me.submissions) {
      if (!local.some((x) => x.id === v.id)) local.push(personalPlace(v, v.id))
    }
    for (const a of me.replies) if (a.id.startsWith('at_')) put('response' + a.place, a.answer)
  }
  places = [...config.places, ...local]
  for (const place of config.places) place.photos = photosFor(place, config.photos)
  plans = plans.filter((v) => find(v.place))
  if (!Object.prototype.hasOwnProperty.call(goals, goal)) goal = ''
  if (!cityList().includes(city)) city = 'Москва'
  if (when && timestamp(when) < Date.now()) {
    when = null
    delete filters.same
  }
  root.dataset.size = 'mid'
  cart.mode(noiseMode)
  render(true)
  const start =
    (new URLSearchParams(location.search).get('review')
      ? 'review_' + new URLSearchParams(location.search).get('review')
      : null) ||
    tg?.initDataUnsafe?.start_param ||
    new URLSearchParams(location.search).get('place')
  if (start?.startsWith('review_') && byId(start.slice(7))) feedback(start.slice(7))
  else if (find(start)) {
    city = find(start).city
    reset()
    openPlace(start)
  }
  if (!start && new URLSearchParams(location.search).has('add')) {
    surveyForm.open()
  } else if (!start && config.downloads && new URLSearchParams(location.search).has('downloads')) {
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
        '<p class="caption">Откройте скачанный файл в современном браузере. В этой версии данные и напоминания остаются на устройстве.</p>',
      submit('close', 'К карте'),
    )
  } else if (!start && (!read('lakeIntro', false) || new URLSearchParams(location.search).has('onboarding')))
    chooseGoal(true)
  root.classList.remove('starting')
  checkDue()
  setInterval(checkDue, 30000)
  document.addEventListener('visibilitychange', checkDue)
  window.addEventListener('online', () => cart.refresh())
  let wide = !mobile()
  window.addEventListener('resize', () => {
    if (wide === mobile()) {
      wide = !mobile()
      cart.refresh()
      cart.fit(
        focusId ? [find(focusId)] : current,
        !focusId && !q.value && !category && !goal && !showFav && !Object.keys(filters).length,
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

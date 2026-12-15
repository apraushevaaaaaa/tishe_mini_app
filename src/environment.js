import { esc, ic, noiseNames } from './ui.js'

const unknown = 'Нет данных'
const label = (n) => (n === 3 ? 'Зависит от зоны' : noiseNames[n] || unknown)
const metric = (icon, title, value, extra = '') =>
  '<div><dt>' +
  ic(icon, 22) +
  title +
  '</dt><dd>' +
  esc(value || unknown) +
  '</dd>' +
  (extra ? '<dd class="context">' + esc(extra) + '</dd>' : '') +
  '</div>'

export function sensory(p) {
  const context =
    p.source && p.noise === 3 ? (p.id === 'ges2' ? 'Есть тихая комната' : 'Условия указаны для отдельных зон') : ''
  return (
    (p.community ? '<p class="origin">Добавлено пользователем</p>' : '') +
    '<section class="environment"><h2>Сенсорная среда</h2><dl>' +
    metric('AudioLines', 'Шум', p.noiseLabel || label(p.noise), context) +
    metric('Sun', 'Освещение', p.light) +
    metric('UsersRound', 'Людность', p.crowd) +
    '</dl></section>'
  )
}

const tips = {
  gallery: [
    'Где спокойнее?',
    'Залы 12, 14 и 15 · 2-й этаж',
    'Здесь минимальная сенсорная нагрузка. Обычно немного людей и мягкое или естественное освещение.',
    'На плане эти залы отмечены тёмно-зелёным. На третьем этаже есть залы с умеренной нагрузкой.',
  ],
  pushkin: [
    'Где спокойнее?',
    'Залы 3, 6 и 10 · 1-й этаж',
    'Музей рекомендует начать с одного из этих залов. Здесь минимальная сенсорная нагрузка, обычно немного людей и приглушённый или естественный свет.',
    'На стойке администраторов можно взять карту.',
  ],
  ges2: [
    'Тихая комната',
    '−1-й этаж · за гардеробом',
    'Комната для саморегуляции вмещает до двух человек. Здесь можно приглушить свет. Для встречи выберите другую зону.',
    'В комнате есть мягкие кресла, пледы и наушники.',
  ],
  tsar: [
    'Тихие зоны',
    'Таврический зал Большого дворца',
    'Попросите смотрителя открыть комнату для разгрузки. Об уровне шума в парке данных пока нет.',
    'По запросу выдают сенсорные сумки с наушниками, очками и игрушками.',
  ],
}
const blocks = (text) =>
  (text || '')
    .replace(/([.!?])\s+(?=[А-ЯЁA-Z])/gu, '$1\n')
    .split('\n')
    .map((part) => '<p>' + esc(part) + '</p>')
    .join('')
export function description(p) {
  if (p.community) return ''
  const [heading, key, main, extra] = tips[p.id] || ['Что важно знать', p.feature, p.note]
  const source = p.source
    ? 'Рекомендации площадки'
    : ['По оценкам посетителей', p.period, p.date].filter(Boolean).join(' · ')
  return (
    '<section class="overview"><h2>' +
    esc(heading) +
    '</h2>' +
    (key ? '<strong>' + esc(key) + '</strong>' : '') +
    blocks(main) +
    '<small>' +
    esc(source) +
    '</small>' +
    (extra ? '<details><summary>Подробнее</summary>' + blocks(extra) + '</details>' : '') +
    '</section>'
  )
}
export function secondary(p) {
  if (p.source || p.community) return ''
  const items = [
    ['Music2', 'Музыка', p.music],
    ['Volume1', 'Источники звука', p.sound],
    ['Lightbulb', 'Мерцание', p.flicker],
    ['Wind', 'Запахи', p.smell],
    ['Volume1', 'Место потише', p.quietDetail],
    ['Navigation', 'Ориентироваться', p.navigation],
    ['Map', 'Ориентиры', p.aids],
    ['Heart', 'Комфорт', p.comfort ? p.comfort + ' из 5' : ''],
    ['CalendarDays', 'Визит на момент ответа', p.recency],
  ].filter((v) => v[2])
  if (!items.length) return ''
  return (
    '<details class="other"><summary>Что ещё заметили</summary><dl>' +
    items.map(([i, k, v]) => metric(i, k, v === 'Не отмечена' ? unknown : v)).join('') +
    '</dl></details>'
  )
}
export function reports(p) {
  const r = p.reports
  if (!r) return ''
  const stamp = r.lastObserved ? ' · ' + esc(r.lastObserved) : ''
  return (
    '<section class="insights"><h2>По оценкам посетителей</h2><p>Оценок — ' +
    r.count +
    stamp +
    '</p><p class="context">Условия зависят от времени и зоны.</p>' +
    (p.community
      ? ''
      : '<p>Шум — ' + esc(r.noise) + '. Освещение — ' + esc(r.light) + '. Людность — ' + esc(r.crowd) + '.</p>') +
    '<p>Особенности — ' +
    esc(r.features) +
    '</p>' +
    (r.comments.length
      ? '<details><summary>Комментарии</summary>' +
        r.comments.map((c) => '<p>' + esc(c) + '</p>').join('') +
        '</details>'
      : '') +
    '</section>'
  )
}

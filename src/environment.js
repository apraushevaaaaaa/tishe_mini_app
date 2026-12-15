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

const lightText = (value) =>
  String(value || unknown).replace(
    /Мягкое|Естественное|Яркое|Мерцающее|Приглушённое|Умеренное искусственное/g,
    (word) =>
      ({
        Мягкое: 'Мягкий',
        Естественное: 'Естественный',
        Яркое: 'Яркий',
        Мерцающее: 'Мерцающий',
        Приглушённое: 'Приглушённый',
        'Умеренное искусственное': 'Умеренный искусственный',
      })[word],
  )
function compare(first, other) {
  if (!first || first === unknown) return other || unknown
  if (!other || other === unknown || first === other) return first
  return 'Оценки различаются'
}
export function sensory(p) {
  const r = p.reports?.traits
  const short = (v) => (v.includes(' · ') ? 'Оценки различаются' : v)
  const noise = short(compare(p.noiseLabel || label(p.noise), r?.noiseLabel))
  const light = short(compare(lightText(p.light), lightText(r?.light)))
  const crowd = short(compare(p.crowd, r?.crowd)).replace('Многолюдно', 'Много людей')
  return (
    (p.community ? '<small class="origin">Добавлено пользователем</small>' : '') +
    '<section class="environment"><h2>Сенсорная среда</h2><dl>' +
    metric('AudioLines', 'Шум', noise) +
    metric('Sun', 'Свет', light) +
    metric('UsersRound', 'Людность', crowd) +
    '</dl></section>'
  )
}

// Editorial summaries of the original catalog. Never render these as quotations.
const tips = {
  pena: [
    'Днём кофемашину едва слышно.',
    'Между столиками достаточно места.',
    'Отдельной тихой зоны не заметили.',
  ],
  koto: [
    'В зоне кафе есть диваны.',
    'Когда пришли другие гости, обстановка изменилась.',
    'В кафе живут кошки.',
  ],
  ges2: [
    'Тихая комната находится за гардеробом на −1-м этаже.',
    'Можно приглушить свет и взять наушники.',
    'Комната рассчитана на двух человек и предназначена для отдыха.',
  ],
  pushkin: ['На первом этаже спокойнее в залах 3, 6 и 10.', 'На стойке администраторов можно взять карту.'],
  remy: [
    'Слышны разговоры и оборудование.',
    'Рядом вокзал.',
    'Отзывы о тихой зоне расходятся. Уточните у персонала.',
  ],
  lib187: ['Вечером между полками было тесно.', 'В читальном зале в это время было тихо и пусто.'],
  bun: [
    'Открытое кафе в торговом центре.',
    'Из зала слышен шум торгового центра.',
    'Шум оценивали в наушниках с шумоподавлением.',
  ],
  gallery: [
    'На втором этаже спокойнее в залах 12, 14 и 15.',
    'На плане они отмечены тёмно-зелёным.',
    'На третьем этаже есть залы с умеренной нагрузкой.',
  ],
  garage: ['На выставочных этажах может быть шумно.', 'На стойке выдают наушники под залог документа.'],
  jewish: [
    'На сенсорной карте отмечены яркие экраны и людные зоны.',
    'Можно попросить сенсорную сумку с наушниками или берушами.',
  ],
  tsar: [
    'Комната для отдыха находится в Таврическом зале Большого дворца.',
    'Попросите смотрителя её открыть.',
    'По запросу выдают сенсорные сумки.',
  ],
  zotov: ['На входе можно взять сенсорную сумку.', 'На сайте есть социальная история о посещении.'],
  imp: ['На сайте есть социальная история и сведения об адаптированных экскурсиях.'],
  spar: ['От белого света ламп уставали глаза.', 'Количество людей меняется в течение дня.'],
  arbat: [
    'Наблюдение относится к обеим улицам. Метка приблизительная.',
    'Днём приходилось повышать голос.',
    'Летом слышен фонтан.',
  ],
  mega: ['Замечали мерцание света.', 'Было душно, смешивались запахи.', 'Сложно найти эскалаторы и туалеты.'],
  school: ['Из-за гула сложно различить отдельные звуки.', 'Днём было тесно.', 'Доступ в школу ограничен.'],
  green: [
    'Утром отметили отдельную тихую зону.',
    'Пахнет кофе и выпечкой.',
    'Адрес нужно уточнить перед визитом.',
  ],
  cucumbers: [
    'В дальней комнате есть общий рабочий стол.',
    'Музыка и шум мешали сосредоточиться.',
    'Приходилось использовать наушники.',
  ],
  smile: [
    'В зоне ожидания мягкий свет и негромкая музыка.',
    'В кабинете ярко, посетителю выдали защитные очки.',
    'Вход с улицы Решетникова.',
  ],
  lado: [
    'Шум сильно менялся от зоны к зоне.',
    'Утром было тесно, встречались резкие звуки.',
    'Свет может мерцать.',
  ],
  magnit: ['Свет мерцал.', 'Вечером была заметна смесь запахов выпечки, кофе и рыбы.'],
  pizza: ['Рядом остановка S-Bahn.', 'Днём в зале было три гостя.', 'Меню можно посмотреть заранее.'],
  charlie: ['На лекциях говорят без микрофонов.', 'К вечеру людей больше.', 'Слышны трамвай и кофемашина.'],
  frank: ['На втором этаже громкая музыка.', 'Красное освещение.', 'Сильный аромат диффузоров.'],
  happy: ['Зал небольшой.', 'Санузел было непросто найти.'],
  hostel: ['Освещение зависит от зоны.', 'В санузлах сильно пахнет диффузором.'],
  family: ['В гипермаркете особенно шумно и людно.', 'В торговом центре слышна музыка.'],
  ceh: ['У стойки выдачи не было резких звуков.', 'Метка на карте приблизительная.'],
}
function hint(text) {
  const icon = /наушник/i.test(text)
    ? 'Headphones'
    : /свет|ламп|ярк|мерц/i.test(text)
      ? 'Sun'
      : /звук|голос|шум|слыш|тих|музык/i.test(text)
        ? 'AudioLines'
        : /пах|запах|аромат|душно/i.test(text)
          ? 'Wind'
          : /люд|гост/i.test(text)
            ? 'UsersRound'
            : /зал|этаж|вход|карт|метк/i.test(text)
              ? 'Map'
              : 'Info'
  return '<li>' + ic(icon) + '<span>' + esc(text) + '</span></li>'
}
export function description(p) {
  const r = p.reports
  const list = [...(tips[p.id] || [])]
  const details = []
  if (!p.community && !list.length && p.note) list.push(p.note)
  const contexts = [...new Set((r?.entries || []).flatMap((a) => a.conditions || []))]
  if (contexts.length) list.unshift('Условия наблюдений — ' + contexts.join(', ').toLowerCase() + '.')
  if (r?.features && r.features !== unknown && r.features !== 'Ничего особенного') list.push(r.features)
  if (p.note && !p.community && p.note !== list.join(' ')) details.push(esc(p.note))
  if (!list.length) return ''
  const source = p.source
    ? r
      ? 'Рекомендации площадки и отзывы посетителей'
      : 'Рекомендации площадки'
    : p.community
      ? 'По отзывам посетителей'
      : ['По наблюдениям посетителей', p.period].filter(Boolean).join(' · ')
  return (
    '<section class="overview"><h2>Перед посещением</h2><ul>' +
    list.slice(0, 4).map(hint).join('') +
    '</ul><small>' +
    esc(source) +
    '</small>' +
    (list.length > 4 || details.length
      ? '<details><summary>Подробнее о месте</summary>' +
        (list.length > 4 ? '<ul>' + list.slice(4).map(hint).join('') + '</ul>' : '') +
        details.map((t) => '<p>' + t + '</p>').join('') +
        '</details>'
      : '') +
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
    '<details class="other"><summary>Дополнительные сведения</summary><dl>' +
    items.map(([i, k, v]) => metric(i, k, v === 'Не отмечена' ? unknown : v)).join('') +
    '</dl></details>'
  )
}

export function reports(p) {
  const r = p.reports
  const entries = r?.entries || (r?.comments || []).map((text) => ({ text }))
  const items = [
    ...entries.filter(
      (v) =>
        v.text?.trim() ||
        v.date ||
        v.period ||
        v.conditions?.length ||
        [v.noise, ...(v.light || []), v.crowd].some((x) => x && x !== 'Не знаю'),
    ),
    ...(p.research || []),
  ]
  if (!items.length && !r) return ''
  const observations = items.map((v, i) => {
    const author = v.source === 'research' ? 'Участник исследования' : 'Посетитель'
    const when = [v.date, v.period, ...(v.conditions || [])].filter(Boolean).join(' · ')
    const facts = [
      ['Шум', v.noise],
      ['Свет', (v.light || []).map(lightText).join(', ')],
      ['Людность', v.crowd],
    ]
      .filter(([, x]) => x && x !== 'Не знаю' && x !== unknown)
      .map(([k, x]) => k + ' — ' + x.toLowerCase())
      .join(' · ')
    return (
      '<article class="review"><header>' +
      ic('UserRound', 22) +
      '<div><b>' +
      author +
      '</b>' +
      (when ? '<small>' + esc(when) + '</small>' : '') +
      '</div></header>' +
      (facts ? '<small class="observations">' + esc(facts) + '</small>' : '') +
      (v.text
        ? '<p class="verbatim" id="review-' +
          i +
          '">' +
          esc(v.text) +
          '</p><button hidden class="expandReview" data-do="readreview" aria-controls="review-' +
          i +
          '" aria-expanded="false">Читать полностью</button>'
        : '') +
      '</article>'
    )
  })
  const original = r?.traits
    ? '<p class="context">По исходным данным · ' + esc([label(p.noise), p.light, p.crowd].join(' · ')) + '</p>'
    : ''
  return (
    '<section class="insights"><h2>Отзывы посетителей</h2>' +
    (r ? '<small>Оценок — ' + r.count + '</small>' : '') +
    original +
    (r && !r.entries ? '<p>' + esc([r.noise, r.light, r.crowd].join(' · ')) + '</p>' : '') +
    observations.slice(0, 2).join('') +
    (items.length > 2
      ? '<details class="allReviews"><summary>Ещё отзывы · ' +
        (items.length - 2) +
        '</summary>' +
        observations.slice(2).join('') +
        '</details>'
      : '') +
    '</section>'
  )
}

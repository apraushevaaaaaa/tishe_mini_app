import form from '../survey.json'
import { esc, ic } from './ui.js'

const { steps, questions } = form
const selected = (value, x) => (Array.isArray(value) ? value.includes(x) : value === x)
const hasOther = (q, value) => q.other && selected(value, 'Другое')
const missing = (x) => !x || !x.length
const link = () =>
  '<a class="formLink" target="_blank" rel="noopener noreferrer" href="' +
  form.url +
  '">Открыть Google Форму ' +
  ic('ExternalLink', 17) +
  '</a>'

function field(key, values) {
  const q = questions[key],
    value = values[key],
    text = !q.options,
    scale = q.type === 'scale'
  const other = hasOther(q, value)
  const hint = [q.help, q.type === 'checkbox' ? 'Можно выбрать несколько вариантов.' : '']
    .filter(Boolean)
    .map((x) => '<p class="formHelp">' + esc(x) + '</p>')
    .join('')
  const desc = 'description-' + key,
    title = 'title-' + key
  const label =
    '<span id="' +
    title +
    '">' +
    esc(q.title) +
    '</span>' +
    (q.required ? '' : ' <span class="optional">Необязательно</span>')
  let control
  if (text) {
    const attrs =
      ' id="' +
      key +
      '" name="' +
      key +
      '" maxlength="' +
      q.limit +
      '" aria-labelledby="' +
      title +
      '" aria-describedby="' +
      desc +
      '" ' +
      (q.required ? 'required' : '')
    control =
      q.type === 'textarea'
        ? '<textarea rows="3"' + attrs + '>' + esc(value) + '</textarea>'
        : '<input type="text"' + attrs + ' value="' + esc(value) + '">'
  } else {
    control =
      '<div class="' +
      (scale ? 'rating' : 'answersList') +
      '">' +
      q.options
        .map((x, idx) => {
          const type = q.type === 'checkbox' ? 'checkbox' : 'radio'
          return (
            '<label class="surveyChoice"><input name="' +
            key +
            '" type="' +
            type +
            '" value="' +
            esc(x) +
            '" ' +
            (q.required ? 'required ' : '') +
            (selected(value, x) ? 'checked' : '') +
            '><span>' +
            esc(x) +
            '</span></label>'
          )
        })
        .join('') +
      '</div>'
    if (scale) control += '<div class="ends"><span>' + q.ends[0] + '</span><span>' + q.ends[1] + '</span></div>'
    if (q.other)
      control +=
        '<label class="writeIn" ' +
        (other ? '' : 'hidden') +
        '>Свой вариант<input type="text" name="' +
        key +
        'Other" value="' +
        esc(values[key + 'Other']) +
        '" maxlength="500" ' +
        (other ? 'required' : 'disabled') +
        '></label>'
    if (!q.required && q.type !== 'checkbox')
      control +=
        '<button type="button" class="clearOne" data-reset="' +
        key +
        '" ' +
        (!value ? 'hidden' : '') +
        '>Снять выбор</button>'
  }
  return (
    '<fieldset class="surveyField" data-key="' +
    key +
    '" aria-describedby="' +
    desc +
    '"><legend>' +
    label +
    '</legend><div id="' +
    desc +
    '">' +
    hint +
    '<div role="alert" class="issue"></div></div>' +
    control +
    '</fieldset>'
  )
}

export function surveyUI({ dialog, modal, action, submit, read, put, offline, send }) {
  let page = 0,
    values = {}
  const saveDraft = () => put('draftForm', { page, values })
  const collect = () => {
    const f = modal.querySelector('#newform')
    if (!f) return
    for (const key of steps[page].keys) {
      const q = questions[key],
        group = f.querySelector('[data-key="' + key + '"]')
      const marked = Array.from(group.querySelectorAll('input:checked'), (el) => el.value)
      values[key] = !q.options
        ? group.querySelector('#' + key).value
        : q.type === 'checkbox'
          ? marked
          : marked[0] || ''
      if (q.other) values[key + 'Other'] = group.querySelector('.writeIn input').value
    }
    saveDraft()
  }
  function draw() {
    const step = steps[page],
      last = page === steps.length - 1
    const lead = offline
      ? 'Ответы в этом файле сохранятся только на устройстве. Для участия в исследовании откройте Google Форму.'
      : 'Можно ответить здесь или в Google Форме. Достаточно одного способа.'
    const intro =
      page === 0
        ? '<p class="surveyLead">17 вопросов · 3–5 минут. Черновик сохраняется на устройстве.</p><p class="surveyLead">' +
          lead +
          '</p>'
        : ''
    const closing = last
      ? '<p class="formHelp">' +
        esc(form.closing) +
        '</p><p class="formHelp">' +
        (offline
          ? 'Ответы останутся только на устройстве.'
          : 'Ответы получит команда «тише». Данные в Google Форму не передаются.') +
        '</p>'
      : ''
    const header =
      '<div class="surveyProgress"><div><span>Шаг ' +
      (page + 1) +
      ' из ' +
      steps.length +
      '</span><strong>' +
      esc(step.title) +
      '</strong></div><div class="progressLine" aria-hidden="true">' +
      steps.map((s, i) => '<i' + (i <= page ? ' class="done"' : '') + '></i>').join('') +
      '</div></div>'
    dialog(
      'add',
      'Добавить место',
      header +
        intro +
        (page === 0 ? link() : '') +
        '<form novalidate id="newform">' +
        step.keys.map((key) => field(key, values)).join('') +
        closing +
        '<p class="formerror" role="alert"></p></form>' +
        (page !== 0 ? link() : '') +
        action('dropdraft', 'Очистить черновик', 'clearDraft'),
      (page > 0 ? action('prevpage', ic('ArrowLeft', 19) + 'Назад', 'soft previous') : '') +
        (last
          ? submit('sendplace', offline ? 'Сохранить' : 'Отправить')
          : submit('nextpage', 'Далее' + ic('ArrowRight', 19))),
    )
    const f = modal.querySelector('#newform')
    const progress = modal.querySelector('.surveyProgress')
    progress.tabIndex = -1
    progress.focus({ preventScroll: true })
    f.oninput = f.onchange = (e) => {
      const g = e.target.closest('fieldset')
      if (!g) return
      const k = g.dataset.key
      g.querySelector('.issue').textContent = ''
      g.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'))
      const other = g.querySelector('.writeIn')
      if (other) {
        const enabled = !!g.querySelector('input[value="Другое"]:checked')
        other.hidden = !enabled
        other.querySelector('input').disabled = !enabled
        other.querySelector('input').required = enabled
      }
      const clear = g.querySelector('.clearOne')
      if (clear) clear.hidden = !g.querySelector(':checked')
      collect()
    }
    f.onclick = (e) => {
      const name = e.target.dataset.reset
      if (name) {
        const g = e.target.closest('fieldset')
        const first = g.querySelector('input')
        for (const x of g.querySelectorAll('input')) x.checked = false
        first.dispatchEvent(new Event('input', { bubbles: true }))
        first.focus({ preventScroll: true })
      }
    }
    f.onsubmit = (e) => {
      e.preventDefault()
      if (!last) modal.querySelector('[data-do="nextpage"]').click()
    }
  }
  const check = () => {
    collect()
    for (const key of steps[page].keys) {
      const q = questions[key],
        value = values[key]
      const other = hasOther(q, value) && !values[key + 'Other']?.trim()
      if (other || (q.required && missing(typeof value === 'string' ? value.trim() : value))) {
        const g = modal.querySelector('[data-key="' + key + '"]')
        const target = g.querySelector(other ? '.writeIn input' : 'input,textarea')
        g.querySelector('.issue').textContent = other
          ? 'Заполните свой вариант.'
          : q.options
            ? 'Выберите вариант ответа.'
            : 'Заполните это поле.'
        target.setAttribute('aria-invalid', 'true')
        target.setAttribute('aria-describedby', 'description-' + key)
        target.focus({ preventScroll: true })
        g.scrollIntoView({ block: 'start' })
        return false
      }
    }
    return true
  }
  return {
    open() {
      const cached = read('draftForm', {})
      page = steps[cached.page] ? cached.page : 0
      values = cached.values || {}
      const old = read('draft', {})
      if (!Object.keys(values).length && old?.pname) {
        values = {
          place: old.pname,
          location: [old.pcity, old.paddr].filter(Boolean).join(', '),
          note: old.pnote || '',
        }
      }
      draw()
    },
    next() {
      if (page < steps.length - 1 && check()) {
        page++
        saveDraft()
        draw()
      }
    },
    prev() {
      if (page > 0) {
        collect()
        page--
        saveDraft()
        draw()
      }
    },
    get canBack() {
      return page > 0
    },
    clear() {
      dialog(
        'dropdraft',
        'Очистить черновик?',
        '<p>Все ответы в этой анкете будут удалены с устройства.</p>',
        action('add', 'Отмена', 'soft') + submit('cleardraft', 'Очистить'),
      )
    },
    reset() {
      page = 0
      values = {}
      put('draft', {})
      put('draftForm', {})
      draw()
    },
    async finish() {
      if (page !== steps.length - 1 || !check()) return
      const answers = {}
      for (const [key, q] of Object.entries(questions)) {
        let v = values[key]
        if (q.required && missing(v)) {
          page = steps.findIndex((s) => s.keys.includes(key))
          draw()
          check()
          return
        }
        answers[key] = typeof v === 'string' ? v.trim() : v || []
        if (hasOther(q, v)) answers[key + 'Other'] = values[key + 'Other'].trim()
      }
      await send(answers, answers.permission === questions.permission.options[0])
      values = {}
      page = 0
      put('draft', {})
      put('draftForm', {})
    },
  }
}

export function localSummary(a, city) {
  const label = (key, x = a[key]) => questions[key].labels[questions[key].options.indexOf(x)] || ''
  return {
    pname: a.place,
    pcity: city,
    paddr: a.location,
    pkind: a.kindOther || label('kind'),
    pperiod: label('period'),
    pnoise: label('noise'),
    plight: a.lightOther || label('light'),
    pcrowd: a.crowdOther || label('crowd'),
    pquiet: questions.quiet.options.slice(0, 2).includes(a.quiet) ? 'Да' : 'Нет',
    pmusic: a.sounds.includes('Музыка')
      ? 'Отмечена'
      : a.sounds.length && !a.sounds.includes('Не помню')
        ? 'Не отмечена'
        : 'Нет данных',
    pnote: a.note,
    sound: a.sounds.map((x) => (x === 'Другое' ? a.soundsOther : label('sounds', x))).join(', '),
    flicker: label('flicker'),
    smell: a.smellOther || label('smell'),
    navigation: label('navigation'),
    quietDetail: label('quiet'),
    recency: a.recency,
    comfort: a.comfort,
    aids: a.aids.map((x) => (x === 'Другое' ? a.aidsOther : x)).join(', '),
  }
}

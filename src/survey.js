import { ic, esc } from './ui.js'
import { setupMap } from './map.js'
import { readPhoto, uploadForm } from './photos.js'
import fields from '../feedback.json'

const titles = [
  'Какое место добавляем?',
  'Какой здесь уровень шума?',
  'Какое здесь освещение?',
  'Насколько здесь людно?',
  'Когда и при каких условиях вы посетили место?',
  'Что ещё важно знать об этом месте?',
]
const labels = {
  'Не знаю': 'Не могу оценить',
  'Зависит от зоны': 'Зависит от зоны или времени',
  Мало: 'Мало людей',
  Много: 'Много людей',
}
const keys = ['location', 'noise', 'light', 'crowd', 'features']
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^а-яa-z0-9]/g, '')
const exclusive = ['Не знаю', 'Ничего особенного']
const point = (p) =>
  p &&
  p.length === 2 &&
  Number.isFinite(p[0]) &&
  Number.isFinite(p[1]) &&
  Math.abs(p[0]) <= 85 &&
  Math.abs(p[1]) <= 180
const round = (n) => Number(n.toFixed(6))

export function surveyUI({
  dialog,
  modal,
  action,
  submit,
  read,
  put,
  offline,
  cloud,
  canPost,
  request,
  uid,
  city,
  places,
  photos,
  publish,
}) {
  const draftOnly = offline && !canPost
  let d, step, viewer, target, attachment, activeKey
  const $ = (s) => modal.querySelector(s)
  const save = () => put(activeKey, { step, d })
  const button = (key, title, css = 'rowlink') => action('survey:' + key, title, css)
  function release() {
    viewer?.destroy()
    viewer = null
  }
  function open(p = null) {
    release()
    target = p
    activeKey = 'contribution2:' + (p?.id || 'new')
    const saved = read(activeKey, null)
    d = saved?.d || {
      id: uid(),
      city: p?.city || city(),
      name: '',
      addr: '',
      kind: '',
      confirmed: false,
      light: [],
      features: [],
      comment: '',
    }
    step = saved?.step || 0
    d.conditions ??= []
    if (p?.point && step === 0) {
      d.confirmed = true
      step = 1
    }
    attachment = null
    if (p && !saved) choose(p)
    else draw()
  }
  function choose(p) {
    Object.assign(d, {
      name: p.name,
      addr: p.addr,
      kind: p.kind,
      city: p.city,
      point: p.point,
      target: p.id,
      confirmed: !!p.point,
    })
    step = target && p.point ? 1 : 0
    save()
    draw()
  }
  function clear() {
    release()
    dialog(
      'discard',
      'Очистить черновик?',
      '<p>Введённые ответы будут удалены с этого устройства.</p>',
      button('resume', 'Отмена', 'soft') + submit('cleardraft', 'Очистить'),
    )
  }
  function reset() {
    put(activeKey, null)
    open(target)
  }
  function matches() {
    if (!$('#matches')) return
    const text = norm(d.name)
    const list =
      text.length > 1
        ? places()
            .filter((p) => p.city === d.city && norm(p.name).includes(text))
            .slice(0, 4)
        : []
    $('#matches').innerHTML = list.length
      ? '<p>Уже есть на карте. Дополнить сведения?</p>' +
        list
          .map((p) => button('choose:' + p.id, esc(p.name) + ' · ' + esc(p.addr) + ic('ChevronRight', 18)))
          .join('')
      : ''
  }
  function location() {
    const existing = places().find((p) => p.id === d.target)
    return (
      (existing
        ? '<strong>' +
          esc(existing.name) +
          '</strong><p>' +
          esc(existing.addr) +
          ' · ' +
          esc(existing.kind) +
          '</p><p>Оценка дополнит карточку места.</p>' +
          (!target ? button('change', 'Выбрать другое место') : '')
        : '<p>Город · ' +
          esc(d.city) +
          '</p><label class="field">Название<input id="name" maxlength="100" required autocomplete="off" value="' +
          esc(d.name) +
          '"></label><div id="matches" aria-live="polite"></div>' +
          '<label class="field">Адрес<input id="addr" maxlength="180" autocomplete="off" required value="' +
          esc(d.addr) +
          '"></label>' +
          '<label class="field">Категория<select id="kind" required><option value="">Выберите категорию</option>' +
          fields.kinds
            .map((k) => '<option ' + (d.kind === k ? 'selected' : '') + '>' + k + '</option>')
            .join('') +
          '</select></label>' +
          (offline
            ? ''
            : button('lookup', ic('Search', 18) + 'Найти адрес на карте', 'rowlink') +
              '<div role="status" id="lookup"></div>')) +
      '<p class="mapHelp">' +
      (existing?.point ? 'Проверьте точку на карте.' : 'Переместите карту или коснитесь нужного места.') +
      '</p>' +
      '<div class="pickerBox"><div id="picker" role="region" aria-label="Расположение места"></div><span class="cross">' +
      ic('MapPin', 32) +
      '</span><div class="mapZoom">' +
      button('in', ic('Plus') + '<span>Приблизить</span>', 'soft') +
      button('out', ic('Minus') + '<span>Отдалить</span>', 'soft') +
      '</div><p class="unmapped" hidden>Карта не загрузилась. Проверьте координаты.</p></div>' +
      '<div class="pickerCredits"><a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap · ODbL</a></div>' +
      '<details class="coords"><summary>Координаты</summary>' +
      ['Широта', 'Долгота']
        .map(
          (label, i) =>
            '<label class="field">' +
            label +
            '<input type="number" step="any" id="coord' +
            i +
            '" ' +
            (existing?.point ? 'readonly' : '') +
            '></label>',
        )
        .join('') +
      '</details>' +
      '<label class="confirmPoint"><input type="checkbox" id="confirmPoint" ' +
      (d.confirmed ? 'checked' : '') +
      '>Подтверждаю расположение</label>'
    )
  }
  function initMap() {
    const fixed = !!places().find((p) => p.id === d.target)?.point
    const cityPoints = places().filter((v) => v.city === d.city && point(v.point))
    const center =
      d.city === 'Москва' || !cityPoints.length
        ? [55.756, 37.619]
        : [0, 1].map((i) => cityPoints.reduce((sum, v) => sum + v.point[i], 0) / cityPoints.length)
    const start = point(d.point) ? d.point : center
    const m = (viewer = setupMap(
      () => {},
      () => {},
      $('#picker'),
    ))
    const map = m.map
    map.setView(start, d.point ? 16 : 12, { animate: false })
    m.show([], null, true)
    const sync = (explicit = false) => {
      if (!explicit && !d.point && map.getCenter().distanceTo(start) < 1) return
      const pos = map.getCenter(),
        coords = [round(pos.lat), round(pos.lng)]
      if (!fixed && (!d.point || coords.some((v, i) => Math.abs(v - d.point[i]) > 0.00001))) {
        d.point = coords
        d.confirmed = false
        $('#confirmPoint').checked = false
        save()
      }
      d.point.forEach((v, i) => ($('#coord' + i).value = v))
    }
    if (fixed) {
      for (const ctrl of ['dragging', 'keyboard', 'boxZoom', 'doubleClickZoom', 'touchZoom', 'scrollWheelZoom'])
        map[ctrl]?.disable()
    } else {
      map.on('click', (e) => {
        map.setView(e.latlng, map.getZoom(), { animate: false })
        sync(true)
      })
      map.on('moveend', () => sync())
      for (const i of [0, 1])
        $('#coord' + i).onchange = () => {
          const pt = [0, 1].map((j) => $('#coord' + j).valueAsNumber)
          if (!point(pt)) return error('Проверьте координаты.')
          map.setView(pt, 16, { animate: false })
          sync(true)
        }
    }
    if (point(d.point)) sync()
    matches()
  }
  function error(text) {
    const el = $('.formerror')
    el.textContent = text
    el.scrollIntoView({ block: 'nearest' })
    return false
  }
  async function act(op, id) {
    if (op === 'resume') return draw()
    if (op === 'choose') return choose(places().find((p) => p.id === id))
    if (op === 'change') {
      Object.assign(d, { target: '', confirmed: false, point: null, addr: '', kind: '', name: '' })
      save()
      return draw()
    }
    if (op === 'in' || op === 'out')
      return viewer.map.setZoom(viewer.map.getZoom() + (op === 'in' ? 1 : -1), { animate: false })
    if (op === 'lookup') {
      const el = $('#lookup')
      if (!d.addr.trim()) return error('Укажите адрес.')
      const addr = d.addr
      el.textContent = 'Ищем адрес…'
      try {
        const result = await request('geocode', { city: d.city, addr })
        if (!el.isConnected || addr !== d.addr) return
        if (!point(result.point)) throw Error()
        viewer.map.setView(result.point, 16, { animate: false })
        el.textContent = 'Проверьте точку перед подтверждением.'
      } catch {
        el.textContent = 'Не удалось найти адрес. Укажите точку вручную.'
      }
    }
  }
  function question() {
    if (step === 5) return comment()
    if (step !== 4) return choices(keys[step])
    return (
      '<p class="context">Можно пропустить этот вопрос.</p><label class="field">Дата визита<input id="visitDate" type="date" max="' +
      new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) +
      '" value="' +
      esc(d.visitDate || '') +
      '"></label>' +
      '<label class="field">Время суток<select id="period"><option value="">Не указывать</option>' +
      fields.period
        .map((x) => '<option ' + (x === d.period ? 'selected' : '') + '>' + x + '</option>')
        .join('') +
      '</select></label>' +
      choices('conditions', 'Условия') +
      '<details ' +
      (d.features.length ? 'open' : '') +
      '><summary>Особенности места</summary>' +
      choices('features', 'Особенности места') +
      '</details>'
    )
  }
  function choices(field, title = '') {
    const multi = Array.isArray(d[field])
    return (
      (multi && !title ? '<p>Можно выбрать несколько вариантов.</p>' : '') +
      '<fieldset class="responseList" ' +
      (title ? 'aria-label="' + title + '"' : 'aria-labelledby="stepTitle"') +
      '>' +
      fields[field]
        .map((v, i) => {
          const checked = multi ? d[field].includes(v) : d[field] === v
          return (
            '<label><input type="' +
            (multi ? 'checkbox' : 'radio') +
            '" name="' +
            field +
            '" value="' +
            i +
            '" ' +
            (checked ? 'checked' : '') +
            '><span>' +
            (labels[v] || v) +
            '</span></label>'
          )
        })
        .join('') +
      '</fieldset>'
    )
  }
  function comment() {
    return (
      '<label class="field">Комментарий · необязательно<textarea id="comment" rows="6" maxlength="500" placeholder="Расскажите, что помогло вам чувствовать себя комфортно или, наоборот, могло вызвать дискомфорт">' +
      esc(d.comment) +
      '</textarea></label>' +
      (photos()
        ? '<details id="attachment" ' +
          (attachment ? 'open' : '') +
          '><summary>Добавить фото · необязательно</summary>' +
          uploadForm(d).split('<p class="formerror"')[0] +
          '</details>'
        : '') +
      '<p class="context">Оценки, дата, условия визита и комментарий будут видны другим людям. Не указывайте личные данные.</p>'
    )
  }
  function draw() {
    release()
    const progress =
      '<div class="progress" tabindex="-1"><span>' +
      (step ? 'Вопрос ' + step + ' из 5' : 'Данные места') +
      '</span><progress max="5" value="' +
      step +
      '" aria-label="Прогресс"></progress><h3 id="stepTitle">' +
      titles[step] +
      '</h3></div>'
    dialog(
      'add',
      d.target ? 'Оставить отзыв' : 'Добавить место',
      progress +
        (step && d.target ? '<p class="context">' + esc(d.name) + '</p>' : '') +
        (draftOnly && step === (target?.point ? 1 : 0)
          ? cloud
            ? '<p class="offlineNote">Для публикации откройте ТИШЕ через меню бота в Telegram. В браузере доступен черновик.</p>'
            : '<p class="offlineNote">На этом устройстве можно сохранить черновик. Для публикации нужен сервер «тише».</p>'
          : '') +
        (step === 0 ? location() : question()) +
        '<p role="alert" class="formerror"></p>' +
        (draftOnly && step === 5
          ? cloud
            ? '<p class="offlineNote">Черновик останется в браузере. Для публикации откройте приложение через меню бота в Telegram.</p>'
            : '<p class="offlineNote">Это автономная версия. Здесь можно заполнить черновик. Для публикации откройте серверную версию «тише».</p>'
          : '') +
        (step === 1 && target
          ? action('feedback:at_' + d.target, 'Оценить полезность карточки', 'bottomlink')
          : '') +
        action('dropdraft', 'Очистить черновик', 'textbutton'),
      (step > (target?.point ? 1 : 0) ? action('prevpage', 'Назад', 'soft previous') : '') +
        (step === 5
          ? draftOnly
            ? submit('survey:draft', 'Сохранить черновик')
            : submit('sendplace', 'Опубликовать')
          : submit('nextpage', 'Далее' + ic('ArrowRight', 18))),
    )
    $('.progress').focus({ preventScroll: true })
    if (!step) initMap()
    if (attachment && $('#photoFile')) {
      const t = new DataTransfer()
      t.items.add(attachment.file)
      $('#photoFile').files = t.files
      $('#fileName').textContent = attachment.file.name
      $('#photoAuthor').value = attachment.author
      $('#photoRole').value = attachment.role
      $('#photoRights').checked = attachment.rights
    }
    modal.oninput = (e) => {
      const node = e.target
      if (['name', 'kind', 'addr', 'comment', 'period', 'visitDate'].includes(node.id)) {
        d[node.id] = node.value
        if (node.id === 'name') matches()
        if (node.id === 'addr') {
          d.confirmed = false
          $('#confirmPoint').checked = false
          if ($('#lookup')) $('#lookup').textContent = ''
        }
      }
      if (node.id === 'confirmPoint') d.confirmed = node.checked
      if (node.id === 'photoFile') $('#fileName').textContent = node.files[0]?.name || ''
      if (node.closest('.responseList')) {
        const field = node.name,
          value = fields[field][Number(node.value)]
        if (node.type === 'radio') d[field] = value
        else {
          const inputs = [...node.closest('fieldset').querySelectorAll('input')]
          if (node.checked)
            for (const other of inputs) {
              const text = fields[field][Number(other.value)]
              if (
                other !== node &&
                (exclusive.includes(value) ||
                  exclusive.includes(text) ||
                  (field === 'conditions' &&
                    ['В будни', 'В выходной'].includes(value) &&
                    ['В будни', 'В выходной'].includes(text)) ||
                  (field === 'light' &&
                    ['Яркое', 'Приглушённое'].includes(value) &&
                    ['Яркое', 'Приглушённое'].includes(text)) ||
                  (['Просторно', 'Тесно'].includes(value) && ['Просторно', 'Тесно'].includes(text)))
              )
                other.checked = false
            }
          d[field] = inputs.filter((x) => x.checked).map((x) => fields[field][Number(x.value)])
        }
      }
      $('.formerror').textContent = ''
      save()
    }
  }
  function validate() {
    if (!step) {
      if (!d.name.trim() || !d.addr.trim() || !d.kind) return error('Укажите название, адрес и категорию.')
      if (!point(d.point)) return error('Укажите место на карте или введите координаты.')
      if (!d.confirmed) return error('Проверьте точку и подтвердите расположение.')
      if (!d.target) {
        const same = places().find(
          (p) => p.city === d.city && norm(p.name) === norm(d.name) && norm(p.addr) === norm(d.addr),
        )
        if (same) {
          choose(same)
          return error('Это место уже есть на карте. Подтвердите его расположение, чтобы дополнить карточку.')
        }
      }
    } else if (step <= 3 && !d[keys[step]]?.length)
      return error('Выберите ответ или отметьте «Не могу оценить».')
    else if (step === 4 && !$('#visitDate').validity.valid) return error('Проверьте дату визита.')
    return true
  }
  function next() {
    if (validate() && step < 5) {
      step++
      save()
      draw()
    }
  }
  function prev() {
    if (step === 5 && $('#photoFile'))
      attachment = $('#photoFile').files[0]
        ? {
            file: $('#photoFile').files[0],
            author: $('#photoAuthor').value,
            role: $('#photoRole').value,
            rights: $('#photoRights').checked,
          }
        : null
    if (step) {
      step--
      save()
      draw()
    }
  }
  async function finish() {
    if (step !== 5 || !validate() || draftOnly) return
    save()
    const payload = { ...d, features: d.features.length ? d.features : ['Не знаю'] }
    if (!payload.conditions?.length) delete payload.conditions
    if (!payload.visitDate) delete payload.visitDate
    if (!payload.period) delete payload.period
    if ($('#photoFile')?.files.length) payload.photo = await readPhoto()
    try {
      const result = await request('report', payload)
      if (result.status === 'pending') {
        put(activeKey, null)
        return dialog(
          'review',
          'Запись на проверке',
          '<p>Мы проверим данные. Пока их нет на общей карте.</p>',
          submit('close', 'Вернуться на карту'),
        )
      }
      if (result.status !== 'published' || !result.place) throw Error()
      await publish(result)
      put(activeKey, null)
      dialog(
        'published',
        'Спасибо!',
        '<p>Ты помогаешь делать город понятнее для других.</p><p>' +
          (result.created ? 'Место добавлено на общую карту.' : 'Оценка добавлена в карточку места.') +
          '</p>' +
          (payload.photo ? '<p>Фото на проверке.</p>' : '') +
          action('close', 'Вернуться на карту', 'rowlink'),
        submit('seeplace:' + result.place, 'Посмотреть место'),
      )
    } catch (e) {
      error(
        e instanceof TypeError || e.name === 'AbortError'
          ? 'Проверьте соединение и повторите отправку. Черновик сохранён.'
          : e.message || 'Нет подтверждения от сервера. Попробуйте ещё раз.',
      )
    }
  }
  return {
    open,
    release,
    next,
    prev,
    finish,
    reset,
    clear,
    act: async (op, id) => {
      if (op === 'draft') {
        save()
        return dialog(
          'draft',
          'Черновик сохранён',
          '<p>Он доступен на этом устройстве. Публикации не было.</p>',
          submit('close', 'Вернуться на карту'),
        )
      }
      return act(op, id)
    },
    get canBack() {
      return step > (target?.point ? 1 : 0)
    },
  }
}

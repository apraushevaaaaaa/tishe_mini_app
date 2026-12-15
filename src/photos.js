import { esc, ic, symbol } from './ui.js'
import credits from './credits.json'

// Match the stable place ID as well as the file, never the category or a name.
export function photosFor(place, approved = {}) {
  const local = credits[place.id]
  const photos = []
  if (local && place.img === local.file) {
    photos.push({ ...local, url: window.PICS?.[local.file] || 'images/' + local.file + '.webp' })
  }
  for (const photo of approved[place.id] || []) {
    const base = 'media/' + photo.id + '/'
    photos.push({ ...photo, url: base + 'preview.webp', original: base + 'original.webp', caption: place.name })
  }
  return photos
}

export function placeholder(place) {
  const waves = [0, 13, 26, 39]
    .map(
      (d) =>
        '<path d="M-5 ' + (92 + d) + ' q35 -22 85 0 t85 0" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    )
    .join('')
  return (
    '<span class="placeholder" aria-hidden="true"><svg class="ripples" viewBox="0 0 160 140" preserveAspectRatio="none">' +
    waves +
    '</svg>' +
    ic(symbol(place), 34) +
    '</span>'
  )
}

export function image(place, photo = place.photos?.[0], large = false) {
  return photo
    ? '<img data-photo="' +
        esc(place.id) +
        '" class="' +
        (large ? 'bigphoto' : 'venueImage') +
        '" src="' +
        esc(photo.url) +
        '" alt="' +
        esc(photo.caption) +
        '" loading="lazy">'
    : placeholder(place)
}

export function gallery(place, link) {
  return place.photos
    .map((photo) => {
      const source = photo.source
        ? link(photo.source, 'Wikimedia Commons') +
          link(photo.terms, esc(photo.license)) +
          link(photo.original, 'Оригинал')
        : '<p>' +
          (photo.role === 'representative' ? 'Представитель заведения (со слов автора)' : 'Посетитель') +
          ' · ' +
          esc(photo.license) +
          '</p>' +
          link(photo.original, 'Фото без метаданных')
      return (
        '<section class="photoCredit">' +
        image(place, photo, true) +
        '<p>' +
        esc(photo.caption) +
        '</p><p>Автор — ' +
        esc(photo.author) +
        '</p><small>Копия в WebP. В карточке видна часть кадра. Обстановка могла измениться.</small>' +
        source +
        '</section>'
      )
    })
    .join('')
}

export function uploadForm(place) {
  return (
    '<p>' +
    esc(place.name) +
    ' · ' +
    esc(place.addr) +
    '</p>' +
    '<label class="field">Кто отправляет фото?<select id="photoRole"><option value="visitor">Посетитель</option><option value="representative">Представитель заведения</option></select></label>' +
    '<label class="field">Автор фото или псевдоним<input id="photoAuthor" maxlength="90" autocomplete="off" required></label>' +
    '<label class="photoPicker"><span>Выбрать фото</span><input type="file" id="photoFile" accept="image/jpeg,image/png,image/webp" required></label><small id="fileName" role="status"></small>' +
    '<p>JPEG, PNG или WebP без анимации, до 5 МБ и 16 Мп. Выберите кадр без узнаваемых людей и личных данных.</p>' +
    '<label class="photoConsent"><input type="checkbox" id="photoRights" required><span>Подтверждаю права на фото и разрешаю «тише» опубликовать его с указанием автора, уменьшить и обрезать для карточки.</span></label>' +
    '<p>Удалим метаданные. Фото и подпись станут общедоступны только после проверки.</p><p class="formerror" role="alert"></p>'
  )
}

export async function readPhoto() {
  const file = document.getElementById('photoFile').files[0]
  const author = document.getElementById('photoAuthor').value.trim()
  const role = document.getElementById('photoRole').value
  const rights = document.getElementById('photoRights').checked
  if (!author) throw Error('Укажите автора фото или псевдоним.')
  if (
    !file ||
    !['image/jpeg', 'image/webp', 'image/png'].includes(file.type) ||
    !file.size ||
    file.size > 5 * 1024 * 1024
  )
    throw Error('Выберите JPEG, PNG или WebP до 5 МБ.')
  if (!rights) throw Error('Подтвердите права на публикацию фотографии.')
  const image = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('Не удалось прочитать файл.'))
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.readAsDataURL(file)
  })
  return { author, role, rights, image }
}
export async function uploadPhoto(place, id, request) {
  const result = await request('photo', { id, place, ...(await readPhoto()) })
  if (result.status !== 'pending') throw Error('Не удалось отправить фото на проверку.')
}

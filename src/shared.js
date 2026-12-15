// The public JSON is data only. Do not copy arbitrary links, markup or identifiers into the app.
import options from '../feedback.json'
export const publicCatalog =
  'https://raw.githubusercontent.com/apraushevaaaaaa/tishe_mini_app/tishe-places/places.json'
const field = (s, n) => typeof s === 'string' && s.length > 0 && s.length <= n && !/[<>\u0000-\u001f]/.test(s)
export function mergePlaces(base, doc) {
  if (doc?.version !== 1 || !Array.isArray(doc.places)) throw Error('format')
  const list = new Map(base.map((v) => [v.id, { ...v }]))
  const used = new Set()
  for (const item of doc.places) {
    const { id, city, addr, name, kind, point, traits: t, reports: r } = item
    if (
      used.has(id) ||
      !Number.isSafeInteger(r?.count) ||
      r.count < 1 ||
      !['noise', 'light', 'crowd', 'features'].every((k) => field(r[k], 8000)) ||
      !Number.isInteger(t?.noise) ||
      t.noise < 0 ||
      t.noise > 4 ||
      typeof t.quiet !== 'boolean' ||
      !Array.isArray(t.consistentLight) ||
      !t.consistentLight.every((v) => options.light.includes(v))
    )
      throw Error('report')
    used.add(id)
    const reports = {
      count: r.count,
      noise: r.noise,
      light: r.light,
      crowd: r.crowd,
      features: r.features,
      comments: [],
    }
    const traits = {
      noise: t.noise,
      light: r.light,
      crowd: r.crowd,
      noiseLabel: r.noise,
      consistentLight: t.consistentLight,
      quiet: t.quiet,
    }
    const old = list.get(id)
    if (old) {
      if (name !== undefined) throw Error('id')
      old.reports = { ...reports, traits }
    } else {
      if (
        !field(id, 36) ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
        !field(name, 100) ||
        !field(addr, 180) ||
        !field(city, 70) ||
        !options.kinds.includes(kind) ||
        !Array.isArray(point) ||
        point.length !== 2 ||
        !point.every(Number.isFinite) ||
        Math.abs(point[0]) > 85 ||
        Math.abs(point[1]) > 180
      )
        throw Error('place')
      list.set(id, {
        id,
        name,
        city,
        addr,
        kind,
        point,
        area: city,
        zones: [],
        feature: 'Добавлено пользователем',
        community: true,
        reports,
        ...traits,
      })
    }
  }
  return [...list.values()]
}
export async function pagesCatalog(base) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(publicCatalog + '?v=' + Math.floor(Date.now() / 60000), {
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
    })
    if (!res.ok) throw Error('catalog')
    return mergePlaces(base, await res.json())
  } finally {
    clearTimeout(timer)
  }
}

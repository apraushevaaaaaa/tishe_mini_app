import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
export function decode(buffer, level) {
  const data = new VectorTile(new PbfReader(new Uint8Array(buffer))).layers,
    result = {}
  for (const layer of ['park', 'landcover', 'water', 'transportation', 'transportation_name', 'building']) {
    const part = data[layer]
    if (!part) continue
    for (let n = 0; n < part.length; n++) {
      const item = part.feature(n),
        p = item.properties,
        type = p.class
      let key = layer
      if (
        layer == 'park' &&
        !['protected_area', 'national_park', 'Природно-исторический парк', 'nature_reserve'].includes(type)
      )
        continue
      if (layer === 'building' && (level < 14 || p.render_height < 3 || p.render_min_height > 0)) continue
      if (layer.startsWith('transportation')) {
        if (
          !['trunk', 'motorway', 'minor', 'primary', 'secondary', 'tertiary', 'rail', 'path', 'service'].includes(
            type,
          )
        )
          continue
        if (item.type !== 2 || (['path', 'service'].includes(type) && level < 14)) continue
        if (
          layer === 'transportation_name' &&
          (!p.name || type === 'path' || type === 'service' || type === 'rail')
        )
          continue
        key = layer === 'transportation_name' ? 'labels' : type
      }
      const paths = item.loadGeometry().map((ring) => ring.flatMap((q) => [q.x, q.y]))
      let a = (result[key] ??= [])
      if (key === 'labels') for (let pt of paths) a.push([p['name:ru'] || p.name, type, pt])
      else if (item.type === 2) a.push(...paths)
      else if (item.type === 3) a.push(paths)
    }
  }
  return result
}

// List scroll and sheet travel share one continuous distance at the boundary.
export function setupSheet(root, panel, enabled, current, settle) {
  const list = panel.querySelector('#results')
  let points,
    drag,
    suppress = 0,
    wheelTimer
  const states = ['mini', 'mid', 'full']
  function measure() {
    const h = root.clientHeight
    const safe = parseFloat(getComputedStyle(panel.querySelector('#foot')).paddingBottom) || 0
    const safeTop = parseFloat(getComputedStyle(document.querySelector('#profile')).scrollPaddingTop) || 0
    const full = h - safeTop - (innerHeight <= 510 ? 0 : 72)
    const mini = Math.min(
      Math.round(h * 0.54),
      (innerHeight <= 510 ? 188 : innerHeight <= 650 ? 250 : 304) + safe,
    )
    const mid = Math.min(
      full,
      innerHeight <= 510
        ? Math.max(mini + 32, Math.round(h * 0.67))
        : Math.max(mini + 48, Math.min(520, Math.round(h * 0.48) + safe), innerHeight <= 650 ? 300 : 360),
    )
    points = [mini, mid, full]
    states.forEach((s, i) => root.style.setProperty('--' + s, points[i] + 'px'))
  }
  const sizeObserver = new ResizeObserver(measure)
  sizeObserver.observe(root)
  sizeObserver.observe(panel.querySelector('#foot'))
  measure()
  function begin(x, y, kind) {
    if (!enabled()) return
    const height = panel.getBoundingClientRect().height
    drag = {
      x,
      y,
      kind,
      height,
      position: height + list.scrollTop,
      from: states.indexOf(current()),
      moved: false,
      last: y,
      time: performance.now(),
      speed: 0,
    }
  }
  function move(x, y, e) {
    const g = drag
    if (!g) return
    const dy = g.y - y
    if (!g.moved) {
      if (Math.abs(dy) < 5) return
      if (Math.abs(x - g.x) > Math.abs(dy) || !e.cancelable) {
        drag = null
        return
      }
      root.classList.add('dragging')
      g.moved = true
    }
    if (e.cancelable) e.preventDefault()
    const t = performance.now()
    g.speed = (g.last - y) / Math.max(t - g.time, 8)
    g.last = y
    g.time = t
    const travel = g.position + dy
    const height = Math.max(points[0], Math.min(points[2], travel))
    root.style.setProperty('--sheet', height + 'px')
    list.scrollTop = Math.max(0, travel - points[2])
    g.end = height
  }
  function end(cancel = false) {
    const g = drag
    drag = null
    if (!g?.moved) return
    suppress = performance.now() + 240
    let at = g.from
    if (!cancel) {
      const d = g.end - g.height
      const speed = performance.now() - g.time < 100 ? g.speed : 0
      const projected = g.end + Math.min(100, Math.max(-100, speed * 105))
      at = points.reduce(
        (best, p, i) => (Math.abs(p - projected) < Math.abs(points[best] - projected) ? i : best),
        0,
      )
      if (Math.abs(d) > 36 && at === g.from) at = Math.max(0, Math.min(2, at + Math.sign(d)))
      if (list.scrollTop > 0) at = 2
    }
    root.classList.remove('dragging')
    root.style.removeProperty('--sheet')
    settle(states[at])
  }
  const inSheet = (e) => e.target.closest('#results,#result-head,#finder,#handle') && !e.target.closest('input')
  panel.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return end(true)
      if (!inSheet(e)) return
      const t = e.touches[0]
      // Preserve native momentum and text selection away from the top boundary.
      if (list.scrollTop > 0 && e.target.closest('#results')) return
      begin(t.clientX, t.clientY, 'touch')
    },
    { passive: true },
  )
  panel.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1) return end(true)
      const t = e.touches[0]
      if (drag?.kind === 'touch') move(t.clientX, t.clientY, e)
    },
    { passive: false },
  )
  panel.addEventListener('touchend', () => end(), { passive: true })
  panel.addEventListener('touchcancel', () => end(true), { passive: true })
  panel.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button !== 0 || !inSheet(e)) return
    begin(e.clientX, e.clientY, 'pointer')
  })
  panel.addEventListener('pointermove', (e) => {
    if (drag?.kind !== 'pointer') return
    move(e.clientX, e.clientY, e)
    if (drag?.moved) panel.setPointerCapture(e.pointerId)
  })
  panel.addEventListener('pointerup', () => {
    if (drag?.kind === 'pointer') end()
  })
  panel.addEventListener('pointercancel', () => {
    if (drag?.kind === 'pointer') end(true)
  })
  panel.addEventListener(
    'click',
    (e) => {
      if (e.detail && performance.now() < suppress) {
        e.stopPropagation()
        e.preventDefault()
      }
    },
    true,
  )
  panel.addEventListener(
    'wheel',
    (e) => {
      if (!enabled() || e.ctrlKey || !e.deltaY || !inSheet(e) || list.scrollTop > 0) return
      if ((current() === 'full' && e.deltaY > 0) || (current() === 'mini' && e.deltaY < 0)) return
      e.preventDefault()
      if (!wheelTimer) settle(e.deltaY > 0 ? 'full' : current() === 'full' ? 'mid' : 'mini')
      clearTimeout(wheelTimer)
      wheelTimer = setTimeout(() => (wheelTimer = null), 180)
    },
    { passive: false },
  )
  list.addEventListener('focusin', () => {
    if (enabled() && current() !== 'full' && list.querySelector(':focus-visible')) settle('full')
  })
}

import { distance } from './parking.mjs'

const blue = '#2166ec',
  green = '#069862',
  ink = '#122d30'
const color = (zone) => (zone.swept ? blue : green)
const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0])

function lineDistance(p, points) {
  let best = Infinity
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      dx = points[i][0] - x,
      dy = points[i][1] - y
    const t = clamp(((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    best = Math.min(best, distance(p, [x + t * dx, y + t * dy]))
  }
  return best
}

export function createMap(canvas, base, onSelect) {
  const ctx = canvas.getContext('2d')
  let w,
    h,
    k,
    cx,
    cy,
    frame,
    plan,
    selection,
    markers,
    lines,
    buildings = []
  const project = ([x, y]) => [(x - cx) * k + w / 2, (y - cy) * k + h / 2]
  const unproject = ([x, y]) => [(x - w / 2) / k + cx, (y - h / 2) / k + cy]
  const visible = (p, margin = 40) =>
    p[0] > -margin && p[1] > -margin && p[0] < w + margin && p[1] < h + margin
  function draw() {
    if (!frame) frame = requestAnimationFrame(paint)
  }
  function fit() {
    if (!plan || !w) return
    const xs = [0, ...plan.picks.map((f) => f.point[0])],
      ys = [0, ...plan.picks.map((f) => f.point[1])]
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys)
    k = Math.max(
      0.23,
      Math.min(1.65, w / 530, h / 380, (w - 116) / (right - left || 1), (h - 124) / (bottom - top || 1)),
    )
    cx = (left + right) / 2 + 14 / k
    cy = (top + bottom) / 2 - 3 / k
    draw()
  }
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (selection) focus(selection.point)
    else fit()
  }
  function focus([x, y]) {
    k = Math.max(k, Math.min(2.2, w / 200))
    cx = x
    cy = y + Math.min(85, h * 0.26) / k
    draw()
  }
  function trace(pts) {
    ctx.moveTo(...pts[0])
    for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i])
  }
  function stroke(c, size) {
    ctx.strokeStyle = c
    ctx.lineWidth = size
    ctx.stroke()
  }
  function circle(x, y, r, c) {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  function paint() {
    frame = null
    if (!plan) return
    ctx.fillStyle = '#efeee9'
    ctx.fillRect(0, 0, w, h)
    ctx.beginPath()
    for (const park of base.parks) trace(park.map(project))
    ctx.fillStyle = '#cde4c9'
    ctx.fill()
    if (k > 0.43) {
      ctx.beginPath()
      for (const building of buildings) {
        if (!visible(project(building[0]), 90 * k)) continue
        trace(building.map(project))
        ctx.closePath()
      }
      ctx.fillStyle = '#dfdfd9'
      ctx.fill()
    }
    const roads = base.roads
      .map(([title, path]) => [title, path.map(project)])
      .filter(([, p]) => p.some((t) => visible(t, 200 * k)))
    const streetWidth = clamp(15 * k, 9, 56)
    ctx.beginPath()
    for (const [, pts] of roads) trace(pts)
    stroke('#d5d7d1', streetWidth + 1.5)
    stroke('#fffefa', streetWidth)
    lines = []
    for (const f of plan.faces) {
      for (const z of f.zones) {
        if (!visible(project(z.point), 150 * k)) continue
        const pts = z.line.map(project)
        // Separate opposite sides at phone scale. Routing uses the original geometry.
        const offset = Math.max(0, 4.1 - 5 * k)
        for (const p of pts) {
          if (f.side === 'West') p[0] -= offset
          if (f.side === 'East') p[0] += offset
          if (f.side === 'South') p[1] += offset
          if (f.side === 'North') p[1] -= offset
        }
        lines.push({ f, z, pts })
      }
    }
    const width = clamp(3.2 * k + 1, 3, 8)
    for (const swept of [false, true]) {
      ctx.beginPath()
      for (const item of lines) if (Boolean(item.z.swept) === swept) trace(item.pts)
      stroke('#fff', width + 1.6)
      stroke(swept ? blue : green, width)
    }
    if (selection?.zone) {
      ctx.beginPath()
      trace(selection.zone.line.map(project))
      stroke('#fff', 12)
      stroke(color(selection.zone), 8)
    }

    const origin = project([0, 0])
    markers = plan.picks.map((f, i) => ({ f, i, p: project(f.point) }))
    const occupied = []
    function reserve(x, y, a, b) {
      if (occupied.some(([u, v, c, d]) => Math.abs(x - u) < a + c && Math.abs(y - v) < b + d))
        return false
      occupied.push([x, y, a, b])
      return true
    }
    for (const {
      p: [x, y],
    } of markers)
      occupied.push([x, y - 17, 22, 23])
    const [ax, ay] = origin
    let labelX = ax - 34
    if (markers.some(({ p }) => Math.abs(p[0] - labelX) < 46 && Math.abs(p[1] - ay - 17) < 34))
      labelX = ax + 34
    occupied.push([labelX, ay, 35, 17])
    if (selection) {
      const [x, y] = project(selection.point)
      occupied.push([x, y - 17, 24, 30])
    }
    const labels = roads
      .map(([name, pts]) => {
        const a = pts[0],
          b = pts.at(-1)
        return { name, p: middle(a, b), theta: angle(a, b), len: distance(a, b) }
      })
      .filter((r) => r.name && r.len > 32 && visible(r.p, 0))
    labels.sort((a, b) => distance(a.p, [w / 2, h / 2]) - distance(b.p, [w / 2, h / 2]))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const used = new Map()
    const font = clamp(10 + k * 1.8, 11, 15)
    ctx.font = '650 ' + font + 'px DM, sans-serif'
    for (const { name, p, theta, len } of labels) {
      const txt =
        name.replace('South Van Ness', 'S Van Ness') + (/^\d+(st|nd|rd|th)$/.test(name) ? ' St' : '')
      const width = ctx.measureText(txt).width
      if (len < width * 0.8 || used.get(name)?.some((q) => distance(p, q) < 235)) continue
      const x = Math.abs(Math.cos(theta)),
        y = Math.abs(Math.sin(theta))
      if (!reserve(...p, (x * width) / 2 + 10, (y * width) / 2 + 11)) continue
      used.set(name, [...(used.get(name) || []), p])
      ctx.save()
      ctx.translate(...p)
      ctx.rotate(Math.abs(theta) > Math.PI / 2 ? theta - Math.PI : theta)
      ctx.strokeStyle = '#fffefa'
      ctx.lineWidth = 3
      ctx.strokeText(txt, 0, 0)
      ctx.fillStyle = '#697070'
      ctx.fillText(txt, 0, 0)
      ctx.restore()
    }

    ctx.save()
    ctx.shadowColor = '#10302a30'
    ctx.shadowBlur = 6
    ctx.shadowOffsetY = 2
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.roundRect(labelX - 25, ay - 13, 50, 26, 8)
    ctx.fill()
    circle(ax, ay, 7, 'white')
    ctx.restore()
    circle(ax, ay, 4.5, ink)
    ctx.font = 'bold 13px DM,sans-serif'
    ctx.fillStyle = 'white'
    ctx.fillText('Arda', labelX, ay + 0.5)
    for (const { f, i, p } of markers) {
      if (selection && distance(project(selection.point), p) < 42) continue
      pin(p, color(f), i + 1)
    }
    if (selection) pin(project(selection.point), selection.zone ? color(selection.zone) : ink)
  }
  function pin([x, y], c, num) {
    ctx.save()
    ctx.translate(x, y)
    ctx.shadowColor = '#0b2e3644'
    ctx.shadowOffsetY = 2
    ctx.shadowBlur = 5
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(-4, -6, -16, -11, -16, -23)
    ctx.arc(0, -23, 16, Math.PI, 2 * Math.PI)
    ctx.bezierCurveTo(16, -11, 4, -6, 0, 0)
    ctx.closePath()
    ctx.fillStyle = c
    ctx.fill()
    ctx.shadowBlur = ctx.shadowOffsetY = 0
    stroke('white', 2.5)
    if (num) {
      ctx.font = 'bold 17px DM,sans-serif'
      ctx.fillStyle = 'white'
      ctx.fillText(num, 0, -22)
    } else circle(0, -23, 6, 'white')
    ctx.restore()
  }
  function flush() {
    if (frame) {
      cancelAnimationFrame(frame)
      paint()
    }
  }
  function tap(p) {
    // Recenter and the next tap can both arrive before the next frame on iOS.
    flush()
    const marker = markers.find(
      (m) =>
        (!selection || distance(project(selection.point), m.p) >= 42) &&
        distance([m.p[0], m.p[1] - 21], p) < 21,
    )

    if (marker) return onSelect(marker.f, marker.f.zones[0])
    const nearest = lines.map((l) => ({ ...l, d: lineDistance(p, l.pts) })).sort((a, b) => a.d - b.d)[0]
    if (nearest && nearest.d < Math.min(13, 6 + 3 * k)) return onSelect(nearest.f, nearest.z)
    const point = unproject(p)
    let best = Infinity,
      street = ''
    for (const [name, line] of base.roads) {
      const d = lineDistance(point, line)
      if (d < best) {
        best = d
        street = name
      }
    }
    onSelect(null, null, point, best < 65 ? street : '')
  }
  function zoom(factor, at = [w / 2, h / 2], to = at) {
    const before = unproject(at)
    k = clamp(k * factor, 0.21, 6)
    const after = unproject(to)
    cx = clamp(cx + before[0] - after[0], -1100, 1100)
    cy = clamp(cy + before[1] - after[1], -1050, 1050)
    draw()
  }
  const pointers = new Map()
  const local = (e) => {
    const b = canvas.getBoundingClientRect()
    return [e.clientX - b.left, e.clientY - b.top]
  }
  let start
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, local(e))
    start = pointers.size === 1 ? local(e) : null
  }
  canvas.onpointermove = (e) => {
    if (!pointers.has(e.pointerId)) return
    const prev = [...pointers.values()],
      p = local(e)
    pointers.set(e.pointerId, p)
    if (start && distance(start, p) < 6) return
    start = null
    const next = [...pointers.values()]
    if (prev.length === 1) zoom(1, prev[0], p)
    if (prev.length === 2)
      zoom(distance(...next) / (distance(...prev) || 1), middle(...prev), middle(...next))
  }
  canvas.onpointerup = (e) => {
    pointers.delete(e.pointerId)
    if (start && distance(start, local(e)) < 6) tap(local(e))
    start = null
  }
  canvas.onpointercancel = (e) => {
    pointers.delete(e.pointerId)
    start = null
  }
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * 0.002), local(e))
    },
    { passive: false },
  )
  new ResizeObserver(resize).observe(canvas)
  document.fonts.ready.then(draw)
  fetch('./data/buildings.json')
    .then((r) => r.json())
    .then((b) => {
      buildings = b
      draw()
    })
    .catch(() => {})
  return {
    zoom,
    update(next) {
      plan = next
      selection = null
      resize()
    },
    select(next) {
      selection = next
      if (next) focus(next.point)
      else draw()
      flush()
    },
    fit,
  }
}

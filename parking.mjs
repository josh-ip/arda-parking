const sf = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
export function today(now = new Date()) {
  const parts = Object.fromEntries(sf.formatToParts(now).map(({ type, value }) => [type, value]))
  return [parts.year, parts.month, parts.day].join('-')
}
export const shift = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10)
export const clock = (mins) => {
  const h = Math.floor(mins / 60)
  return (
    (h % 12 || 12) +
    (mins % 60 ? ':' + String(mins % 60).padStart(2, '0') : '') +
    (h % 24 < 12 ? ' AM' : ' PM')
  )
}
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const directions = (data, p) => {
  const [lng, lat] = p.map((v, i) => (v / data.scale[i] + data.center[i]).toFixed(6))
  return (
    'https://www.google.com/maps/dir/?api=1&destination=' +
    lat +
    '%2C' +
    lng +
    '&travelmode=driving&dir_action=navigate'
  )
}

function calendar(date) {
  const day = new Date(date)
  const wd = day.getUTCDay(),
    month = day.getUTCMonth() + 1,
    d = day.getUTCDate()
  const week = Math.ceil(d / 7)
  // SFMTA confirms through Jan 1, 2027. Suppress sweep bonuses on possible
  // future holidays, without making extra parking available on those days.
  const full = ['2026-01-01', '2026-11-26', '2026-12-25', '2027-01-01'].includes(date)
  const partial = ['01-19', '02-16', '05-25', '06-19', '07-03', '09-07', '10-12', '11-11', '11-27']
  const possible =
    date > '2027-01-01' &&
    ((month <= 2 && wd === 1 && week === 3) ||
      (month === 1 && d <= 2) ||
      (month === 5 && wd === 1 && d >= 25) ||
      (month === 6 && d >= 18 && d <= 20) ||
      (month === 7 && d >= 3 && d <= 5) ||
      (month === 9 && wd === 1 && week === 1) ||
      (month === 10 && wd === 1 && week === 2) ||
      (month === 11 &&
        ((d >= 10 && d <= 12) || (wd === 4 && week === 4) || (wd === 5 && d >= 23 && d <= 29))) ||
      (month === 12 && ((d >= 24 && d <= 26) || d === 31)))
  const daytime = date.startsWith('2026') && partial.includes(date.slice(5))
  return { date, wd, week, full, daytime, possible }
}

function intervals(rules, day) {
  const result = []
  for (const [kind, days, start, end, weeks, from, to] of rules) {
    if ((from && day.date < from) || (to && day.date > to)) continue
    const active = (wd, w) => days.includes(String(wd)) && weeks.includes(String(w))
    const sweep = kind === 'sweep' || kind === 'clean'
    if (sweep && (day.full || (day.daytime && start >= 360 && end <= 840))) continue
    if (active(day.wd, day.week)) result.push({ kind, start, end: end < start ? 1440 : end })
    if (end < start && end > 0) {
      const prev = calendar(shift(day.date, -1))
      if (active(prev.wd, prev.week)) result.push({ kind, start: 0, end })
    }
  }
  return result
}

function available(zone, sweeps, day, arrive, leave) {
  const rules = intervals(zone.rules, day)
  const allowed = rules.filter((r) => r.kind === 'free').sort((a, b) => a.start - b.start)
  let from = arrive,
    until = arrive
  for (const r of allowed) {
    if (r.start <= until && r.end > until) {
      if (until === arrive) from = r.start
      until = r.end
    }
  }
  if (until < leave) return
  let swept = 0
  for (const r of [...rules, ...sweeps]) {
    if (r.kind === 'free') continue
    if (r.start < leave && r.end > arrive) return
    if (r.start >= leave) until = Math.min(until, r.start)
    if (r.end <= arrive) from = Math.max(from, r.end)
    if (
      r.kind === 'clean' &&
      !day.possible &&
      r.end <= arrive &&
      r.end <= 720 &&
      arrive - r.end <= 60 &&
      sweeps.some((s) => s.end === r.end)
    ) {
      swept = Math.max(swept, r.end)
    }
  }
  return { ...zone, point: midpoint(zone.line), swept, from, until }
}

function midpoint(line) {
  const lengths = line.slice(1).map((p, i) => distance(p, line[i]))
  let left = lengths.reduce((a, b) => a + b, 0) / 2
  for (const [i, len] of lengths.entries()) {
    if (left <= len && len) return line[i].map((x, j) => x + ((line[i + 1][j] - x) * left) / len)
    left -= len
  }
  return line[0]
}

export function plan(data, date, arrive = 480, leave = 1080, mode = 'sweep') {
  if (!(arrive >= 0 && arrive < leave && leave <= 1440)) throw Error('Choose a departure after arrival.')
  const day = calendar(date)
  const dt = (n) =>
    date + 'T' + String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
  const excluded = new Set(
    data.alerts
      .filter(([type, , a, b]) =>
        type === 'permit' ? a <= date && b >= date : a < dt(leave) && b > dt(arrive),
      )
      .map((a) => a[1]),
  )
  const faces = []
  for (const face of data.faces) {
    if (excluded.has(face.id)) continue
    const sweeps = intervals(face.sweeps, day)
    const zones = face.zones.map((z) => available(z, sweeps, day, arrive, leave)).filter(Boolean)
    if (!zones.length) continue
    zones.sort((a, b) => b.swept - a.swept || b.spaces - a.spaces)
    const point = zones[0].point
    const [x, y] = point
    const walk = Math.max(1, Math.round((Math.abs(x - 0.074 * y) + Math.abs(y + 0.074 * x)) / 76))
    const spaces = zones.reduce((sum, z) => sum + z.spaces, 0)
    faces.push({ ...face, point, walk, spaces, zones, swept: zones[0].swept })
  }
  const allZones = faces.flatMap((f) => f.zones)
  for (const f of faces) {
    // Count adjacent options once per physical stretch, with a 150 m radius.
    f.nearby = allZones.reduce((sum, g) => sum + (distance(f.point, g.point) <= 150 ? g.spaces : 0), 0)
    f.density = f.nearby * 0.28 + Math.min(f.spaces, 25) * 1.2 - f.walk * 5
    f.fresh = f.swept ? 68 - (arrive - f.swept) * 0.6 - f.walk * 2 : 0
  }
  const picks = []
  for (let i = 0; i < 3; i++) {
    // In sweep mode, reserve the second choice for a dense, close fallback.
    const score = (f) => f.density + (mode === 'sweep' && i !== 1 ? Math.max(0, f.fresh) : 0)
    const eligible = faces.filter((f) =>
      picks.every((p) => p.id !== f.id && distance(p.point, f.point) >= 145),
    )
    eligible.sort((a, b) => score(b) - score(a) || a.walk - b.walk || a.id.localeCompare(b.id))
    if (eligible.length) picks.push(eligible[0])
  }
  return { day, faces, picks }
}

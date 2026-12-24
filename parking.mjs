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
function coordinates(data, p) {
  const [lng, lat] = p.map((v, i) => (v / data.scale[i] + data.center[i]).toFixed(6))
  return lat + '%2C' + lng
}

export function streetView(data, zone) {
  const { point, view = point } = zone
  // Aim obliquely at the selected curb so the row is visible down the block.
  const bearing = (Math.atan2(point[0] - view[0], view[1] - point[1]) * 180) / Math.PI
  const heading = zone.view ? Math.round((bearing + 305) % 360) : 0
  return (
    'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' +
    coordinates(data, view) +
    '&heading=' +
    heading +
    '&pitch=-13&fov=100'
  )
}

export const directions = (data, p) => {
  return (
    'https://www.google.com/maps/dir/?api=1&destination=' +
    coordinates(data, p) +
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
  const point = midpoint(zone.line)
  const [x, y] = point
  const meters = zone.meters ?? Math.abs(x - 0.074 * y) + Math.abs(y + 0.074 * x)
  const walk = Math.max(1, Math.ceil(meters / 76))
  return { ...zone, spaces: zone.estimate ?? zone.spaces, point, walk, swept, from, until }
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
    let zones = face.zones.map((z) => available(z, sweeps, day, arrive, leave)).filter(Boolean)
    if (mode === 'rows') zones = zones.filter((z) => z.layout === 'perpendicular')
    if (!zones.length) continue
    zones.sort(
      (a, b) => (mode === 'sweep' && b.swept - a.swept) || b.spaces - a.spaces || a.walk - b.walk,
    )
    const { point, walk, swept } = zones[0]
    const spaces = zones.reduce((sum, z) => sum + z.spaces, 0)
    faces.push({ ...face, point, walk, spaces, zones, swept })
  }
  const totals = new Map()
  for (const f of faces) totals.set(f.id, (totals.get(f.id) || 0) + f.spaces)
  const allZones = faces.flatMap((f) => f.zones)
  for (const f of faces) {
    f.blockSpaces = totals.get(f.id)
    // Count adjacent options once per physical stretch, with a 150 m radius.
    f.nearby = allZones.reduce((sum, g) => sum + (distance(f.point, g.point) <= 150 ? g.spaces : 0), 0)
    // Prioritize a good first pass. Separated short curb cuts are less
    // useful than a long run, even if the side totals are identical.
    f.density =
      f.nearby * 0.22 +
      Math.min(f.spaces, 32) * 1.25 +
      Math.min(f.zones[0].spaces, 20) * 0.85 -
      f.walk * 5.5
    f.fresh = f.swept ? 68 - (arrive - f.swept) * 0.27 - f.walk * 2 : 0
  }
  const picks = []
  for (let i = 0; i < 3; i++) {
    const sweepFirst = mode === 'sweep' && (i === 0 || Boolean(picks[0]?.swept))
    // Keep an easy backup by Arda even if it sits around the corner
    // from the sweep. Use the last slot for another area with more curb.
    const closeBackup = sweepFirst && i === 1
    const spacing = closeBackup ? 75 : mode === 'rows' ? 95 : 145
    const score = (f) => {
      if (closeBackup) return f.density - f.walk * 6
      if (sweepFirst) return f.density + Math.max(0, f.fresh) * (i === 0 ? 1 : 0.3)
      return f.density - (picks.some((p) => p.street === f.street) ? 12 : 0)
    }
    const eligible = faces.filter((f) =>
      picks.every((p) => p.id !== f.id && distance(p.point, f.point) >= spacing),
    )
    eligible.sort((a, b) => score(b) - score(a) || a.walk - b.walk || a.id.localeCompare(b.id))
    if (eligible.length) picks.push(eligible[0])
  }
  return { day, faces, picks, excluded }
}

// For an uncolored street, explain block-wide exclusions without claiming
// the exact position of a dropped pin is a parking space.
export function constraint(data, results, id, arrive, leave) {
  if (results.excluded.has(id)) return 'Listed street-use permit or closure'
  const faces = data.faces.filter((f) => f.id === id)
  if (!faces.length || results.faces.some((f) => f.id === id)) return ''
  const zones = faces.flatMap((f) => f.zones)
  const limits = new Set()
  for (const z of zones) {
    if (!z.permit) continue
    const policy = z.rules.find((r) => r[0] === 'rpp')
    if (!policy) continue
    if (!intervals([policy], results.day).some((r) => r.start < leave && r.end > arrive)) continue
    const [area, hours] = z.permit
    limits.add(
      hours + '-hour limit without Permit ' + area + ' · ' + clock(policy[2]) + '–' + clock(policy[3]),
    )
  }
  if (limits.size === 1) return [...limits][0]
  if (
    faces.every((f) => intervals(f.sweeps, results.day).some((r) => r.start < leave && r.end > arrive))
  )
    return 'Sweeping during your stay'
  return ''
}

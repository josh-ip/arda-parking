import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plan, today, directions, streetView, constraint, shift, distance } from '../parking.mjs'
const data = JSON.parse(readFileSync(new URL('../data/parking.json', import.meta.url)))
const wed = '2026-12-23'
test('the day rolls over in San Francisco', () => {
  assert.equal(today(new Date('2026-12-24T07:59:00Z')), wed)
  assert.equal(today(new Date('2026-12-24T08:00:00Z')), '2026-12-24')
})
test('Wednesday and Thursday choose opposite 18th Street curbs', () => {
  for (const [date, side] of [
    [wed, 'South'],
    ['2026-12-24', 'North'],
  ]) {
    const { picks, faces } = plan(data, date)
    const f = picks[0]
    assert.equal(f.id, '874000')
    assert.equal(f.side, side)
    assert.equal(f.swept, 480)
    assert.equal(new Set(picks.map((p) => p.id)).size, 3)
    assert.ok(faces.every((p) => p.zones.every((z) => z.from <= 480 && z.until >= 1080)))
    assert.ok(!faces.some((p) => p.id === '875000'))
    const url = new URL(directions(data, f.point))
    assert.equal(url.hostname, 'www.google.com')
    assert.match(url.searchParams.get('destination'), /^37\.762\d+,-122\.415\d+/)
  }
})
test('Alabama fits a daytime stay. A later stay excludes it.', () => {
  const alabama = (end) => plan(data, wed, 480, end).faces.filter((f) => f.id === '2108000')
  assert.equal(alabama(1320).length, 2)
  assert.equal(alabama(1321).length, 0)
})
test('a sweep during parking excludes the curb, and the bonus expires', () => {
  const south = (n) => plan(data, wed, n).faces.find((f) => f.id === '874000' && f.side === 'South')
  assert.equal(south(479), undefined)
  assert.equal(south(540).swept, 480)
  assert.equal(south(541).swept, 0)
  assert.ok(plan(data, '2026-12-25').faces.every((f) => !f.swept))
  assert.throws(() => plan(data, wed, 540, 480))
})
test('density can change the first pick, and closures exclude an entire block', () => {
  const first = plan(data, wed, 480, 1080, 'dense').picks[0]
  assert.equal(first.street, 'Shotwell')
  const closed = {
    ...data,
    alerts: [...data.alerts, ['closure', first.id, wed + 'T09:00', wed + 'T12:00']],
  }
  assert.ok(!plan(closed, wed).faces.some((f) => f.id === first.id))
})

test('December 29 shows the north side of 18th and respects the adjacent street permit', () => {
  const date = '2026-12-29'
  const on18th = (data) => plan(data, date).faces.filter((f) => f.street === '18th' && f.swept === 480)
  assert.deepEqual(
    on18th(data).map((f) => [f.id, f.side]),
    [['874000', 'North']],
  )
  assert.ok(on18th({ ...data, alerts: [] }).some((f) => f.id === '875000' && f.side === 'North'))
})

test('a sweep, easy backup and perpendicular row address different searches', () => {
  const { picks } = plan(data, wed)
  assert.deepEqual(
    picks.map((f) => [f.street, f.side, f.walk]),
    [
      ['18th', 'South', 2],
      ['Shotwell', 'East', 1],
      ['Alabama', 'East', 7],
    ],
  )
  assert.deepEqual(
    picks.map((f) => f.zones[0].spaces),
    [12, 21, 16],
  )
  const [sweep, close, rows] = picks
  assert.equal(sweep.swept, 480)
  assert.equal(close.spaces, 23)
  assert.equal(rows.zones[0].layout, 'perpendicular')
  assert.equal(rows.spaces, 32)
  assert.equal(rows.blockSpaces, 58)
  const url = new URL(streetView(data, rows.zones[0]))
  assert.equal(url.searchParams.get('map_action'), 'pano')
  assert.match(url.searchParams.get('viewpoint'), /^37\.761\d+,-122\.4120/)
  assert.ok(Math.abs(Number(url.searchParams.get('heading')) - 30) < 4)
  assert.ok(rows.walk > close.walk)
})

test('mixed layouts adjust only the reviewed stretches and keep permit and time rules', () => {
  const normal = plan(data, wed)
  const rows = plan(data, wed, 480, 1080, 'rows')
  const find = (r, id, side) => r.faces.find((f) => f.id === id && f.side === side)
  assert.equal(find(normal, '2108000', 'East').blockSpaces, 40)
  assert.equal(find(rows, '2108000', 'East').blockSpaces, 38)
  assert.equal(find(normal, '2109000', 'West').spaces, 19)
  assert.equal(find(rows, '2109000', 'West'), undefined)
  assert.equal(find(rows, '2109000', 'East').spaces, 12)
  assert.ok(rows.faces.every((f) => f.zones.every((z) => z.layout === 'perpendicular')))
  assert.ok(!plan(data, wed, 480, 1321, 'rows').faces.some((f) => f.id === '2108000'))
  const closed = { ...data, alerts: [...data.alerts, ['permit', '2112000', wed, wed]] }
  assert.ok(!plan(closed, wed, 480, 1080, 'rows').faces.some((f) => f.id === '2112000'))
  for (const f of data.faces)
    for (const z of f.zones) {
      if (z.layout) assert.ok(z.estimate >= z.spaces && z.estimate <= 2 * z.spaces)
      else assert.equal(z.estimate, undefined)
    }
})

test('Shotwell south of 19th has a daytime limit and Sunday general parking', () => {
  const tue = plan(data, '2026-12-29')
  const south = (f) => f.street === 'Shotwell' && parseInt(f.a) >= 19
  assert.ok(!tue.faces.some(south))
  assert.match(constraint(data, tue, '11837000', 480, 1080), /1-hour limit without Permit I/)
  assert.match(constraint(data, tue, '875000', 480, 1080), /permit or closure/)
  assert.equal(tue.faces.find((f) => f.id === '5695000' && f.side === 'West').spaces, 14)
  const sunday = plan(data, '2026-12-27')
  const sat = plan(data, '2026-12-26')
  assert.equal(sunday.faces.find((f) => f.id === '11837000').blockSpaces, 34)
  assert.equal(constraint(data, sunday, '11837000', 480, 1080), '')
  assert.ok(!sat.faces.some((f) => f.id === '11837000'))
  assert.ok(!sunday.faces.some((f) => f.id === '11839000'))
})

test('capacity includes each eligible stretch within 150 metres once', () => {
  const { faces, picks } = plan(data, wed, 480, 1080, 'dense')
  const zones = faces.flatMap((f) => f.zones)
  for (const f of picks) {
    assert.equal(
      f.nearby,
      zones.filter((z) => distance(z.point, f.point) <= 150).reduce((n, z) => n + z.spaces, 0),
    )
    assert.equal(
      f.blockSpaces,
      faces.filter((g) => g.id === f.id).reduce((n, g) => n + g.spaces, 0),
    )
  }
  assert.ok(
    !data.faces
      .filter((f) => f.id === '12029000')
      .flatMap((f) => f.zones)
      .some((z) => z.spaces === 28),
  )
})

test('all three modes use distinct, eligible blocks throughout the 56-day comparison', () => {
  for (let i = 0; i < 56; i++) {
    for (const mode of ['sweep', 'dense', 'rows']) {
      const { picks, excluded } = plan(data, shift(wed, i), 480, 1080, mode)
      assert.equal(new Set(picks.map((f) => f.id)).size, 3)
      for (const f of picks) {
        assert.ok(!excluded.has(f.id))
        assert.ok(f.zones.every((z) => z.from <= 480 && z.until >= 1080))
        assert.ok(f.walk > 0 && f.walk <= 15)
        assert.deepEqual(f.point, f.zones[0].point)
      }
    }
  }
})

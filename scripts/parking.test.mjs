import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plan, today, directions } from '../parking.mjs'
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

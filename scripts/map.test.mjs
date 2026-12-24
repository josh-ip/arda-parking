import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plan } from '../parking.mjs'
import { blockGuides, nearestZone } from '../map.mjs'
const data = JSON.parse(readFileSync(new URL('../data/parking.json', import.meta.url)))

test('Folsom segments merge per side and point to real curb stretches', () => {
  const faces = plan(data, '2026-12-23').faces.filter((f) => f.id === '5693000')
  const lines = faces.flatMap(blockGuides)
  assert.equal(lines.length, 2)
  for (const guide of lines) {
    assert.ok(guide.zones.length > 1)
    for (const z of guide.zones) assert.equal(nearestZone(guide, z.point), z)
  }
  const west = lines.find((l) => l.face.side === 'West')
  assert.deepEqual(nearestZone(west, [119, 51]).point, west.zones.at(-2).point)
})

test('reversed fragments follow street order without mixing blue and green', () => {
  const guide = (a, b, swept = 0) => ({
    line: [
      [a, 0],
      [b, 0],
    ],
    swept,
  })
  const zones = [guide(20, 18), guide(4, 0), guide(10, 14, 480), guide(6, 8)]
  const lines = blockGuides({ side: 'North', zones })
  assert.deepEqual(
    lines.map((l) => l.points.map((p) => p[0])),
    [
      [0, 4, 6, 8],
      [10, 14],
      [18, 20],
    ],
  )
  assert.equal(nearestZone(lines[0], [5.9, 0]), zones[3])
  assert.deepEqual(zones[1].line, [
    [4, 0],
    [0, 0],
  ])
})

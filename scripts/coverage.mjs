// Run with node scripts/coverage.mjs to reproduce the schedule analysis.
import { readFileSync } from 'node:fs'
import { plan, shift } from '../parking.mjs'
const data = JSON.parse(readFileSync(new URL('../data/parking.json', import.meta.url)))
const first = data.checked
const dates = Array.from({ length: 56 }, (_, i) => shift(first, i))
console.log(first, 'through', dates.at(-1))
for (const arrival of [360, 465, 480, 510, 540, 555]) {
  const days = dates.map((date) => {
    const { faces, day, picks } = plan(data, date, arrival)
    const eligible = faces.filter((f) => f.walk <= 5 && f.swept)
    const exact = eligible.filter((f) => f.swept === arrival)
    const count = (fs) => new Set(fs.map((f) => f.id)).size
    return {
      date,
      work: day.wd >= 1 && day.wd <= 5,
      blocks: count(eligible),
      exact: count(exact),
      on18th: eligible.some((f) => f.id === '874000'),
      primary: picks[0]?.swept > 0,
      holiday: day.full || day.daytime || day.possible,
    }
  })
  const weekdays = days.filter((d) => d.work)
  const swept = weekdays.filter((d) => d.blocks)
  console.log({
    arrival,
    weekdays: weekdays.length,
    withinHour: swept.length,
    exact: weekdays.filter((d) => d.exact).length,
    primary: weekdays.filter((d) => d.primary).length,
    allDays: days.filter((d) => d.blocks).length,
    on18th: weekdays.filter((d) => d.on18th).length,
    medianBlocks: swept.map((d) => d.blocks).sort((a, b) => a - b)[Math.floor(swept.length / 2)] || 0,
  })
  if (arrival === 480)
    console.log(
      'No qualifying nearby sweep',
      weekdays.filter((d) => !d.blocks),
    )
}

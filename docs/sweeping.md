# How often does sweeping help near Arda?

**Keep sweep-first for an 8 AM arrival.** On 36 of 40 weekdays (90%), at least one nearby block had a published cleaning window ending at 8 AM and an unmetered stretch that covered the full stay to 6 PM. On those days the median was five qualifying blocks. Across all 56 calendar days, coverage was 64%.

Start on **18th between Shotwell and Folsom**. The south side has the 8 AM finish on Monday, Wednesday and Friday. The north side has it on Tuesday and Thursday. Look at the posted signs for each stretch, especially near loading zones. The schedule cannot tell us how quickly drivers take the spaces.

## What changes with arrival time?

Each row uses the same 6 PM departure. The recent-sweep window is inclusive of the last 60 minutes, ending at the selected arrival time.

| Arrival | Weekdays with a nearby recent sweep | Weekdays ending exactly at arrival |
| --- | ---: | ---: |
| 7:45 AM | 0 of 40 | 0 |
| 8 AM | 36 of 40 | 36 |
| 8:30 AM | 36 of 40 | 0 |
| 9 AM | 36 of 40 | 0 |
| 9:15 AM | 0 of 40 | 0 |

At 7:45 the 8 AM curbs are still off limits. By 9:15 that sweep has aged out of the ranking bonus. A potentially usable space then appears in green.

## How to interpret this

- The model covers December 23, 2026 through February 16, 2027, including holidays. It uses the December 18 curb inventory, with street-use permits and closures checked December 23. It models a repeating schedule, with no field observations.
- A day counts once if at least one eligible block side is within an estimated five-minute walk of 430 Shotwell. The app uses a grid-distance estimate at 76 m/min. Both the curb policy and Public Works schedule must agree on the end time. We exclude listed overlapping street closures and active street-use permits at the block level.
- Christmas and New Year’s Day have confirmed suspensions. The model also withholds the sweep bonus on January 18 and February 15 as a precaution pending the 2027 calendar.
- This measures how often a sweep can guide the search. It does not measure the probability of a vacancy, a completed sweep or time saved. Posted restrictions take precedence.

Run `node scripts/coverage.mjs` against the original snapshot to reproduce these counts.

Sources include [SFMTA Digital Curb](https://www.sfmta.com/digital-curb), [curb policies](https://data.sf.gov/d/wntw-x37e), [Public Works street cleaning](https://data.sf.gov/d/yhqp-riqs), [holiday enforcement](https://www.sfmta.com/getting-around/drive-park/holiday-enforcement-schedule), [street-use permits](https://data.sf.gov/d/x8nh-xzn6) and [temporary closures](https://data.sf.gov/d/8x25-yybr).

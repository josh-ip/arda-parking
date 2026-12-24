# Park near Arda

[Open the mobile map](https://josh-ip.github.io/arda-parking/) · [Read the sweep analysis](docs/sweeping.md) · [See the parking layout review](docs/layout.md)

Find three blocks near 430 Shotwell Street for a same-day stay. Defaults to today in San Francisco, 8 AM–6 PM. Tap **Maps** to drive to a block, or tap the map to place a pin. Swipe through the dates and tap a day to compare the same area. The bottom bar shows the first pick and a direct Maps link. Tap or swipe up for the ranked list. Tap a pin for hours, side, Street View and the next pick.

Each colored line joins eligible stretches of one block side. It can span gaps such as driveways or loading zones. A tap chooses the nearest eligible stretch along that line for hours and directions. The map preserves your zoom level.

Blue marks a scheduled morning sweep ending at most an hour before arrival. Green marks other eligible curb. Both colors require free general parking throughout the stay. The app ignores zones with no recorded spaces, metered stretches, and overlapping restrictions. Always check temporary signs, colored curbs, driveways, hydrants and intersection clearance.

Sweep first prioritizes a recent sweep, reserving the second recommendation for a dense fallback. Dense areas ranks estimated capacity on the selected side and within 150 m of the suggested point, with a walking-distance penalty. The 90° parking filter shows only reviewed perpendicular rows. The guide favors long stretches and separates suggestions by 145 m, with closer alternatives permitted for the short-walk backup and the 90° filter. The estimates describe mapped capacity and cannot predict vacancies.

## Run and maintain

Serve the repository root with `python3 -m http.server 8000`. No build step or API key is needed. Run `node --test --test-concurrency=1 scripts/map.test.mjs scripts/parking.test.mjs` for the snapshot checks and `node scripts/coverage.mjs` for the 56-day analysis.

Run `python3 scripts/refresh.py` from the root with Python 3.10+ and curl to rebuild the data from city sources. The script caches downloads locally by SF date. Recheck scripts/layout.py against current imagery and update snapshot tests and holiday exceptions when refreshing. Publish the data files on main to update GitHub Pages. Reloading the site on a later day checks current permits and closures in the background. Failures fall back to the dated snapshot. Curb inventory and recurring sweeps remain static until rebuilt. Holiday enforcement is confirmed through January 1, 2027. Later potential holidays suppress sweep bonuses conservatively.

## Data and credits

- [SFMTA Digital Curb](https://www.sfmta.com/digital-curb), [curb policies](https://data.sf.gov/d/wntw-x37e), [meter inventory](https://data.sf.gov/d/8vzz-qzz9), [Public Works cleaning](https://data.sf.gov/d/yhqp-riqs) and [holiday rules](https://www.sfmta.com/getting-around/drive-park/holiday-enforcement-schedule)
- [Parking time limits](https://data.sf.gov/d/hi6h-neyh), [permits](https://data.sf.gov/d/x8nh-xzn6) and [street closures](https://data.sf.gov/d/8x25-yybr)
- Map drawn locally from DataSF [streets](https://data.sf.gov/d/3psu-pn9h), [buildings](https://data.sf.gov/d/ynuv-fyni), [parks](https://data.sf.gov/d/gtr9-ntp6) and [addresses](https://data.sf.gov/d/3mea-di5p)
- [DM Sans](font/OFL.txt) under the SIL Open Font License

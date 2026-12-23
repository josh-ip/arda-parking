// The daily permit/closure check is independent of the bundled curb map.
async function records(id, fields, filter) {
  const params = new URLSearchParams({ $select: fields, $where: filter, $limit: '5000' })
  const r = await fetch('https://data.sf.gov/resource/' + id + '.json?' + params, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(6000),
  })
  if (!r.ok) throw Error('City feed unavailable')
  const rows = await r.json()
  if (!Array.isArray(rows) || rows.length >= 5000) throw Error('Incomplete city feed')
  return rows
}

export async function refreshAlerts() {
  const [permits, closures] = await Promise.all([
    records(
      'x8nh-xzn6',
      'cnn,permit_start_date,permit_end_date',
      "permit_zipcode in ('94110','94103','94107') or analysis_neighborhood in ('Mission','Potrero Hill','Mission Bay','South of Market')",
    ),
    records(
      '8x25-yybr',
      'cnn,start_dt,end_dt',
      "intersects(shape,'POLYGON ((-122.431 37.750, -122.401 37.750, -122.401 37.773, -122.431 37.773, -122.431 37.750))') and upper(status)='PERMITTED'",
    ),
  ])
  if (!permits.length) throw Error('Permit feed empty')
  return [
    ...permits.map((r) => [
      'permit',
      r.cnn,
      r.permit_start_date?.slice(0, 10) || '0000',
      r.permit_end_date?.slice(0, 10) || '9999',
    ]),
    ...closures.map((r) => ['closure', r.cnn, r.start_dt || '0000', r.end_dt || '9999']),
  ]
}

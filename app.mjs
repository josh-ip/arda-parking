import { refreshAlerts } from './alerts.mjs'
import { today, clock, shift, plan, directions } from './parking.mjs'
import { createMap } from './map.mjs?v=2'

const $ = (id) => document.getElementById(id)
const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>'
const format = (date, options) =>
  new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(date))
const weekday = (date) => format(date, { weekday: 'short' })
const short = (date) => format(date, { month: 'short', day: 'numeric' })
const parseTime = (input) => +input.slice(0, 2) * 60 + +input.slice(3)
const inputTime = (n) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
const escape = (str) =>
  String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const street = (name) => {
  const suffix = { 'Clinton Park': '', Cunningham: ' Pl', 'Rosa Parks': ' Ln' }
  const avenue = [
    'South Van Ness',
    'Treat',
    'Potrero',
    'San Jose',
    'San Bruno',
    'Duboce',
    'Julian',
    'Ramona',
  ]
  return escape(name) + (suffix[name] ?? (avenue.includes(name) ? ' Ave' : ' St'))
}
const between = (f) => escape(f.a) + ' – ' + escape(f.b)
const status = (zone) => 'Sweep ends ' + clock(zone.swept)
const hours = (zone) =>
  (zone.from ? clock(zone.from) : 'Midnight') +
  ' – ' +
  (zone.until === 1440 ? 'midnight' : clock(zone.until))
let data,
  map,
  results,
  date = today(),
  arrive = 480,
  leave = 1080,
  mode = 'sweep',
  initial = date

function go(point, label, full = false) {
  return (
    '<a class="go" href="' +
    directions(data, point) +
    '" aria-label="Google Maps directions to ' +
    label +
    '" target="_blank" rel="noopener noreferrer">' +
    icon('go') +
    (full ? '<span><span class="long">Open in </span>Google Maps</span>' : 'Maps') +
    '</a>'
  )
}

function row(f, i, rank = true) {
  const title = street(f.street)
  return (
    '<div class="row ' +
    (f.swept ? 'blue' : '') +
    '"><button data-face="' +
    results.faces.indexOf(f) +
    '"><span class="rank">' +
    (rank ? i + 1 : '') +
    '</span>' +
    '<span class="words"><span class="title">' +
    title +
    '</span><span class="cross">' +
    between(f) +
    ' · ' +
    f.side +
    ' side</span>' +
    '<span class="meta"><span class="badge">' +
    (f.swept ? status(f) : '~' + f.nearby + ' spaces nearby') +
    '</span><span>' +
    icon('walk') +
    f.walk +
    ' min</span></span></span></button>' +
    go(f.point, title + ' between ' + escape(f.a) + ' and ' + escape(f.b)) +
    '</div>'
  )
}
function closeDetail() {
  $('detail').hidden = true
  map.select(null)
}
function select(face, zone, point = zone?.point, near = '') {
  setDrawer(false)
  const detail = $('detail')
  detail.hidden = false
  const label = face ? street(face.street) : 'Dropped pin'
  detail.innerHTML =
    '<button class="round" id="dismiss" aria-label="Clear pin">' +
    icon('close') +
    '</button><span class="title">' +
    label +
    '</span>' +
    (face
      ? '<span class="cross">' +
        between(face) +
        ' · ' +
        face.side +
        ' side</span><span class="meta ' +
        (zone.swept ? 'blue' : '') +
        '"><span class="badge">' +
        (zone.swept ? status(zone) : 'Free') +
        '</span>' +
        (zone.swept ? 'Free ' : '') +
        hours(zone) +
        '</span>'
      : '<span class="cross">' +
        (near ? 'Near ' + escape(near) + ' · ' : '') +
        'Parking unverified here</span>') +
    go(point, label, true)
  $('dismiss').onclick = closeDetail
  map.select({ face, zone, point })
}

const phone = matchMedia('(max-width: 759px)')
function setDrawer(open) {
  const expanded = phone.matches && open
  $('drawer').setAttribute('aria-expanded', String(expanded))
  $('results').classList.toggle('open', expanded)
  if (!expanded) $('list').scrollTop = 0
}

function setupDrawer() {
  const handle = $('drawer')
  const isOpen = () => handle.getAttribute('aria-expanded') === 'true'
  let startY,
    swiped = false
  handle.onpointerdown = (e) => {
    handle.setPointerCapture(e.pointerId)
    startY = e.clientY
    swiped = false
  }
  handle.onpointerup = (e) => {
    const dy = e.clientY - startY
    if (Math.abs(dy) > 18) {
      swiped = true
      setDrawer(dy < 0)
    }
  }
  handle.onclick = (e) => {
    if (!swiped || e.detail === 0) setDrawer(!isOpen())
    swiped = false
  }
  $('map').addEventListener(
    'pointerdown',
    (e) => {
      if (!isOpen()) return
      e.stopImmediatePropagation()
      setDrawer(false)
    },
    true,
  )
  phone.addEventListener('change', () => setDrawer(false))
}

function dateStrip() {
  const strip = $('dates')
  const current = today()
  const first = date < current || date > shift(current, 55) ? shift(date, -3) : current
  if (strip.dataset.first !== first || strip.dataset.today !== current) {
    strip.dataset.first = first
    strip.dataset.today = current
    strip.innerHTML = Array.from({ length: 56 }, (_, i) => {
      const d = shift(first, i)
      const label = d === current ? 'Today' : weekday(d)
      return (
        '<button data-date="' +
        d +
        '" aria-label="' +
        label +
        ', ' +
        short(d) +
        '"><span>' +
        label +
        '</span><b>' +
        String(Number(d.slice(8))) +
        '</b></button>'
      )
    }).join('')
  }
  for (const day of strip.children) {
    const active = day.dataset.date === date
    day.setAttribute('aria-pressed', String(active))
    day.tabIndex = active ? 0 : -1
  }
  $('date').querySelector('span').textContent = short(date)
  const chosen = strip.querySelector('[aria-pressed="true"]')
  const x = chosen.offsetLeft - strip.scrollLeft
  if (x < 0 || x + chosen.offsetWidth > strip.clientWidth)
    strip.scrollLeft = chosen.offsetLeft - (strip.clientWidth - chosen.offsetWidth) / 2
}

function render(keepView = false) {
  results = plan(data, date, arrive, leave, mode)
  dateStrip()
  const recent = results.faces.some((f) => f.swept)
  const density = mode === 'dense' || !recent
  $('summary').textContent = !results.faces.length
    ? 'No matches'
    : density
      ? 'Dense areas'
      : 'Sweep first'
  $('ranking').textContent = density
    ? 'We favor more spaces within 150 m of each pin and a shorter walk to Arda. Counts include occupied spaces.'
    : 'Pick 2 favors more parking within 150 m of the pin.'
  $('time').querySelector('span').textContent = clock(arrive) + ' – ' + clock(leave)
  $('day').textContent = weekday(date) + ', ' + short(date)
  $('sweep').setAttribute('aria-pressed', String(mode === 'sweep'))
  $('dense').setAttribute('aria-pressed', String(mode === 'dense'))
  const notes = []
  if (data.failed) notes.push('Permit check unavailable. Using the ' + data.checked + ' snapshot.')
  if (results.day.full || results.day.daytime || results.day.possible)
    notes.push('Holiday schedule. Check posted signs and the SFMTA calendar.')
  if (date > shift(data.asOf, 60) || date < data.asOf)
    notes.push('Outside the current data window. Treat these as estimates only.')
  if (!recent && mode === 'sweep')
    notes.push('No recent sweeps for this arrival. Ranked by nearby spaces.')
  $('notice').textContent = notes.join(' ')
  $('notice').hidden = !notes.length
  $('picks').innerHTML =
    results.picks.map((f, i) => row(f, i)).join('') ||
    '<p class="foot">No matching blocks. Try changing your hours.</p>'
  $('browse').hidden = !results.faces.length
  $('browse').textContent =
    'See all ' + new Set(results.faces.map((f) => f.id)).size + ' matching blocks'
  $('foot').textContent = 'Lines connect parking stretches on the same side. Check signs at the curb.'
  $('detail').hidden = true
  map.update(results, keepView)
}
function openEditor(calendar) {
  $('calendarField').hidden = !calendar
  $('plan').querySelector('.quick').hidden = !calendar
  $('plan').querySelector('h2').textContent = calendar
    ? 'Plan your stay'
    : 'Parking hours · ' + short(date)
  $('dateInput').value = date
  $('arrival').value = inputTime(arrive)
  $('departure').value = inputTime(leave)
  $('plan').querySelector('.validation').textContent = ''
  $('plan').showModal()
}

function search() {
  const query = $('search').value.toLowerCase().trim()
  const items = results.faces
    .filter((f) => [f.street, f.a, f.b].some((s) => s.toLowerCase().includes(query)))
    .sort((a, b) => a.walk - b.walk || b.spaces - a.spaces)
  $('matches').innerHTML = items.map((f, i) => row(f, i, false)).join('') || '<p>No matching blocks.</p>'
}
function toggleMap() {
  setDrawer(false)
  const full = document.body.classList.toggle('full')
  $('expandMap').innerHTML = icon(full ? 'close' : 'expand')
  $('expandMap').setAttribute('aria-label', full ? 'Collapse map' : 'Expand map')
}

async function init() {
  const load = async (name) => {
    const r = await fetch('./data/' + name + '.json')
    if (!r.ok) throw Error(name + ' failed to load')
    return r.json()
  }
  const [snapshot, base] = await Promise.all([load('parking'), load('streets')])
  data = snapshot
  function describeSources() {
    $('sources').textContent =
      'Curb rules as of ' +
      data.asOf +
      '. Street-use permits and closures checked ' +
      data.checked +
      '. Temporary changes may be missing.'
  }
  describeSources()
  map = createMap($('map'), base, select)
  setupDrawer()
  $('dates').onclick = (e) => {
    const d = e.target.closest('[data-date]')?.dataset.date
    if (!d) return
    date = d
    render(true)
  }
  $('dates').onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    const day = e.key === 'ArrowLeft' ? e.target.previousElementSibling : e.target.nextElementSibling
    day?.click()
    day?.focus({ preventScroll: true })
  }
  $('date').onclick = () => openEditor(true)
  $('time').onclick = () => openEditor(false)
  $('help').onclick = () => $('about').showModal()
  $('browse').onclick = () => {
    $('search').value = ''
    search()
    $('all').showModal()
    $('all').scrollTop = 0
  }
  $('search').oninput = search
  for (const el of document.querySelectorAll('[data-close]'))
    el.onclick = () => el.closest('dialog').close()
  for (const el of document.querySelectorAll('[data-add]'))
    el.onclick = () => {
      $('dateInput').value = shift(today(), Number(el.dataset.add))
    }
  $('plan').querySelector('form').onsubmit = (e) => {
    e.preventDefault()
    const a = parseTime($('arrival').value),
      b = parseTime($('departure').value)
    if (!(a < b)) {
      $('plan').querySelector('.validation').textContent = 'Choose a later departure on the same day.'
      return
    }
    arrive = a
    leave = b
    date = $('dateInput').value
    $('plan').close()
    render(true)
  }
  for (const id of ['picks', 'matches'])
    $(id).onclick = (e) => {
      const el = e.target.closest('[data-face]')
      if (!el) return
      const f = results.faces[+el.dataset.face]
      $('all').close()
      select(f, f.zones[0])
      $('detail').querySelector('a').focus({ preventScroll: true })
    }
  for (const id of ['sweep', 'dense'])
    $(id).onclick = () => {
      mode = id
      render()
    }
  $('home').onclick = () => {
    closeDetail()
    map.fit()
  }
  $('zoomIn').onclick = () => map.zoom(1.5)
  $('zoomOut').onclick = () => map.zoom(1 / 1.5)
  $('expandMap').onclick = toggleMap
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      if ($('results').classList.contains('open')) setDrawer(false)
      else if (!$('detail').hidden) closeDetail()
      else if (document.body.classList.contains('full')) toggleMap()
    }
  })
  async function checkAlerts() {
    if (data.checked === today()) return
    try {
      const fresh = await refreshAlerts()
      data.alerts = fresh
      data.checked = today()
      data.failed = false
      describeSources()
    } catch {
      data.failed = true
    }
    // Keep an active pin in place and avoid moving buttons mid-interaction.
    const updated = plan(data, date, arrive, leave, mode)
    const keys = (r) => r.faces.map((f) => f.id + f.side).join(',')
    if (keys(updated) !== keys(results)) {
      if (!$('detail').hidden || $('all').open) {
        $('notice').hidden = false
        $('notice').textContent = 'New permit information. Refresh to check your selection.'
        return
      }
      render()
    } else if (data.failed) {
      $('notice').hidden = false
      $('notice').textContent += ' Permit check unavailable. Using the ' + data.checked + ' snapshot.'
    }
  }
  function rollover() {
    const current = today()
    if (current !== initial) {
      if (date === initial) date = current
      initial = current
      render()
      checkAlerts()
    }
  }
  document.addEventListener('visibilitychange', rollover)
  setInterval(rollover, 60000)
  render()
  checkAlerts()
}
init().catch((e) => {
  console.error(e)
  setDrawer(true)
  $('picks').textContent = 'Couldn’t load the map. Check your connection and reload.'
})

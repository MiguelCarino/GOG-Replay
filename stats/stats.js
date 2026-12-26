// GOG in numbers: the whole catalog counted, from the server's daily copy of GOG's catalog, the players' list and a
// few of GOG's other pages (/rankings, schema v2). Plain DOM, CSS and SVG. Every sentence with a number is written
// from the data; nothing here is typed in except the business figures (BUSINESS) and the sourced notes (NOTES).
const $ = s => document.querySelector(s)
const n = x => x == null ? '—' : x.toLocaleString('en-US')
const sum = a => a.reduce((x, y) => x + (y || 0), 0)
const share = (a, b) => b ? 100 * a / b : 0
const pct = (a, b, digits = 0) => b ? share(a, b).toFixed(digits) + '%' : '—'
const usd = c => c == null ? '—' : '$' + (c / 100).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})
const usd0 = c => '$' + Math.round(c / 100).toLocaleString('en-US')
const big = x => x >= 1e6 ? (x / 1e6).toFixed(x >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : x >= 1e4 ? Math.round(x / 1e3) + 'k' : x >= 1e3 ? (x / 1e3).toFixed(1) + 'k' : n(x)
// 'YYYY-MM-DD…' and 'December 16 2026' (the players' list's wording) as '16 Dec 2026'; any other text as it is
const DAY = {timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'}
function day(iso) {
 if (!iso) return ''
 if (/^\d{4}-\d\d-\d\d/.test(iso)) return new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', DAY)
 const m = /^([A-Z][a-z]+)\.? (\d{1,2}),? (\d{4})$/.exec(iso.trim()), k = m ? MONTHS.indexOf(m[1].slice(0, 3)) : -1
 return k >= 0 ? new Date(Date.UTC(+m[3], k, +m[2], 12)).toLocaleDateString('en-GB', DAY) : iso
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays']
// A wait in days (the server sends days) as years from one year up, else as months
const wait = d => { if (d == null) return '—'; if (d >= 365.25) return `${(d / 365.25).toFixed(1)} years`; const m = Math.max(1, Math.round(d / 30.44)); return `${m} month${m > 1 ? 's' : ''}` }
const HALF_YEAR = 365.25 / 2
// '1 game', '2 games'
const nGames = k => `${n(k)} game${k === 1 ? '' : 's'}`
// A kind of issue inside a sentence: 'Missing Linux or Mac build' -> 'missing Linux or Mac build'
const kindInText = k => k.charAt(0).toLowerCase() + k.slice(1)
const GAME = 'https://www.gog.com/en/game/', CDN = 'https://images.gog-statics.com/'
const SHEET = 'https://docs.google.com/spreadsheets/d/14haGnU2kcY6wV6ssBeyW6_mMk6kkVqZX-QvMKlgXGu0/edit?gid=0#gid=0'
// Colours, one per thing and the same in every chart (contrast against the #19152c panel in the comments)
const C = {gog: '#cea2ff', mac: '#cea2ff', linux: '#8cc8ff', windows: '#8d7aa8', warn: '#ffb478', all: '#f1e0ff',
 ramp: ['#f1e0ff', '#cea2ff', '#a77ee8', '#8a5fd0', '#7b52c4']}   // 14.2, 8.6, 5.7, 3.9, 3.3 : 1
const FEATURES = {s: 'Single-player', o: 'Overlay', v: 'Cloud saves', p: 'Controller', a: 'Achievements', m: 'Multiplayer',
 c: 'Co-op', l: 'Leaderboards', g: 'Galaxy multiplayer'}
const SYSTEMS = {w: ['Windows only', C.windows], wol: ['Windows, Mac and Linux', C.all], wo: ['Windows and Mac', C.mac],
 wl: ['Windows and Linux', C.linux], o: ['Mac only', '#a77ee8'], l: ['Linux only', '#5f9fd8'], ol: ['Mac and Linux', '#c9b6e8']}
// GOG's language filter slugs in English: GOG's own names use letters the site's font lacks
const LANGUAGES = {ar: 'Arabic', br: 'Brazilian Portuguese', cn: 'Chinese (simplified)', cz: 'Czech', da: 'Danish',
 de: 'German', en: 'English', es: 'Spanish', es_mx: 'Latin American Spanish', fi: 'Finnish', fr: 'French', gk: 'Greek',
 hu: 'Hungarian', hr: 'Croatian', id: 'Indonesian', it: 'Italian', jp: 'Japanese', ko: 'Korean', nl: 'Dutch',
 no: 'Norwegian', pl: 'Polish', pt: 'Portuguese', ro: 'Romanian', ru: 'Russian', sv: 'Swedish', th: 'Thai', tr: 'Turkish',
 uk: 'Ukrainian', vi: 'Vietnamese', zh: 'Chinese (traditional)'}
const COUNTRIES = {US: 'United States', GB: 'United Kingdom', DE: 'Germany', AT: 'Austria', FR: 'France', PL: 'Poland',
 UA: 'Ukraine', TR: 'Turkey', RU: 'Russia', BY: 'Belarus', CN: 'China', JP: 'Japan', KR: 'South Korea', IN: 'India',
 ID: 'Indonesia', AU: 'Australia', BR: 'Brazil', AR: 'Argentina', MX: 'Mexico', CA: 'Canada', ZA: 'South Africa', SA: 'Saudi Arabia'}
const SUSPENDED = ['RU', 'BY']
const BANDS = ['Free', 'Under $5', '$5–9.99', '$10–14.99', '$15–19.99', '$20–29.99', '$30–39.99', '$40–49.99', '$50–59.99', '$60–69.99', '$70+']
const BAND_TICKS = ['Free', '<$5', '$5', '$10', '$15', '$20', '$30', '$40', '$50', '$60', '$70+']

// GOG as a business: CD Projekt's GOG segment ("Global digital distribution of games" until 2015), PLN millions.
// Revenue and operating profit 2011-2024 checked on 23 Dec 2026 against CD Projekt's key financial data FY2024
// (kfd2024.xlsx: the segment table of each year's sheet; 2016 from the 2017 sheet's comparative column).
// 2025 and the 2024 restated revenue (183.4) checked against CD Projekt's FY2025 consolidated statements, note 6
// (discontinued operations: revenue 189,129k, operating profit 8,154k; 2024 183,395k and 78k).
// Every link below was opened on 23 Dec 2026 and each figure found in it.
const CDP = {
 kfd: 'https://www.cdprojekt.com/en/investors/financial-summary-report/',
 fy2024: 'https://www.cdprojekt.com/en/investors/regulatory-announcements/consolidated-annual-report-for-fy-2024/',
 fy2025: 'https://www.cdprojekt.com/en/investors/regulatory-announcements/consolidated-annual-report-for-fy-2025/',
 sale: 'https://cdprojekt.com/en/media/news/cd-projekt-co-founder-michal-kicinski-acquires-gog-from-cd-projekt/'}
// GOG's own "facts and numbers" posts: 2020 (infographic) and 2022 (infographic images 2, 3 and 8)
const GOG_FACTS = {y2020: 'https://www.gog.com/news/check_these_facts_and_numbers_about_gog',
 y2022: 'https://www.gog.com/news/gog_2023_update_2_facts_and_numbers_of_2022_copy3'}
const BUSINESS = {
 years: [[2011, 27.9, 5.1], [2012, 46.4, 9.6], [2013, 63.8, 11.4], [2014, 73.6, 9.3], [2015, 115.8, 13.4], [2016, 133.5, 6.4],
  [2017, 169.6, 18.4], [2018, 144.3, -1.1], [2019, 162.3, 3.6], [2020, 343.7, 26.2], [2021, 200.0, -30.6], [2022, 188.6, 8.2],
  [2023, 235.0, 11.6], [2024, 199.3, 0.08]],
 last: [2025, 189.1, 8.2], restated: 183.4,
 // Each line: text and ['label', 'href'] sources
 lines: [
  // CD Projekt's press release of 29 Dec 2025 ("CD PROJEKT co-founder Michał Kiciński acquires GOG"); FY2025
  // statements, note 6: shares acquired 31 Dec 2025, price PLN 90,695,440
  ['Sold by CD Projekt to its co-founder Michał Kiciński for PLN 90.7M on 31 Dec 2025. ', ['CD Projekt', CDP.sale], ' ', ['FY2025 report', CDP.fy2025]],
  // Customers 2024: management board report 2024. Regions: GOG's 2020 infographic (Europe 49, North America 34,
  // Asia 6) and its 2022 one (53, 37, 4)
  ['Customers in 2024: United States 32%, Germany 13%, Poland 9%, United Kingdom 7%. ', ['FY2024 report', CDP.fy2024],
   ' Sales by region: Europe 49%, North America 34%, Asia 6% (2020); 53%, 37% and 4% (2022). ', ['GOG, 2020', GOG_FACTS.y2020], ' ', ['GOG, 2022', GOG_FACTS.y2022]],
  // 2.7% (2024) and 2.2% (2023): management board report 2024 ("coefficient of product returns"). 1.8% "unit refund
  // rate" (2022) and 1.39% "refund rate in units", measured since February 2020: GOG's infographics
  ['Refund rate 2.7% (2024) and 2.2% (2023). ', ['FY2024 report', CDP.fy2024], ' By units: 1.8% (2022) and 1.39% (Feb–Dec 2020). ', ['GOG, 2020', GOG_FACTS.y2020], ' ', ['GOG, 2022', GOG_FACTS.y2022]],
  // Management board report 2024: "As of the publication date of this report ... over 10 thousand products from more
  // than 1 500 partners"
  ['Over 10,000 products from more than 1,500 partners (2024 annual report, early 2025). ', ['FY2024 report', CDP.fy2024]],
  // Management board report 2024: "sales on the territory of Russia and Belarus were suspended in March 2022"
  ['Sales in Russia and Belarus suspended since March 2022. ', ['FY2024 report', CDP.fy2024]]]}
// Sourced notes shown beside computed figures (each checked on 23 Dec 2026 against the page it links)
const NOTES = {
 // Digital Citizen, 16 Aug 2026: "now lists 1,140 games with at least one issue. The database, updated on August 11,
 // 2026, records 1,531 individual problems"; its table: soundtracks 439, updates 308, builds 278
 digitalCitizen: ['On 11 Aug 2026 the list itself held 1,140 games and 1,531 issues (soundtracks 439, updates 308, builds 278…), as ',
  ['Digital Citizen', 'https://www.digitalcitizen.life/gog-catalog-shows-1140-games-with-missing-updates-dlc-languages-and-other-differences/'], ' reported.'],
 // 4,700+ "products available on GOG.COM" (2020 infographic); 7.7K+ "games, DLCs and extras available ... end of
 // year" (2022 infographic); "over 10 thousand products" (management board report 2024)
 gogCounts: ['GOG’s own rounded counts: 4,700+ products (2020, ', ['GOG', GOG_FACTS.y2020], '), 7,700+ including DLC and extras (end of 2022, ',
  ['GOG', GOG_FACTS.y2022], '), over 10,000 products (2024 annual report, ', ['CD Projekt', CDP.fy2024], ').'],
 // GamingOnLinux, 14 Aug 2017: "GOG now has about 719 games that support Linux". GOG forum, post of 16 Mar 2023:
 // "there are 1279 Linux titles and 1539 Mac titles on GOG ... a total of 5124 games"
 linuxCounts: ['Others counted about 719 Linux games (Aug 2017, ', ['GamingOnLinux', 'https://www.gamingonlinux.com/2017/08/steam-now-has-over-3500-games-for-linux-with-gog-having-over-700/'],
  ') and 1,279 of 5,124 (Mar 2023, ', ['GOG forum', 'https://www.gog.com/forum/general/some_statistics_on_linux_and_mac_on_gog'], '); methods differ.']}

// ---- DOM helpers
function el(tag, text, cls) {
 const node = document.createElement(tag)
 if (text != null) node.textContent = text
 if (cls) node.className = cls
 return node
}
function svg(tag, attrs = {}) {
 const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
 for (const k in attrs) node.setAttribute(k, attrs[k])
 return node
}
function external(href, text, cls) {
 const a = el('a', text, cls)
 a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'
 return a
}
const strong = text => el('strong', text)
// Fills a node with text and nodes: say(p, strong('2014'), ' · 186 games')
function say(node, ...parts) { node.replaceChildren(...parts.filter(x => x != null && x !== false)); return node }
// A sentence with ['label', 'href'] pairs as outside links
const linked = parts => parts.map(x => Array.isArray(x) ? external(x[1], x[0] + ' ↗') : x)
class Missing extends Error {}
const need = x => { if (x == null || (Array.isArray(x) && !x.length)) throw new Missing(); return x }

// ---- The page's state in its address: the hash says where, the query says what (defaults are left out)
const params = new URLSearchParams(location.search)
function remember(key, value, fallback) {
 const url = new URL(location.href)
 if (value === fallback || value == null) url.searchParams.delete(key); else url.searchParams.set(key, value)
 history.replaceState(null, '', url)
}

// ---- Panels: heading (and switch), readout line, figure, its table (built on demand), note
const panels = []
let tables = false
function panel(id, title, {note, price} = {}) {
 const box = document.getElementById(id); box.replaceChildren()
 const head = el('div', null, 'panelHead'), h = el('h3', title)
 h.id = id + '-title'
 if (price) h.append(' ', el('small', price))
 head.append(h)
 const out = el('p', null, 'readout'), fig = el('div', null, 'figure'), tab = el('div', null, 'asTable'), foot = el('div', null, 'notes')
 if (box.tagName === 'FIGURE') { const cap = el('figcaption'); cap.append(head); box.append(cap) } else box.append(head)
 box.setAttribute('aria-labelledby', h.id)
 box.append(out, fig, tab, foot)
 if (note) foot.append(el('p', note, 'note'))
 const p = {id, box, head, out, fig, tab, foot, table: null}
 panels.push(p)
 return p
}
const addNote = (p, ...parts) => { const q = el('p', null, 'note'); say(q, ...parts); p.foot.append(q); return q }
// A switch in a panel's heading; `key` keeps the choice in the address. draw(k) fills p.fig and sets p.table.
function choice(p, options, key, draw) {
 const group = el('div', null, 'viewSwitch'), first = Object.keys(options)[0]
 const want = params.get(key), start = want != null && Object.hasOwn(options, want) ? want : first
 group.setAttribute('role', 'group'); group.setAttribute('aria-label', p.box.querySelector('h3').textContent + ': show')
 for (const [k, label] of Object.entries(options)) {
  const btn = el('button', label); btn.type = 'button'; btn.dataset.k = k; btn.setAttribute('aria-pressed', k === start)
  group.append(btn)
 }
 const show = k => { p.fig.replaceChildren(); p.tab.replaceChildren(); p.table = null; draw(k); p.box.classList.toggle('hasTable', !!p.table); if (tables) buildTable(p) }
 group.addEventListener('click', e => {
  const btn = e.target.closest('button'); if (!btn) return
  for (const x of group.children) x.setAttribute('aria-pressed', x === btn)
  remember(key, btn.dataset.k, first); show(btn.dataset.k)
 })
 p.head.append(group)
 show(start)
}
// A table: head is a list of column names, rows lists of cells (numbers are formatted, null is a dash)
const isText = v => typeof v === 'string' && /[a-z]{3}/i.test(v) && !/^[\d.]+ (years?|months?)$/.test(v) && !/^under \d+%$/.test(v)
function tableEl(label, head, rows) {
 const wrap = el('div', null, 'tableScroll'), t = el('table', null, 'mini'), tr = el('tr'), body = el('tbody'), thead = el('thead')
 wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', label)
 // A column of text is left-aligned, its heading as well
 const textCol = head.map((_, i) => i > 0 && rows.some(r => isText(r[i])))
 head.forEach((h, i) => { const th = el('th', h, textCol[i] ? 'txt' : null); th.scope = 'col'; tr.append(th) })
 for (const r of rows) {
  const row = el('tr')
  r.forEach((v, i) => {
   const c = el(i ? 'td' : 'th', typeof v === 'number' ? n(v) : v ?? '—')
   if (!i) c.scope = 'row'
   else if (textCol[i]) c.className = 'txt'
   row.append(c)
  })
  body.append(row)
 }
 thead.append(tr); t.append(thead, body); wrap.append(t)
 return wrap
}
function buildTable(p) {
 if (!p.table || p.tab.childElementCount) return
 const title = p.box.querySelector('h3').textContent
 for (const t of p.table()) {
  if (t.caption) p.tab.append(el('p', t.caption, 'tableCaption'))
  p.tab.append(tableEl(t.label || title + ', as a table', t.head, t.rows))
 }
}
function setView(view) {
 tables = view === 'tables'
 document.body.classList.toggle('tables', tables)
 for (const b of $('#view').children) b.setAttribute('aria-pressed', b.dataset.view === view)
 if (tables) panels.forEach(p => { p.box.classList.toggle('hasTable', !!p.table); buildTable(p) })
 remember('view', view, 'charts')
}
// A chart is one picture to assistive technology; its table carries the figures
function picture(node, summary) { node.setAttribute('role', 'img'); node.setAttribute('aria-label', summary); return node }
function legend(parts) {
 const ul = el('ul', null, 'legend')
 for (const x of parts) {
  const li = el('li', x.name); li.style.setProperty('--c', x.color)
  if (x.hatch) li.className = 'hatch'
  if (x.line) li.className = 'line'
  ul.append(li)
 }
 return ul
}
// Labels under a chart: [[index, text, minor]] (minor ones are hidden on phones)
function ticks(count, marks) {
 const box = el('div', null, 'ticks'); box.setAttribute('aria-hidden', 'true')
 for (const [i, t, minor] of marks) {
  const s = el('span', t, minor ? 'minor' : null)
  s.style.setProperty('--x', (i + .5) / count * 100 + '%')
  if (i === 0) s.classList.add('first'); if (i === count - 1) s.classList.add('last')
  box.append(s)
 }
 return box
}
// Every `step`th year, every other one of those minor (hidden on phones); the last one always, without crowding
function yearTicks(labels, step = 2) {
 const last = labels.length - 1
 return labels.map((t, i) => [i, i === last && SO_FAR ? t + ' so far' : t, i !== last && (i % (step * 2) !== 0 || last - i < step * 2)])
  .filter(([i]) => i === last || (i % step === 0 && last - i >= step + (SO_FAR ? 1 : 0)))
}
// The pointer (or a finger) over a chart: a rule at the nearest column and its figures in the readout. A tap or a
// click keeps a column; the mouse leaving goes back to it, or to `rest` (a column index, or a function).
function hover(chart, count, show, rest) {
 const rule = el('i', null, 'rule'); rule.hidden = true; chart.append(rule)
 let kept = -1
 const at = i => { rule.hidden = false; rule.style.setProperty('--x', (i + .5) / count * 100 + '%'); show(i) }
 const idle = () => { if (kept >= 0) at(kept); else if (typeof rest === 'number') at(rest); else { rule.hidden = true; show(-1); rest() } }
 const pick = e => { const r = chart.getBoundingClientRect(); return Math.max(0, Math.min(count - 1, Math.floor((e.clientX - r.left) / r.width * count))) }
 chart.addEventListener('pointermove', e => at(pick(e)))
 chart.addEventListener('pointerdown', e => { const i = pick(e); kept = kept === i && e.pointerType === 'mouse' ? -1 : i; at(i) })
 chart.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') idle() })
 idle()
}

// Columns: numbers, or arrays for stacked columns (parts name and colour them; whole makes each column 100%).
// soFar hatches the last column. o.say(i) is column i's readout; o.rest what the readout shows at rest.
function columns(p, values, o) {
 const total = v => Array.isArray(v) ? sum(v) : (v || 0)
 const max = o.whole ? 1 : o.max || Math.max(1e-9, ...values.map(total))
 const chart = picture(el('div', null, 'chart'), o.summary), cols = el('div', null, 'cols')
 values.forEach((v, i) => {
  const col = el('i'), t = total(v)
  col.style.setProperty('--h', (o.whole ? (t ? 100 : 0) : 100 * t / max) + '%')
  if (o.color) col.style.setProperty('--c', o.color)
  if (o.soFar && i === values.length - 1) col.classList.add('soFar')
  if (Array.isArray(v)) {
   col.classList.add('stacked')
   v.forEach((x, k) => {
    if (!x) return
    const seg = el('b'); seg.style.setProperty('--h', 100 * x / t + '%'); seg.style.setProperty('--c', o.parts[k].color)
    if (o.parts[k].hatch) seg.className = 'hatch'
    col.append(seg)
   })
  }
  cols.append(col)
 })
 chart.append(cols)
 chart.append(el('span', o.whole ? '100%' : (o.fmt || n)(max), 'yMax'))
 p.fig.append(chart, ticks(values.length, o.ticks || values.map((_, i) => [i, o.labels[i], i % 2 === 1])))
 if (o.parts) p.fig.append(legend(o.parts))
 hover(chart, values.length, i => {
  for (const c of cols.children) c.classList.remove('on')
  if (i >= 0) { cols.children[i].classList.add('on'); say(p.out, strong(o.labels[i]), ' · ', ...[].concat(o.say(i))) }
 }, o.rest ?? (() => say(p.out, o.idle || '')))
}
// Lines on one scale (0 to max), each series named at its end; with soFar the last step is dashed
function lines(p, series, o) {
 const count = o.labels.length, max = o.max || 100, chart = picture(el('div', null, 'chart withEnds'), o.summary)
 const s = svg('svg', {viewBox: `0 0 ${count} ${max}`, preserveAspectRatio: 'none', 'aria-hidden': 'true'})
 const ends = []
 for (const x of series) {
  const pts = x.values.map((v, i) => v == null ? null : [i + .5, max - v])
  const cut = o.soFar ? count - 1 : count
  const path = pts.slice(0, cut).reduce((d, q, i) => q ? d + (d && pts[i - 1] ? 'L' : 'M') + q.join(' ') : d, '')
  s.append(svg('path', {d: path, stroke: x.color}))
  if (o.soFar && pts[count - 1] && pts[count - 2]) s.append(svg('path', {d: 'M' + pts[count - 2].join(' ') + 'L' + pts[count - 1].join(' '), stroke: x.color, class: 'dash'}))
  const last = x.values.findLastIndex(v => v != null)
  ends.push({name: x.name, color: x.color, y: 100 * (1 - x.values[last] / max)})
 }
 // One line needs no name at its end: the panel's title or switch gives it
 if (series.length < 2) { ends.length = 0; chart.classList.remove('withEnds') }
 // End labels at least 12% apart, so two close lines keep readable names
 ends.sort((a, b) => a.y - b.y)
 for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13
 for (const e of ends) { const t = el('span', e.name, 'end'); t.style.setProperty('--y', Math.min(104, e.y) + '%'); t.style.color = e.color; chart.append(t) }
 chart.prepend(s)
 chart.append(el('span', n(max) + (o.unit ?? '%'), 'yMax'))
 p.fig.append(chart, ticks(count, o.ticks || yearTicks(o.labels)))
 hover(chart, count, i => { if (i >= 0) say(p.out, strong(o.labels[i]), ' · ', ...[].concat(o.say(i))) }, o.rest)
}
// Ranked bars: [label, value, title?, shown?] rows, bars as a share of the largest (or of `of`)
function hbars(list, {fmt = n, of, color, cls} = {}) {
 const ul = el('ul', null, 'hbars' + (cls ? ' ' + cls : '')), max = of || Math.max(1e-9, ...list.map(r => r[1]))
 if (color) ul.style.setProperty('--c', color)
 for (const [label, value, title, shown] of list) {
  const li = el('li'), bar = el('i')
  bar.style.setProperty('--p', Math.max(0, 100 * value / max) + '%')
  if (title) li.title = title
  li.append(el('span', label), bar, el('small', shown ?? fmt(value))); ul.append(li)
 }
 return ul
}
// Dots on a 0..max scale, for medians where the gaps matter more than the length
function dots(list, max, fmt) {
 const ul = hbars(list, {fmt, of: max, cls: 'dots'})
 return ul
}
// Bars to the left or right of a centre value (gaps to the US, price ratios around 1)
function diverge(list, {centre = 0, span, fmt}) {
 const ul = el('ul', null, 'hbars diverge'), m = span || Math.max(1e-9, ...list.map(r => Math.abs(r[1] - centre)))
 for (const [label, value, title, cls] of list) {
  const li = el('li'), track = el('i'), bar = el('b'), d = (value - centre) / m * 50
  bar.style.left = (d < 0 ? 50 + d : 50) + '%'; bar.style.width = Math.max(.6, Math.abs(d)) + '%'
  if (cls) li.className = cls
  if (title) li.title = title
  track.append(bar); li.append(el('span', label), track, el('small', fmt(value))); ul.append(li)
 }
 return ul
}
// One bar of parts, the legend carrying names, counts and shares
function stack(parts, label) {
 const whole = sum(parts.map(x => x.value)), box = el('div', null, 'stackBox'), bar = el('div', null, 'stack'), ul = el('ul', null, 'legend')
 picture(bar, label + ': ' + parts.map(x => `${x.name} ${n(x.value)}`).join(', '))
 for (const x of parts) {
  const seg = el('i'); seg.style.setProperty('--p', 100 * x.value / whole + '%'); seg.style.setProperty('--c', x.color); seg.title = `${x.name}: ${n(x.value)}`
  bar.append(seg)
  const li = el('li', `${x.name} ${n(x.value)}`); li.style.setProperty('--c', x.color); ul.append(li)
 }
 box.append(bar, ul)
 return box
}
// Game cards, the compact ones from Search
function cards(list) {
 const ul = el('ul', null, 'searchResults')
 for (const g of list) {
  const li = el('li'), a = external(/^https?:/.test(g.u) ? g.u : GAME + g.u, null, 'result')
  const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.onerror = () => img.style.visibility = 'hidden'
  if (g.c) img.src = (/^https?:/.test(g.c) ? g.c : CDN + g.c).replace(/\.(jpg|png)$/, '_196.jpg')
  const text = el('span', null, 'resultText')
  text.append(el('strong', g.t + ' ↗'), el('span', [g.y, g.r != null ? g.r.toFixed(1) + ' of 5' : '', g.n ? n(g.n) + ' rating' + (g.n === 1 ? '' : 's') : ''].filter(Boolean).join(' · '), 'meta'))
  if (g.x) text.append(el('span', g.x, 'meta extra'))
  if (g.i?.length) { const f = el('span', null, 'flag'); f.append(el('small', 'Players’ list', 'badge warn'), ' ' + g.i.join(', ')); text.append(f) }
  a.title = g.t + (g.i?.length ? '\nOn the players’ list: ' + g.i.join(', ') : '') + '\nOpen on GOG'
  a.append(img, text); li.append(a); ul.append(li)
 }
 if (list.length <= 3) return ul
 // A list starts with one row: five cards on wide screens, three on phones ('fits' when five is all there is)
 const box = el('div', null, 'cardList' + (list.length <= 5 ? ' fits' : '')), more = el('button', `Show all ${list.length}`, 'ghostButton showAll')
 more.type = 'button'; more.addEventListener('click', () => { box.classList.add('all'); more.remove() })
 box.append(ul, more)
 return box
}
// Small columns for a tile, the last one hatched when the year isn't over
function spark(values, soFar) {
 const box = el('span', null, 'spark'), max = Math.max(1, ...values)
 box.setAttribute('aria-hidden', 'true')
 values.forEach((v, i) => { const c = el('i'); c.style.setProperty('--h', 100 * v / max + '%'); if (soFar && i === values.length - 1) c.className = 'soFar'; box.append(c) })
 return box
}

// ---- Companies: names grouped as the server groups them (store.company), for display names of years.topPub
const SUFFIX = new Set(('inc ltd llc gmbh co corp corporation limited sa s a srl ab oy bv b v pty kk sp z o r l as ag plc lp ' +
 'entertainment interactive games studios studio software productions publishing digital the').split(' '))
function company(name) {
 const words = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
 const kept = words.filter(w => !SUFFIX.has(w))
 return (kept.length ? kept : words).join(' ')
}

// ---- The figures
let D, Y, CUR, LAST_FULL, SO_FAR, LABELS
const yl = i => LABELS[i] + (SO_FAR && i === CUR ? ' so far' : '')
const xs = () => D.extras || {}
const hasPlayers = () => !!(D.players?.count && D.issues?.games)
let pubNames = {}

function overview() {
 const t = D.totals, p = D.prices, c = D.companies
 const tiles = [
  [n(t.games), 'games', `+${n(t.packs)} packs · ${n(t.earlyAccess)} in early access`],
  [n(t.added365), 'added in the last 365 days', `${n(Y.ytd[CUR])} this year so far; ${n(Y.ytd[CUR - 1])} by this date in ${LABELS[CUR - 1]}`, spark(Y.added, SO_FAR)],
  [n(c.dev.n), 'developers', `${n(c.pub.n)} publishers`],
  [t.rating.toFixed(2), 'average rating, of 5', `${big(t.reviews)} ratings`],
  [pct(t.linux, t.games), 'run on Linux', `${pct(t.mac, t.games)} on Mac`],
  [pct(p.onSale, p.paid), 'of paid games on sale today', `median ${p.discountMedian}% off · US$, ${day(D.asOf)}`],
  [n(t.onlyOnGog), 'tagged Only On GOG', `${n(t.goodOld)} tagged Good Old Game`],
  hasPlayers() ? [pct(D.issues.games, t.games), 'on the players’ list', `${n(D.issues.games)} games`] : null]
 $('#overview').replaceChildren(...tiles.filter(Boolean).map(([value, label, more, extra]) => {
  const div = el('div'); div.append(strong(value), el('span', label))
  if (more) div.append(el('small', more))
  if (extra) div.append(extra)
  return div
 }))
}

function growth() {
 const A = Y.added, last = A.length - 1, LF = LAST_FULL
 // Takeaway: the last full year against earlier full years; the current year only against the same date last year
 let j = LF - 1; while (j >= 0 && A[j] > A[LF]) j--
 let k = LF - 1; while (k >= 0 && A[k] < A[LF]) k--
 const first = j >= 0 && LF - j >= 3 ? `${LABELS[LF]} was GOG’s slowest full year since ${LABELS[j]} (${n(A[LF])} games)`
  : k < 0 ? `${LABELS[LF]} was GOG’s busiest year yet (${n(A[LF])} games)`
  : LF - k >= 3 ? `${LABELS[LF]} was GOG’s busiest full year since ${LABELS[k]} (${n(A[LF])} games)` : `GOG added ${n(A[LF])} games in ${LABELS[LF]}`
 takeaway('growth', first + (SO_FAR ? `; ${LABELS[CUR]} has ${n(Y.ytd[CUR])} so far, against ${n(Y.ytd[LF])} by this date last year.` : '.'))

 const p = panel('added', 'Games added each year', {note: `Games still on GOG, by the year they arrived. ${n(D.totals.undated)} games without any date are left out. The first dated games (an Interplay batch on 14 July 2008) predate GOG’s public beta.`})
 const pub = i => Y.topPub?.[i] ? `${pubName(Y.topPub[i][0])} (${n(Y.topPub[i][1])})` : null
 const options = {year: 'Each year', total: 'Catalog size'}
 if (Y.packs) options.packs = 'Packs'
 choice(p, options, 'added', k => {
  const run = A.map((_, i) => sum(A.slice(0, i + 1)))
  if (k === 'year') columns(p, A, {labels: LABELS, soFar: SO_FAR, rest: LF, ticks: yearTicks(LABELS), summary: `Games added per year, ${LABELS[0]} to ${LABELS[last]}: ${n(A[LF])} in ${LABELS[LF]}`,
   say: i => [`${nGames(A[i])} added${SO_FAR && i === CUR ? ' so far' : ''}`, Y.best?.[i] ? ` · biggest arrival: ${Y.best[i]}` : '', pub(i) ? ` · top publisher: ${pub(i)}` : '']})
  else if (k === 'total') columns(p, run, {labels: LABELS, soFar: SO_FAR, rest: last, ticks: yearTicks(LABELS), summary: `Games on GOG today by the year they arrived, adding up to ${n(run[last])}`,
   say: i => `${n(run[i])} of today’s games had arrived by ${SO_FAR && i === CUR ? day(D.asOf) : 'the end of ' + LABELS[i]}`})
  else columns(p, Y.packs, {labels: LABELS, soFar: SO_FAR, rest: LF, ticks: yearTicks(LABELS), color: C.windows, summary: `Packs added per year, ${n(Y.packs[LF])} in ${LABELS[LF]}`,
   say: i => `${n(Y.packs[i])} pack${Y.packs[i] === 1 ? '' : 's'} added (bundles, season passes and editions sold apart)`})
  p.table = () => [{head: ['Year', 'Games', 'Packs', 'Catalog size', 'Most-rated arrival', 'Top publisher', 'Median ratings per game (ratings, not sales)', 'Median full price', 'Self-published'],
   rows: LABELS.map((l, i) => [yl(i), A[i], Y.packs?.[i], run[i], Y.best?.[i] || null, pub(i), Y.reviewsMedian?.[i] != null ? n(Math.round(Y.reviewsMedian[i])) : null,
    Y.priceMedian?.[i] != null ? usd(Y.priceMedian[i]) : null, Y.self ? pct(Y.self[i], A[i]) : null])}]
 })
 if (xs().dlc) addNote(p, ...linked(NOTES.gogCounts), ` Today: ${n(D.totals.products + xs().dlc)} games, packs and DLC (${n(D.totals.products)} + ${n(xs().dlc)}).`)

 // The last 25 months
 const m = panel('monthly', 'The last 25 months', {note: null})
 const M = need(D.months), ml = M.map(([k]) => `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`)
 columns(m, M.map(x => x[1]), {labels: ml, soFar: true, rest: M.length - 2, summary: `Games added per month, last 25 months: ${n(M[M.length - 2][1])} in ${ml[M.length - 2]}`,
  ticks: M.map(([k], i) => [i, (k.slice(5) === '01' || (i === 0 && +k.slice(5) < 11) ? k.slice(0, 4) : '') + (i === M.length - 1 ? ' so far' : ''), false])
   .filter(([i, t]) => t && (i === M.length - 1 || i < M.length - 4)).map(x => [x[0], x[1].trim(), false]),
  say: i => `${nGames(M[i][1])} added${i === M.length - 1 ? ' so far' : ''}`})
 m.table = () => [{head: ['Month', 'Games added'], rows: M.map(([k, v], i) => [ml[i] + (i === M.length - 1 ? ' so far' : ''), v])}]
 if (D.weekday?.length === 7) {
  const w = D.weekday, top = w.indexOf(Math.max(...w))
  addNote(m, `Day of the week games arrive on GOG: ${WEEKDAYS[top]} most (${n(w[top])}); ${n(w[5] + w[6])} on weekends.`)
 }

 // New on GOG
 const t = D.totals, L = D.lists, q = panel('new', 'New on GOG')
 const eaFrom = Math.max(0, CUR - 10)
 choice(q, {latest: 'Latest', reviewed: 'Most rated, 12 months', rated: 'Top rated, 12 months', soon: 'Coming soon', ea: 'Early access'}, 'new', k => {
  const list = {latest: L.newest, reviewed: L.recentReviewed, rated: L.recentRated, soon: L.comingSoon, ea: L.earlyAccess}[k]
  say(q.out, {
   latest: `${nGames(t.added7)} added in the last 7 days, ${n(t.added30)} in the last 30.`,
   reviewed: 'Games that arrived in the last 12 months, by number of ratings.',
   rated: 'Games that arrived in the last 12 months, with 50 or more ratings, by rating.',
   soon: `${n(t.comingSoon)} products coming soon, ${n(t.comingSoonDated)} with a date. The next ones:`,
   ea: `${n(t.earlyAccess)} games in early access; the median one has been there ${n(t.eaMedianDays)} days; arrivals in early access ${n(Y.ea[eaFrom])} (${LABELS[eaFrom]}) → ${n(Y.ea[CUR])} (${yl(CUR)}). The longest-running:`}[k])
  q.fig.append(cards(list || []))
 })
 addNote(q, 'Games whose arrival date is estimated from GOG’s product ids are left out of these lists.')
}

function old() {
 const W = need(Y.wait), WM = Y.waitMedian
 // Full years only: the run of years up to the last full one whose median wait is under half a year
 const under = i => WM[i] != null && WM[i] < HALF_YEAR
 let s = LAST_FULL; if (under(s)) while (s > 0 && under(s - 1)) s--
 takeaway('old', `In ${LABELS[0]} the median game was ${Math.round(WM[0] / 365.25)} years old when it reached GOG; ` +
  (under(LAST_FULL) && s < LAST_FULL ? `since ${LABELS[s]} the median wait is under half a year.` : `in ${LABELS[LAST_FULL]} it was ${wait(WM[LAST_FULL])}.`))
 const names = ['Before release', 'Day one (first week)', '8 days to 1 year', '1–5 years', '5–10 years', '10 or more years']
 const totals = names.map((_, k) => sum(W.map(w => w[k])))
 const parts = names.map((name, k) => ({name: `${name} ${n(totals[k])}`, color: k ? C.ramp[k - 1] : C.gog, hatch: !k}))
 const p = panel('ages', 'How old games were when they reached GOG', {note: `Games added each year, by their age on arrival. ${n(D.totals.noRelease)} games without a full release date are left out; old games’ release dates are often only a year, so ages are in years.`})
 columns(p, W, {labels: LABELS, whole: true, parts, soFar: SO_FAR, rest: LAST_FULL, ticks: yearTicks(LABELS), summary: `Age of games on arrival, by year added; median wait ${wait(WM[0])} in ${LABELS[0]}, ${wait(WM[LAST_FULL])} in ${LABELS[LAST_FULL]}`,
  say: i => { const w = W[i], all = sum(w); return [`${nGames(all)} · day one ${pct(w[1], all)} · 10+ years old ${n(w[5])} (${pct(w[5], all)}) · median wait ${wait(WM[i])}`] }})
 const waits = D.lists.waits || []
 if (waits.length >= 3) addNote(p, 'Longest waits: ', ...waits.slice(0, 3).flatMap((g, i) => [i ? ', ' : '', external(GAME + g.u, g.t + ' ↗'), ` (${g.x.replace(' after release', '')})`]), '.')
 p.table = () => [{head: ['Year added', ...names, 'Median wait'], rows: LABELS.map((l, i) => [yl(i), ...W[i], wait(WM[i])])},
  {label: 'Longest waits', head: ['Longest waits', 'Released', 'Reached GOG'], rows: waits.map(g => [g.t, g.y, g.x])}]

 // By original release year
 const R = need(D.released), rl = R.games.map((_, i) => i ? String(R.start + i) : `${R.start} or before`)
 const allGames = sum(R.games), allRev = sum(R.reviews), cut = 2008 - R.start
 const before = [sum(R.games.slice(0, cut)), sum(R.reviews.slice(0, cut))]
 let acc = 0, med = R.games.findIndex(v => (acc += v) >= allGames / 2)
 const q = panel('released', 'Games by original release year')
 const rest = () => say(q.out, `${pct(before[0], allGames, 1)} of games came out before 2008 (before GOG existed) but hold ${pct(before[1], allRev, 1)} of all ratings. Median release year ${R.start + med}.`)
 const rlast = rl.length - 1
 const rt = rl.map((t, i) => [i, i ? t : String(R.start), i !== rlast && ((R.start + i) % 10 !== 0 || rlast - i < 10)]).filter(([i]) => i === rlast || ((R.start + i) % 5 === 0 && rlast - i >= 3))
 choice(q, {games: 'Games', ratings: 'Share of ratings'}, 'rel', k => {
  if (k === 'games') columns(q, R.games, {labels: rl, ticks: rt, rest, summary: `Games by release year; median release year ${R.start + med}`,
   say: i => `${nGames(R.games[i])} · ${pct(R.reviews[i], allRev, 1)} of all ratings`})
  else columns(q, R.reviews.map(v => share(v, allRev)), {labels: rl, ticks: rt, rest, fmt: v => v.toFixed(1) + '%', summary: `Share of all ratings by release year; games from before 2008 hold ${pct(before[1], allRev, 1)}`,
   say: i => `${pct(R.reviews[i], allRev, 1)} of all ratings (${n(R.reviews[i])}) · ${nGames(R.games[i])}`})
  q.table = () => [{head: ['Released', 'Games', 'Ratings', 'Share of ratings'], rows: rl.map((l, i) => [l, R.games[i], R.reviews[i], pct(R.reviews[i], allRev, 1)])}]
 })

 // By decade: a table in both views
 const t = panel('decades', 'By decade of release', {note: 'Older games are survivors: the ones still sold are the ones people liked. Classics rarely got achievements. Shares are of the decade’s games; on sale, of its paid games.'})
 const head = ['Decade', 'Games', 'Ratings', 'Average of all ratings', 'Median full price', 'Linux', 'Mac', 'Achievements', 'Cloud saves', 'Controller', 'On sale today', 'Median discount']
 if (hasPlayers()) head.push('Players’ list')
 t.fig.append(tableEl('Games by decade of release', head, R.decades.map(([label, g, rev, avg, price, linux, flagged, mac, ach, cloud, pad, paid, onSale, off]) =>
  [label, g, big(rev), avg != null ? avg.toFixed(2) : null, usd(price), pct(linux, g), pct(mac, g), pct(ach, g), pct(cloud, g), pct(pad, g), pct(onSale, paid), off != null ? off + '%' : null,
   ...(hasPlayers() ? [pct(flagged, g)] : [])])))
}

function platforms() {
 const A = Y.added, lin = Y.linux.map((v, i) => A[i] ? share(v, A[i]) : null), mac = Y.mac.map((v, i) => A[i] ? share(v, A[i]) : null)
 let peak = -1; lin.forEach((v, i) => { if (A[i] >= 50 && (peak < 0 || v > lin[peak])) peak = i })
 // The current year only once it has enough arrivals to give a share (not in early January)
 const now = A[CUR] >= 30 ? CUR : LAST_FULL
 takeaway('platforms', `Linux came with ${Math.round(lin[peak])}% of ${LABELS[peak]}’s arrivals and ${Math.round(lin[now])}% of ${LABELS[now]}’s${SO_FAR && now === CUR ? ' so far' : ''}.`)
 const t = D.totals, p = panel('linux-mac', 'Linux and Mac')
 p.fig.append(stack(D.os.map(([k, v]) => ({name: (SYSTEMS[k] || [k === '-' ? 'No system listed' : k])[0], color: (SYSTEMS[k] || [0, '#5a4a75'])[1], value: v})), 'Games by system'))
 const sub = el('p', 'Games added each year that have a Linux or Mac build today', 'figLabel'); p.fig.append(sub)
 const max = Math.min(100, Math.ceil(Math.max(...lin, ...mac) / 10) * 10)
 lines(p, [{name: 'Mac', color: C.mac, values: mac}, {name: 'Linux', color: C.linux, values: lin}], {labels: LABELS, max, soFar: SO_FAR, rest: LAST_FULL,
  summary: `Share of each year’s arrivals with a Linux build today: ${Math.round(lin[peak])}% in ${LABELS[peak]}, ${Math.round(lin[CUR])}% in ${LABELS[CUR]}`,
  say: i => `${Math.round(lin[i])}% of ${nGames(A[i])} added ${SO_FAR && i === CUR ? 'so far' : 'that year'} have a Linux build today, ${Math.round(mac[i])}% a Mac build`})
 p.table = () => [{head: ['System', 'Games'], label: 'Games by system', rows: D.os.map(([k, v]) => [(SYSTEMS[k] || [k])[0], v])},
  {head: ['Year added', 'Games', 'Linux today', 'Mac today'], rows: LABELS.map((l, i) => [yl(i), A[i], `${Y.linux[i]} · ${pct(Y.linux[i], A[i])}`, `${Y.mac[i]} · ${pct(Y.mac[i], A[i])}`])}]
 if (t.top100) addNote(p, `Linux: ${t.top100[0]} of the 100 most-rated games, ${n(t.top1000[0])} of the top 1,000 (${pct(t.top1000[0], 1000)}); whole catalog ${pct(t.linux, t.games)}. ` +
  `Mac: ${t.top100[1]} of the top 100, ${n(t.top1000[1])} of the top 1,000 (${pct(t.top1000[1], 1000)}); whole catalog ${pct(t.mac, t.games)}.`)
 if (hasPlayers() && D.issues.winOnlyMissingBuild) addNote(p, `${n(D.issues.winOnlyMissingBuild)} Windows-only games are on the players’ list for a missing Linux or Mac build.`)
 addNote(p, ...linked(NOTES.linuxCounts))

 const f = panel('features', 'Galaxy features', {note: 'Share of all games with each feature, as GOG lists it today.'})
 const F = need(D.features)
 f.fig.append(picture(hbars(F.map(([k, v]) => [FEATURES[k] || k, share(v, t.games), `${n(v)} games`]), {of: 100, fmt: v => v.toFixed(1) + '%'}), 'Galaxy features, share of games: ' + F.map(([k, v]) => `${FEATURES[k] || k} ${pct(v, t.games, 1)}`).join(', ')))
 say(f.out, `${n(t.games)} games.`)
 if (t.storeTags?.length) addNote(f, 'Store tags, may be incomplete: ' + t.storeTags.map(([k, v]) => `${k} ${n(v)}`).join(', ') + '.')
 f.table = () => [{head: ['Feature', 'Games', 'Share'], rows: F.map(([k, v]) => [FEATURES[k] || k, v, pct(v, t.games, 1)])}]

 const g = panel('features-by-year', 'Features by year added', {note: 'Games added each year that have the feature today: achievements are often added later.'})
 const K = {ach: ['Achievements', 'ach', 'achievements'], cloud: ['Cloud saves', 'cloud', 'cloud saves'], controller: ['Controller', 'pad', 'controller support'],
  multi: ['Multiplayer', 'multi', 'multiplayer (multiplayer, co-op or Galaxy multiplayer)']}
 choice(g, Object.fromEntries(Object.entries(K).map(([k, v]) => [k, v[0]])), 'feat', k => {
  const vals = Y[K[k][1]].map((v, i) => A[i] ? share(v, A[i]) : null)
  lines(g, [{name: K[k][0], color: C.gog, values: vals}], {labels: LABELS, max: Math.min(100, Math.ceil(Math.max(...vals) / 10) * 10), soFar: SO_FAR, rest: LAST_FULL,
   summary: `${K[k][0]}: ${Math.round(vals[0])}% of ${LABELS[0]}’s arrivals, ${Math.round(vals[CUR])}% of ${LABELS[CUR]}’s`,
   say: i => `${Math.round(vals[i])}% of ${nGames(A[i])} added ${SO_FAR && i === CUR ? 'so far' : 'that year'} have ${K[k][2]} today`})
  g.table = () => [{head: ['Year added', 'Games', 'Achievements', 'Cloud saves', 'Controller', 'Multiplayer'],
   rows: LABELS.map((l, i) => [yl(i), A[i], pct(Y.ach[i], A[i]), pct(Y.cloud[i], A[i]), pct(Y.pad[i], A[i]), pct(Y.multi[i], A[i])])}]
 })
}

function catalog() {
 const t = D.totals, dlc = xs().dlc
 // Makeup: products as GOG lists them, then how they become games
 const parts = [{name: 'Game products', value: t.gameProducts, color: C.gog}, {name: 'Packs', value: t.packs, color: C.windows}]
 if (dlc) parts.push({name: 'DLC', value: dlc, color: C.all})
 const box = $('#makeup'); box.replaceChildren(stack(parts, 'Products on GOG'))
 const listed = dlc ? `${n(t.gameProducts)} game products, ${n(t.packs)} packs and ${n(dlc)} DLC` : `${n(t.gameProducts)} game products and ${n(t.packs)} packs`
 const KINDS = {deluxe: 'a Deluxe edition', soundtrack: 'a soundtrack pack', supporter: 'a supporter pack'}
 const kinds = (t.packKinds || []).filter(([k, v]) => KINDS[k] && v).map(([k, v], i) => `${n(v)} ${i ? '' : 'games offer '}${KINDS[k]}`)
 box.append(el('p', `GOG lists ${listed}. We count ${n(t.games)} games: demos (${n(t.demos)}) and products not out yet (${n(t.comingSoon)}) are left out, and editions are folded together; ${n(t.editions)} games come in two or more editions or packs.` +
  (kinds.length ? ` ${kinds.join(', ')}.` : ''), 'note'))

 // Genres and tags
 const G = need(D.genres), p = panel('genres', 'Genres and tags')
 choice(p, {0: 'Genres', 1: 'Player tags'}, 'tags', k => {
  const tags = k === '1'
  const list = (tags ? D.tags : G).slice(0, 12)
  say(p.out, tags ? 'Tags added by players and the store; some, like Classic, were added later.' : 'GOG’s genres, up to three per game, counted in any position.')
  p.fig.append(picture(hbars(list.map(r => [r[0], r[1], r[2] != null ? `Average of all ratings ${r[2].toFixed(2)}` : null])), `Top 12 ${tags ? 'tags' : 'genres'}: ` + list.map(r => `${r[0]} ${n(r[1])}`).join(', ')))
  p.table = () => tags ? [{head: ['Tag', 'Games', 'Average of all ratings'], rows: D.tags.map(r => [r[0], r[1], r[2] != null ? r[2].toFixed(2) : null])}]
   : [{head: ['Genre', 'Games', 'Average of all ratings', 'Median full price', 'Linux', ...(hasPlayers() ? ['Players’ list'] : []), `Added since ${LABELS[CUR - 3]}`],
    rows: G.map(([name, g, avg, price, linux, flagged, recent]) => [name, g, avg != null ? avg.toFixed(2) : null, usd(price), pct(linux, g), ...(hasPlayers() ? [pct(flagged, g)] : []), pct(recent, g)])}]
 })
 addNote(p, 'Averages need 100 ratings.')

 // Rising and falling genres: share of arrivals in 2013–2016 against the last four years
 const GY = need(D.genreYears), e0 = 2013 - Y.start, e1 = 2016 - Y.start, l0 = CUR - 3
 const early = sum(Y.added.slice(e0, e1 + 1)), late = sum(Y.added.slice(l0, CUR + 1))
 const rows = Object.entries(GY).map(([name, v]) => [name, share(sum(v.slice(e0, e1 + 1)), early), share(sum(v.slice(l0, CUR + 1)), late)])
  .sort((a, b) => (b[2] - b[1]) - (a[2] - a[1]))
 const shown = rows.length > 10 ? [...rows.slice(0, 5), ...rows.slice(-5)] : rows
 const q = panel('genre-shift', 'Rising and falling genres', {note: 'Newer games fill GOG’s three genre slots with sub-genres, so theme genres such as Fantasy and Sci-fi partly fall because of how games are tagged.'})
 const P1 = `${LABELS[e0]}–${LABELS[e1]}`, P2 = `${LABELS[l0]}–${LABELS[CUR]}`
 say(q.out, `Share of arrivals with the genre: ${P1} (${n(early)} games) against ${P2} (${n(late)}${SO_FAR ? `; ${LABELS[CUR]} so far` : ''}).`)
 const top = Math.ceil(Math.max(...shown.flatMap(r => [r[1], r[2]])) / 10) * 10
 const ul = el('ul', null, 'dumbbell')
 for (const [name, a, b] of shown) {
  const li = el('li'), track = el('i'), lo = Math.min(a, b), hi = Math.max(a, b)
  const bar = el('b'); bar.style.left = 100 * lo / top + '%'; bar.style.width = 100 * (hi - lo) / top + '%'
  const d1 = el('u', null, 'then'), d2 = el('u', null, 'now'); d1.style.left = 100 * a / top + '%'; d2.style.left = 100 * b / top + '%'
  track.append(bar, d1, d2); li.append(el('span', name), track, el('small', `${Math.round(a)} → ${Math.round(b)}%`)); ul.append(li)
 }
 q.fig.append(picture(ul, `Genre shares, ${P1} against ${P2}: ` + shown.map(r => `${r[0]} ${Math.round(r[1])}% to ${Math.round(r[2])}%`).join(', ')))
 q.fig.append(legend([{name: P1, color: 'transparent', line: true}, {name: P2, color: C.gog}]))
 // The change from the shares as shown, so the three columns agree
 const r1 = v => Math.round(v * 10) / 10
 q.table = () => [{head: ['Genre', P1, P2, 'Change, points'], rows: rows.map(([g, a, b]) => { const d = r1(r1(b) - r1(a)); return [g, r1(a).toFixed(1) + '%', r1(b).toFixed(1) + '%', (d > 0 ? '+' : '') + d.toFixed(1)] })}]
 const up = rows[0], down = rows[rows.length - 1]
 takeaway('catalog', `${up[0]} went from ${Math.round(up[1])}% to ${Math.round(up[2])}% of arrivals between ${P1} and ${P2}; ${down[0]} fell from ${Math.round(down[1])}% to ${Math.round(down[2])}%.`)

 // Adult games by year added
 const A = Y.added, ad = Y.adult.map((v, i) => share(v, A[i]))
 const r = panel('adult', 'Adult games by year added')
 columns(r, ad, {labels: LABELS, soFar: SO_FAR, rest: LAST_FULL, ticks: yearTicks(LABELS), fmt: v => Math.round(v) + '%', max: Math.max(10, Math.ceil(Math.max(...ad) / 5) * 5),
  summary: `Share of adult games among each year’s arrivals: ${Math.round(ad[LAST_FULL])}% in ${LABELS[LAST_FULL]}`,
  say: i => `${pct(Y.adult[i], A[i])} of ${nGames(A[i])} added${SO_FAR && i === CUR ? ' so far' : ''} (${n(Y.adult[i])})`})
 r.table = () => [{head: ['Year added', 'Games', 'Adult', 'Share'], rows: LABELS.map((l, i) => [yl(i), A[i], Y.adult[i], pct(Y.adult[i], A[i])])}]
 const jump = ad.findIndex((v, i) => A[i] >= 50 && v >= 10)
 const pubs = (D.companies.publishers || []).filter(x => /kagura|shiravune/i.test(x[0])).sort((a, b) => b[1] - a[1])
 addNote(r, `GOG’s own 18+ rating or the NSFW tag: ${n(t.adult)} games (${pct(t.adult, t.games, 1)}).` +
  (jump > 0 ? ` At most ${Math.round(Math.max(...ad.slice(0, jump)))}% of each year’s arrivals through ${LABELS[jump - 1]}, then ${Math.round(ad[jump])}% in ${LABELS[jump]}.` : '') +
  (pubs.length ? ` Among GOG’s largest publishers: ${pubs.map(x => `${x[0]} (${n(x[1])})`).join(' and ')}.` : ''))
 const esrb = sum((t.esrb || []).map(x => x[1]))
 if (t.pegi?.length) addNote(r, `GOG shows a PEGI rating for ${n(sum(t.pegi.map(x => x[1])))} games (${pct(sum(t.pegi.map(x => x[1])), t.games)}): ` + t.pegi.map(([a, v]) => `PEGI ${a} ${n(v)}`).join(', ') +
  (esrb ? `; an ESRB rating for ${n(esrb)} (${pct(esrb, t.games)}).` : '.'))

 // Languages (an extra request; the panel hides without it)
 part('languages', () => languages(t))
}
function languages(t) {
 const langs = need(xs().languages)
 const s = panel('languages', 'Languages', {note: `GOG’s own catalog filter: games and packs counted as products (${n(t.products)}), editions not folded; audio and text are not told apart.`})
 const sorted = [...langs].sort((a, b) => b[1] - a[1])
 say(s.out, `${sorted.length} languages, by share of GOG’s games and packs.`)
 s.fig.append(picture(hbars(sorted.map(([k, v]) => [LANGUAGES[k] || k, share(v, t.products), `${n(v)} products`]), {of: 100, fmt: v => v < .5 ? 'under 1%' : Math.round(v) + '%', cls: 'cols3'}),
  'Languages by share of products: ' + sorted.slice(0, 10).map(([k, v]) => `${LANGUAGES[k] || k} ${pct(v, t.products)}`).join(', ')))
 s.table = () => [{head: ['Language', 'Products', 'Share'], rows: sorted.map(([k, v]) => [LANGUAGES[k] || k, v, share(v, t.products) < .5 ? 'under 1%' : pct(v, t.products)])}]
}

function ratings() {
 const t = D.totals, H = need(D.ratingHist), all = sum(H)
 takeaway('ratings', `The median game scores ${t.ratingMedian.toFixed(1)} of 5; the average of all ${big(t.reviews)} ratings is ${t.rating.toFixed(2)}, and the 10 most-rated games hold ${t.top10Share}% of them.`)
 const labels = ['Under 1.5', '1.5–1.9', '2.0–2.4', '2.5–2.9', '3.0–3.4', '3.5–3.9', '4.0–4.4', '4.5–5.0']
 const p = panel('rating-spread', 'Rating spread', {note: `Games with 10 or more ratings (${n(all)}), by their rating out of 5.`})
 columns(p, H, {labels, ticks: labels.map((l, i) => [i, l.replace('Under ', '<').replace(/–\d\.\d/, ''), false]),
  rest: () => say(p.out, `Median game ${t.ratingMedian.toFixed(1)}; average of all ratings ${t.rating.toFixed(2)}.`),
  summary: `Games by rating: ` + labels.map((l, i) => `${l} ${n(H[i])}`).join(', '), say: i => `${nGames(H[i])} (${pct(H[i], all)})`})
 p.table = () => [{head: ['Rating', 'Games', 'Share'], rows: labels.map((l, i) => [l, H[i], pct(H[i], all)])}]

 const B = need(D.reviewBuckets), bl = ['None shown', '5–9', '10–99', '100–999', '1,000 or more']
 const q = panel('rating-counts', 'How many ratings games have', {note: 'GOG shows no count under 5.'})
 say(q.out, `The 10 most-rated games hold ${t.top10Share}% of all ratings; the top 1% hold ${t.top1Share}%.` + (t.reviewsMedian != null ? ` The median game has ${n(t.reviewsMedian)} rating${t.reviewsMedian === 1 ? '' : 's'}.` : ''))
 q.fig.append(picture(hbars(B.map((v, i) => [bl[i], v])), 'Games by number of ratings: ' + B.map((v, i) => `${bl[i]} ${n(v)}`).join(', ')))
 q.table = () => [{head: ['Ratings', 'Games', 'Share'], rows: B.map((v, i) => [bl[i], v, pct(v, t.games)])}]

 const L = D.lists, r = panel('top-games', 'Game lists')
 const what = {rated: ['Highest rated', 'With 1,000 or more ratings.'], reviewed: ['Most rated', 'By number of ratings.'],
  classics: ['Classics', 'Released before 2000, with 300 or more ratings, by rating.'], gems: ['Hidden gems', 'With 100 to 999 ratings, by rating.'],
  lowest: ['Lowest rated', 'With 500 or more ratings.'], only: ['Only on GOG', 'Tagged Only On GOG by the store, by number of ratings.']}
 choice(r, Object.fromEntries(Object.entries(what).map(([k, v]) => [k, v[0]])), 'list', k => {
  say(r.out, what[k][1]); r.fig.append(cards((k === 'only' ? L.onlyOnGog : L[k]) || []))
 })
}

function prices() {
 const P = need(D.prices), t = D.totals, when = `US$, ${day(D.asOf)}`
 takeaway('prices', `${pct(P.onSale, P.paid)} of paid games are on sale today, at a median ${P.discountMedian}% off; the typical game lists at ${usd(P.medianBase)} and sells today for ${usd(P.medianFinal)}.`)
 $('#price-tiles').replaceChildren(...[
  [usd0(P.totalBase), 'every game at full price', `${usd0(P.totalFinal)} today`],
  [usd(P.medianBase), 'typical full price', `${usd(P.medianFinal)} today (median of paid games)`],
  [n(t.free), 'free games', `of ${n(t.games)}`],
  [usd(P.packsMedian), 'median pack price', `${n(P.packs)} packs`]].map(([v, l, s]) => { const d = el('div'); d.append(strong(v), el('span', l), el('small', s)); return d }))
 $('#price-tiles').setAttribute('aria-label', 'Prices in ' + when)

 const p = panel('price-bands', 'Price bands', {price: when, note: 'Each game’s cheapest edition, including any sale running that day.'})
 const points = P.points?.length ? `Most common full prices: ${P.points.slice(0, 4).map(([c, v]) => `${usd(c)} ×${n(v)}`).join(', ')}.` : ''
 choice(p, {full: 'Full price', today: 'Today'}, 'price', k => {
  const v = k === 'today' ? P.today : P.bands
  // At rest: the most common full prices, or what the sale does to the cheap end
  const rest = k === 'today' ? `Today ${nGames(P.today[1])} cost under $5 (${n(P.bands[1])} at full price) and ${n(P.today[2])} from $5 to $9.99 (${n(P.bands[2])}).` : points
  columns(p, v, {labels: BANDS, ticks: BAND_TICKS.map((l, i) => [i, l, i % 2 === 1 && i !== 10]), rest: () => say(p.out, rest),
   summary: `Games by ${k === 'today' ? 'price today' : 'full price'}: ` + BANDS.map((b, i) => `${b} ${n(v[i])}`).join(', '), say: i => `${nGames(v[i])} (${pct(v[i], P.priced)})`})
 })
 p.table = () => [{head: ['Band', 'Full price', 'Today', ...(P.flaggedBands && hasPlayers() ? ['Players’ list (full price)'] : [])],
  rows: BANDS.map((b, i) => [b, P.bands[i], P.today[i], ...(P.flaggedBands && hasPlayers() ? [pct(P.flaggedBands[i], P.bands[i])] : [])])},
  {label: 'Most common full prices', head: ['Full price', 'Games'], rows: (P.points || []).map(([c, v]) => [usd(c), v])}]

 const q = panel('discounts', 'Discounts today', {price: when, note: 'Paid games on sale, by discount; free games are not counted.'})
 const dl = P.discounts.map((_, i) => `${i * 10}–${i === 9 ? 95 : i * 10 + 9}% off`)
 columns(q, P.discounts, {labels: dl, ticks: dl.map((l, i) => [i, i * 10 + '%', i % 2 === 1]),
  rest: () => say(q.out, `On sale: ${n(P.onSale)} of ${n(P.paid)} paid games (${pct(P.onSale, P.paid)}). Median ${P.discountMedian}% off.`),
  summary: `Games on sale by discount; median ${P.discountMedian}% off`, say: i => nGames(P.discounts[i])})
 q.table = () => [{head: ['Discount', 'Games'], rows: dl.map((l, i) => [l, P.discounts[i]])}]

 const r = panel('cost', 'What a game costs', {price: when})
 const caveat = addNote(r, '')
 choice(r, {era: 'By release era', new: 'New games by year added'}, 'cost', k => {
  let rows
  if (k === 'era') {
   rows = P.eras.map(([l, c, m]) => [`${l} (${n(m)})`, c, `${n(m)} games`, usd(c)])
   say(r.out, 'Median full price of today’s games, by when they came out.')
   say(caveat, 'Today’s list price, cheapest edition; the number of games in brackets.')
  } else {
   rows = Y.newPriceMedian.map((c, i) => [`${LABELS[i]}${SO_FAR && i === CUR ? ' so far' : ''} (${n(Y.newPriceN[i])})`, c, `${n(Y.newPriceN[i])} games`, usd(c), Y.newPriceN[i]]).filter(x => x[4] >= 20 && x[1] != null)
   // The server pools the games of the first three years with 20 or more and of the last three full years
   const pool = Y.newPricePool, yrs = x => `${x[0]}–${String(x[1]).slice(2)}`
   say(r.out, !pool ? '' : Math.abs(pool[1][2] - pool[0][2]) <= 300
    ? `No price creep: new games listed at a median ${usd(pool[0][2])} in ${yrs(pool[0])} (${nGames(pool[0][3])}) and ${usd(pool[1][2])} in ${yrs(pool[1])} (${n(pool[1][3])}).`
    : `New games’ median list price went from ${usd(pool[0][2])} in ${yrs(pool[0])} (${nGames(pool[0][3])}) to ${usd(pool[1][2])} in ${yrs(pool[1])} (${n(pool[1][3])}).`)
   say(caveat, 'Median full price of games that reached GOG within a year of their release; today’s list price, not the launch price. Years with 20 or more such games.')
  }
  const max = Math.ceil(Math.max(...rows.map(x => x[1])) / 500) * 500
  r.fig.append(picture(dots(rows.map(x => [x[0], x[1], x[2], x[3]]), max), 'Median full price: ' + rows.map(x => `${x[0]} ${x[3]}`).join(', ')))
  r.table = () => [{head: [k === 'era' ? 'Released' : 'Year added', 'Median full price', 'Games'], rows: rows.map(x => [x[0].replace(/ \(.*\)$/, ''), x[3], x[2].replace(' games', '')])}]
 })

 const L = D.lists, s = panel('deals', 'Deals and prices', {price: when})
 const what = {deals: ['Deepest deals', 'Games with 100 or more ratings, by discount today.'], priciest: ['Most expensive', 'By full price.'], free: ['Free', 'Free games, by number of ratings.']}
 choice(s, Object.fromEntries(Object.entries(what).map(([k, v]) => [k, v[0]])), 'deals', k => { say(s.out, what[k][1]); s.fig.append(cards(Object.hasOwn(L, k) ? L[k] : [])) })
}

function players() {
 if (!hasPlayers()) throw new Missing()
 const I = D.issues, t = D.totals, best = xs().bestsellers
 say($('#playersLine'), `${n(D.players.count)} entries on the list; ${n(I.games)} of GOG’s games match them, with ${n(I.issues)} issues; list updated ${day(D.players.updated)}. ${n(I.top100)} of the 100 most-rated games on GOG and ${n(I.top1000)} of the top 1,000 are on the list` +
  (best?.n ? `, and ${n(best.flagged)} of ${best.of && best.of !== best.n ? `the ${n(best.n)} games in GOG’s top ${n(best.of)}` : `GOG’s top ${n(best.n)}`} bestsellers.` : '.') + ' ', ...[(() => { const a = el('a', 'Who’s flagged most →'); a.href = '?sort=flagged#companies'; a.addEventListener('click', e => { e.preventDefault(); companiesGo('flagged') }); return a })(),
   ' · ', external(D.players.url || SHEET, 'The sheet ↗')])
 const K = need(I.kinds)
 const lead = K.find(x => x[0] !== 'Other') || K[0]
 takeaway('players', `Players flag ${pct(I.games, t.games)} of GOG’s games; the most common issue is ${kindInText(lead[0])} (${nGames(lead[1])}).`)
 const p = panel('issue-kinds', 'Issues by kind')
 say(p.out, `Games with each kind of issue; a game can have several.`)
 p.fig.append(picture(hbars(K.map(([k, v]) => [k, v]), {color: C.warn}), 'Games by kind of issue: ' + K.map(([k, v]) => `${k} ${n(v)}`).join(', ')))
 p.table = () => [{head: ['Issue', 'Games'], rows: K}]
 addNote(p, ...linked(NOTES.digitalCitizen))

 const A = Y.added, F = need(Y.flagged), sh = F.map((v, i) => share(v, A[i]))
 const q = panel('flagged-years', 'Share flagged, by year added')
 columns(q, sh, {labels: LABELS, soFar: SO_FAR, rest: LAST_FULL, color: C.warn, ticks: yearTicks(LABELS), fmt: v => Math.round(v) + '%',
  summary: `Share of each year’s arrivals on the players’ list: ${Math.round(sh[LAST_FULL])}% in ${LABELS[LAST_FULL]}`,
  say: i => `${pct(F[i], A[i])} of ${nGames(A[i])} added${SO_FAR && i === CUR ? ' so far' : ''} ${A[i] === 1 ? 'is' : 'are'} on the list (${n(F[i])})`})
 q.table = () => [{head: ['Year added', 'Games', 'On the list', 'Share'], rows: LABELS.map((l, i) => [yl(i), A[i], F[i], pct(F[i], A[i])])}]
 if (t.onlyOnGogFlagged != null && t.onlyOnGog) addNote(q, `${n(t.onlyOnGogFlagged)} of the ${n(t.onlyOnGog)} games tagged Only On GOG are on the list.`)
 addNote(q, 'By genre, decade and price: see the tables of those panels.')

 const r = panel('flagged-games', 'Most-rated flagged games')
 say(r.out, 'The games on the list that most players have rated.')
 r.fig.append(cards(need(D.lists.flagged)))
}

// ---- Companies (the table from the old page, with arrays from the server)
const SORTS = {
 games: {label: 'Most games', note: 'By number of games on GOG.', by: (a, b) => b.games - a.games || b.reviews - a.reviews},
 rated: {label: 'Highest rated', min: 3, rated: true, note: 'By the average of all ratings, with at least 3 rated games. Companies with few ratings are pulled towards GOG’s average.',
  by: (a, b) => b.score - a.score || b.reviews - a.reviews},
 reliable: {label: 'Most reliable', min: 10, reviews: 1000, players: true, note: 'Fewest games on the players’ list of GOG versions that lag behind, as a share of their games. With at least 10 games and 1,000 ratings.',
  by: (a, b) => a.flagged / a.games - b.flagged / b.games || b.games - a.games},
 flagged: {label: 'Most flagged', min: 10, reviews: 1000, players: true, note: 'Most games on the players’ list, as a share of their games. With at least 10 games and 1,000 ratings.',
  by: (a, b) => b.flagged / b.games - a.flagged / a.games || b.flagged - a.flagged},
 growing: {label: 'Growing', recent: 5, note: '', by: (a, b) => b.recent - a.recent || b.games - a.games}}
const STEP = 10
let who = 'publishers', sort = 'games', shown = STEP, rowsBy = {}

function companyTable() {
 const s = SORTS[sort], q = $('#filter').value.trim().toLowerCase()
 const list = rowsBy[who].filter(c => q ? c.name.toLowerCase().includes(q)
  : c.games >= (s.min || 0) && c.reviews >= (s.reviews || 0) && (!s.rated || c.rated >= 3) && c.recent >= (s.recent || 0)).sort(s.by)
 const note = sort === 'growing' ? `Most games added in ${LABELS[CUR - 1]} and ${LABELS[CUR]}${SO_FAR ? ' so far' : ''}, at least 5.` : s.note
 $('#sortNote').textContent = note + (q ? ` ${n(list.length)} ${list.length === 1 ? 'name matches' : 'names match'} “${$('#filter').value.trim()}”.` : '')
 const rows = $('#rows'); rows.replaceChildren()
 list.slice(0, shown).forEach((c, i) => {
  const tr = el('tr'), flag = el('td', null, 'flagCell')
  if (hasPlayers()) {
   flag.append(el('span', c.flagged ? `${c.flagged} · ${pct(c.flagged, c.games)}` : '0'))
   const bar = el('i'); bar.style.setProperty('--w', Math.round(share(c.flagged, c.games)) + '%'); flag.append(bar)
  } else flag.textContent = '—'
  const rating = el('td', c.rating == null ? '—' : c.rating.toFixed(2))
  if (c.reviews) rating.append(el('small', ' ' + n(c.reviews)))
  rating.title = c.rated ? `${n(c.reviews)} ratings over ${nGames(c.rated)}` : 'No ratings yet'
  const games = el('td', n(c.games), 'num')
  if (sort === 'growing') games.append(el('small', ` · ${n(c.recent)} new`))
  const top = el('td'); top.append(external(GAME + c.topUrl, c.top + ' ↗'))
  const name = el('th', c.name); name.scope = 'row'
  tr.append(el('td', i + 1, 'num'), name, games, rating, flag, el('td', `${c.linux} · ${c.mac}`, 'num'), el('td', c.since ?? '—', 'num'), top)
  rows.append(tr)
 })
 if (!list.length) { const tr = el('tr'), td = el('td', 'No company matches.'); td.colSpan = 8; tr.append(td); rows.append(tr) }
 $('#more').hidden = list.length <= shown
}
function pressed(box, attr, value) { for (const x of box.children) x.setAttribute('aria-pressed', x.dataset[attr] === value) }
function companiesGo(order) {
 sort = order; shown = STEP; pressed($('#sort'), 'sort', sort); remember('sort', sort, 'games'); companyTable()
 history.replaceState(null, '', location.pathname + location.search + '#companies')
 document.getElementById('companies').scrollIntoView()
}
function companies() {
 const C2 = need(D.companies), cols = C2.cols
 const obj = r => Object.fromEntries(cols.map((k, i) => [k, r[i]]))
 rowsBy = {publishers: C2.publishers.map(obj), developers: C2.developers.map(obj)}
 const pubs = [...rowsBy.publishers].sort((a, b) => b.games - a.games)
 takeaway('companies', `${pubs[0].name} publishes the most games on GOG (${n(pubs[0].games)}), then ${pubs[1].name} (${n(pubs[1].games)}) and ${pubs[2].name} (${n(pubs[2].games)}).`)
 const t = D.totals, lines = [`The 10 largest publishers have ${C2.pub.top10}% of the games; ${n(C2.dev.one)} of ${n(C2.dev.n)} developers (${pct(C2.dev.one, C2.dev.n)}) have a single game; ${pct(C2.self, t.games)} of games (${n(C2.self)}) are published by their own developer.`]
 if (Y.self) {
  const s = Y.self.map((v, i) => Y.added[i] >= 100 ? share(v, Y.added[i]) : null)
  const hi = s.reduce((m, v, i) => v != null && (m < 0 || v > s[m]) ? i : m, -1)
  const lo = s.reduce((m, v, i) => i > hi && v != null && (m < 0 || v < s[m]) ? i : m, -1)
  lines.push(`Self-published share of arrivals: ${Math.round(s[hi])}% (${LABELS[hi]}), ${lo >= 0 ? `${Math.round(s[lo])}% (${LABELS[lo]}), ` : ''}${Math.round(s[CUR])}% (${yl(CUR)}).`)
 }
 const ul = $('#concentration'); ul.replaceChildren(...lines.map(x => el('li', x)))
 if (Y.topPub) {
  const li = el('li', 'Top publisher by year: ' + Y.topPub.slice(-5).map((x, k) => x ? `${pubName(x[0])} ${n(x[1])} (${yl(Y.topPub.length - 5 + k)})` : '').filter(Boolean).join(', ') + '. ')
  const a = el('a', 'All years →'); a.href = '?view=tables#added'
  a.addEventListener('click', e => { e.preventDefault(); setView('tables'); history.replaceState(null, '', location.pathname + location.search + '#added'); document.getElementById('added').scrollIntoView() })
  li.append(a); ul.append(li)
 }
 const box = $('#sort')
 for (const [key, s] of Object.entries(SORTS)) {
  if (s.players && !hasPlayers()) continue
  const b = el('button', s.label); b.type = 'button'; b.dataset.sort = key; box.append(b)
 }
 who = params.get('who') === 'developers' ? 'developers' : 'publishers'
 const want = params.get('sort')
 sort = want != null && Object.hasOwn(SORTS, want) && box.querySelector(`[data-sort="${want}"]`) ? want : 'games'
 $('#filter').value = params.get('q') || ''
 pressed(box, 'sort', sort); pressed($('#who'), 'who', who)
 box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; sort = b.dataset.sort; shown = STEP; pressed(box, 'sort', sort); remember('sort', sort, 'games'); companyTable() })
 $('#who').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; who = b.dataset.who; shown = STEP; pressed($('#who'), 'who', who); remember('who', who, 'publishers'); companyTable() })
 $('#filter').addEventListener('input', () => { shown = STEP; remember('q', $('#filter').value.trim() || null, null); companyTable() })
 $('#more').addEventListener('click', () => { shown += STEP; companyTable() })
 $('#sortNote').after(el('p', `Companies with at least ${C2.minimum} games: ${n(C2.publishers.length)} publishers and ${n(C2.developers.length)} developers. “First game added” is the earliest arrival among their games on sale today.`, 'note'))
 companyTable()
}
function pubName(key) { return pubNames[key] || key.replace(/\b\w/g, c => c.toUpperCase()) }

// ---- Beyond the catalog: each panel only when its request to GOG worked
function beyond() {
 const X = xs(), t = D.totals
 part('dreamlist', () => {
  const dl = need(X.dreamlist), top = need(dl.top)
  const p = panel('dreamlist', 'Most wanted on the Dreamlist')
  say(p.out, `${big(dl.upvotes)} upvotes from ${big(dl.voters)} voters; ${n(dl.released)} games released; ${n(dl.toVote)} still to vote on.`)
  p.fig.append(picture(hbars(top.slice(0, 20).map(([title, v, y, pub]) => [title, v, [title, n(v) + ' upvotes', y, pub].filter(Boolean).join(' · ')]), {fmt: big}),
   'Most upvoted games not on GOG: ' + top.slice(0, 5).map(x => `${x[0]} ${n(x[1])}`).join(', ')))
  p.table = () => [{head: ['Game', 'Upvotes', 'First released', 'Publisher'], rows: top.map(([a, b, c, d]) => [a, b, c ? String(c) : null, d || null])}]
  addNote(p, 'Games not on GOG yet, by upvotes, with GOG’s own labels. ', external('https://www.gog.com/dreamlist', 'Dreamlist ↗'))
  if (dl.pubs?.length) addNote(p, `Publishers people want most, over the ${n(dl.of)} most-wanted games not on GOG: ` +
   dl.pubs.map(([name, v, k]) => `${name} ${big(v)} upvotes (${nGames(k)})`).join(', ') + '.')
  if (dl.granted?.length) addNote(p, 'Dreamlist wishes granted: ', ...dl.granted.flatMap(([title, v, url, added], i) =>
   [i ? '; ' : '', url ? external(/^https?:/.test(url) ? url : GAME + url, title + ' ↗') : title, ` (${n(v)} upvotes${added ? ', added ' + day(added) : ''})`]), '.')
 })
 part('world', () => {
  const rows = need(X.countries), us = rows.find(r => r[0] === 'US')?.[1] ?? t.products
  const p = panel('world', 'GOG around the world', {price: day(X.updated?.countries || D.asOf)})
  const priced = rows.filter(r => r[0] !== 'US' && r[2] != null), counted = rows.filter(r => r[0] !== 'US' && r[1] != null)
  const options = {}
  if (counted.length) options.size = 'Catalog size'
  if (priced.length) options.prices = 'Prices'
  need(Object.keys(options))
  choice(p, options, 'world', k => {
   // Prices are in US$ on a date; the catalog size view counts products
   p.head.querySelector('h3 small').textContent = (k === 'prices' ? 'US$, ' : '') + day(X.updated?.[k === 'prices' ? 'prices' : 'countries'] || D.asOf)
   if (k === 'size') {
    const list = counted.map(r => [COUNTRIES[r[0]] || r[0], r[1] - us, `${n(r[1])} products` + (SUSPENDED.includes(r[0]) ? '; sales suspended since March 2022' : ''), SUSPENDED.includes(r[0]) ? 'muted' : null]).sort((a, b) => a[1] - b[1])
    say(p.out, `Games and packs on sale in each country, against ${n(us)} in the US.`)
    p.fig.append(picture(diverge(list, {fmt: v => (v > 0 ? '+' : v < 0 ? '−' : '') + n(Math.abs(v))}), 'Catalog size against the US: ' + list.slice(0, 5).map(x => `${x[0]} ${x[1]}`).join(', ')))
    p.fig.append(el('p', 'Russia and Belarus: sales suspended since March 2022.', 'note'))
    const at = rows.find(r => r[0] === 'AT'), de = rows.find(r => r[0] === 'DE')
    if (at && de && Math.abs(at[1] - us) <= 5 && de[1] - us < -50) p.fig.append(el('p', 'Germany’s gap is likely its age rules: Austria has the full catalog.', 'note'))
    p.table = () => [{head: ['Country', 'Products', 'Against the US'], rows: [['United States', us, 0], ...counted.map(r => [COUNTRIES[r[0]] || r[0], r[1], (r[1] > us ? '+' : r[1] < us ? '−' : '') + n(Math.abs(r[1] - us))])]}]
   } else {
    const list = priced.map(r => [COUNTRIES[r[0]] || r[0], r[2], `${n(r[3])} bestsellers compared`]).sort((a, b) => a[1] - b[1])
    say(p.out, 'Median price there against the US price, over bestsellers sold in both (US = 1).')
    p.fig.append(picture(diverge(list, {centre: 1, span: Math.max(.6, ...list.map(x => Math.abs(x[1] - 1))), fmt: v => v.toFixed(2)}), 'Price ratio to the US: ' + list.map(x => `${x[0]} ${x[1].toFixed(2)}`).join(', ')))
    p.fig.append(el('p', `Prices as GOG shows them there, in US$; European prices include VAT, US prices do not; GOG’s currency conversion moves them day to day. Russia and Belarus are not sampled.`, 'note'))
    p.table = () => [{head: ['Country', 'Price against the US', 'Bestsellers compared'], rows: priced.map(r => [COUNTRIES[r[0]] || r[0], r[2].toFixed(2), r[3]])}]
   }
  })
 })
 part('bestsellers', () => {
  const b = need(X.bestsellers)
  const p = panel('bestsellers', 'GOG’s bestsellers', {note: 'GOG’s order, not sales figures.'})
  say(p.out, `${b.of && b.of !== b.n ? `${n(b.n)} games in GOG’s top ${n(b.of)}` : `GOG’s top ${n(b.n)}`} by its “bestselling” order: ${pct(b.linux, b.n)} on Linux, ${pct(b.mac, b.n)} on Mac; median release year ${b.medianYear}; median wait ${wait(b.medianWait)}; average of all ratings ${b.rating?.toFixed(2) ?? '—'}` +
   (hasPlayers() ? `; ${pct(b.flagged, b.n)} on the players’ list.` : '.'))
  p.fig.append(cards(need(b.cards)))
 })
}

function business() {
 const B = BUSINESS, rows = [...B.years, B.last], count = rows.length
 const peak = B.years.reduce((m, r) => r[1] > m[1] ? r : m), losses = B.years.filter(r => r[2] < 0).map(r => r[0])
 takeaway('business', `GOG’s revenue peaked at PLN ${peak[1].toFixed(1)}M in ${peak[0]}` + (losses.length ? `; it made an operating loss in ${losses.join(' and ')}.` : '.'))
 const p = panel('finances', 'Revenue and operating profit, PLN millions')
 const hi = Math.ceil(Math.max(...rows.map(r => r[1])) / 50) * 50, lo = Math.floor(Math.min(0, ...rows.map(r => r[2])) / 50) * 50, span = hi - lo
 const chart = picture(el('div', null, 'chart pairs'), `GOG revenue and operating profit, ${rows[0][0]} to ${B.last[0]}; revenue peaked at PLN ${peak[1]}M in ${peak[0]}`)
 chart.style.setProperty('--zero', 100 * hi / span + '%')
 const box = el('div', null, 'pairCols')
 rows.forEach((r, i) => {
  const g = el('i', null, i === count - 1 ? 'soFar' : null)
  for (const [v, cls] of [[r[1], 'rev'], [r[2], 'op']]) {
   const bar = el('b', null, cls)
   bar.style.height = Math.max(.5, 100 * Math.abs(v) / span) + '%'
   if (v >= 0) bar.style.bottom = 100 * -lo / span + '%'; else bar.style.top = 100 * hi / span + '%'
   g.append(bar)
  }
  box.append(g)
 })
 chart.append(box, el('span', 'PLN ' + hi + 'M', 'yMax'))
 p.fig.append(chart, ticks(count, rows.map((r, i) => [i, String(r[0]), i % 2 === 1 && i !== count - 1])),
  legend([{name: 'Revenue', color: C.gog}, {name: 'Operating profit or loss', color: C.linux}]))
 const fmt = v => `${v < 0 ? 'operating loss' : 'operating profit'} PLN ${Math.abs(v) < 1 ? Math.abs(v).toFixed(2) : Math.abs(v).toFixed(1)}M`
 hover(chart, count, i => { if (i >= 0) say(p.out, strong(String(rows[i][0])), ` · revenue PLN ${rows[i][1].toFixed(1)}M · ${fmt(rows[i][2])}` + (i === count - 1 ? ' (external revenue)' : '')) }, count - 2)
 p.table = () => [{head: ['Year', 'Revenue', 'Operating profit'], rows: rows.map(r => [String(r[0]), r[1].toFixed(1), r[2].toFixed(Math.abs(r[2]) < 1 ? 2 : 1)])}]
 addNote(p, `${B.last[0]} (hatched) is external revenue after group eliminations, on which basis ${B.years[B.years.length - 1][0]} was PLN ${B.restated}M. ${rows[0][0]}–2015: the segment “Global digital distribution of games”. Sources: CD Projekt’s `,
  external(CDP.kfd, 'key financial data ↗'), ' and ', external(CDP.fy2025, 'FY2025 report ↗'), '.')
 const ul = el('ul', null, 'factList'); ul.append(...B.lines.map(x => say(el('li'), ...linked(x))))
 p.foot.prepend(ul)
 addNote(p, `CD Projekt stopped reporting GOG after the sale; ${B.last[0]} is the last year in its accounts.`)
}

function method() {
 const t = D.totals, C2 = D.companies
 const items = [
  'From the server’s daily copy of GOG’s US catalog. Each game counts once: its editions, bundles named after it and DLC packs are folded in; demos and games not out yet are left out. A few remakes share a title with their original and count as one game.',
  `Years are when a game reached GOG. Only games still on sale are counted, so the early years read low: games GOG no longer sells are not in the catalog. The first dated games (14 July 2008) predate GOG’s public beta.`,
  `GOG resets a game’s store date when it re-lists it. For games added before 2015 we correct this from GOG’s product ids (${n(t.redated)} re-listed, ${n(t.datedById)} undated); a game re-listed later counts from the day it came back. ${n(t.undated)} games have no date at all and are left out of the charts by year. Release dates of old games are often only a year.`,
  'The current year is counted so far, and compared with the same date last year.',
  'Linux, Mac and Galaxy features are what each game has today, not what it had when it arrived.',
  'Prices are in US dollars on the day of the copy, for each game’s cheapest edition, including any sale running that day.',
  'Ratings are GOG’s player ratings, out of 5; averages are of all ratings, so games with more ratings weigh more. GOG shows no rating count under 5.',
  'Genres are GOG’s; tags are added by players and the store.',
  'Languages and country counts come from GOG’s own catalog filters and count products, editions included.',
  `Companies are grouped by name without suffixes such as “Inc.” or “Ltd”, and need at least ${C2.minimum} games. “Most reliable” and “Most flagged” need 10 games and 1,000 ratings.`]
 const ul = $('#methodList'), keep = [...ul.children].slice(1)   // the players' list line and the JSON link stay
 ul.replaceChildren(...items.map(x => el('li', x)), keep[0], el('li', 'Business figures are from CD Projekt’s reports, up to the sale of GOG on 31 Dec 2025, and from GOG’s own facts and numbers posts for 2020 and 2022.'), keep[1])
}

// ---- Sections: each renderer on its own, so a missing figure hides its section and nothing else
function takeaway(id, text) { $(`#${id} .takeaway`).textContent = text }
function part(id, fn) {
 const node = document.getElementById(id)
 try { fn(); node.hidden = false; return true } catch (e) { node.hidden = true; if (!(e instanceof Missing)) console.warn(id, e); return false }
}
function section(id, fn) {
 const node = document.getElementById(id), chip = document.querySelector(`.statsIndex a[href="#${id}"]`)
 let ok = true
 try { fn() } catch (e) { ok = false; if (!(e instanceof Missing)) console.warn(id, e) }
 // A section whose panels all failed hides as well
 if (ok && node.querySelector('.panel') && ![...node.querySelectorAll('.panel')].some(x => !x.hidden)) ok = false
 node.hidden = !ok
 if (chip) chip.parentElement.hidden = !ok
}
function sectionParts(id, fns) { section(id, () => { for (const [pid, fn] of fns) part(pid, fn) }) }

function render() {
 Y = D.years; CUR = Y.added.length - 1; LAST_FULL = CUR - 1; SO_FAR = !D.asOf.endsWith('12-31')
 LABELS = Y.added.map((_, i) => String(Y.start + i))
 for (const r of D.companies?.publishers || []) { const k = company(r[0]); if (!pubNames[k]) pubNames[k] = r[0] }
 overview()
 section('growth', growth)
 section('old', old)
 section('platforms', platforms)
 section('catalog', catalog)
 section('ratings', ratings)
 section('prices', prices)
 section('players', players)
 section('companies', companies)
 section('beyond', beyond)
 section('business', business)
 try { method() } catch (e) { console.warn('method', e) }
 if (params.get('view') === 'tables') setView('tables')
 for (const p of panels) p.box.classList.toggle('hasTable', !!p.table)
 watchIndex()
 let id = location.hash.slice(1)
 try { id = decodeURIComponent(id) } catch { }
 const target = id && document.getElementById(Object.hasOwn(ALIASES, id) ? ALIASES[id] : id)
 if (target && target.tagName === 'DETAILS') target.open = true
 if (target && !target.closest('[hidden]')) requestAnimationFrame(() => target.scrollIntoView())
}

// Other names for panels, as the hash may give them
const ALIASES = {arrival: 'ages'}
// The index strip: under the header (whose height changes as the menu wraps), marking the section in view
function watchIndex() {
 const header = document.querySelector('body>header')
 // On the root, so its scroll-padding (focus, links) clears the sticky bars too
 const set = () => document.documentElement.style.setProperty('--head', header.offsetHeight + 'px')
 set(); if (window.ResizeObserver) new ResizeObserver(set).observe(header)
 const chips = new Map([...document.querySelectorAll('.statsIndex a')].map(a => [a.getAttribute('href').slice(1), a]))
 if (!window.IntersectionObserver) return
 const seen = new Map()
 const io = new IntersectionObserver(entries => {
  for (const e of entries) seen.set(e.target.id, e.isIntersecting)
  const first = [...chips.keys()].find(id => seen.get(id))
  for (const [id, a] of chips) if (id === first) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current')
  const on = chips.get(first); if (on) { const ul = on.closest('ul'); const x = on.offsetLeft - ul.offsetLeft; if (x < ul.scrollLeft || x + on.offsetWidth > ul.scrollLeft + ul.clientWidth) ul.scrollTo({left: x - 8}) }
 }, {rootMargin: '-35% 0px -60% 0px'})
 for (const id of chips.keys()) { const s = document.getElementById(id); if (s) io.observe(s) }
}

async function load() {
 try {
  const response = await fetch('/rankings')
  const d = await response.json()
  if (!response.ok) {
   $('#status').textContent = (d.error || 'The figures could not be loaded.') + (d.progress ? ` (${d.progress})` : '')
   if (response.status === 503) setTimeout(load, 15000)
   return
  }
  if (d.v !== 2) { $('#status').textContent = 'The figures are being updated. Try again soon.'; return }
  D = d
  $('#status').textContent = `GOG’s catalog as of ${day(d.catalog?.updated || d.asOf)}` + (d.players?.updated ? ` · players’ list updated ${day(d.players.updated)}` : '')
  render()
 } catch (e) {
  console.warn(e)
  $('#status').textContent = 'The figures could not be loaded. Try again soon.'
 }
}
$('#view').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setView(b.dataset.view) })
load()

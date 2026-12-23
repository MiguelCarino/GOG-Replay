// Search's list mode: check a list of game titles against GOG's catalog (/match), and optionally against a public GOG library.
const $ = s => document.querySelector(s)
const DREAMLIST = 'https://www.gog.com/dreamlist'
// The Dreamlist opened on a search for one title: https://www.gog.com/dreamlist/?title=Grand%20Theft%20Auto
const dreamlistFor = title => DREAMLIST + '/?title=' + encodeURIComponent(title)
const LIMIT = 3000
const GROUPS = [
 ['match', 'On GOG'],
 ['possible', 'Possible matches'],
 ['none', 'Not on GOG'],
]
let results = [], filter = 'all'

function el(tag, text, cls) {
 const node = document.createElement(tag)
 if (text != null) node.textContent = text
 if (cls) node.className = cls
 return node
}
function external(href, text, cls) {
 const a = el('a', text, cls)
 a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'
 return a
}

// Lines copied from a games page carry more than titles: play times, dates, buttons. Those are skipped.
const NOISE = [
 /^(total played|last played|played|playtime|hours played|achievements?|recent activity|in library|installed|not installed)\b/i,
 /^[\d\s.,:/%()+-]*(hrs?|hours?|mins?|minutes?|days?)?(\s+on record)?[\d\s.,:/%()+-]*$/i,
 /^(install|play|update|store page|community hub|view stats|view details|screenshots|reviews|guides|discussions|workshop|manage|properties|uninstall|more|less|show more|sort by|all games|perfect games|recently played|search|games?|wishlist)$/i,
 /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(, \d{4})?$/i,
 /^\d{1,2} (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*( \d{4})?$/i,
]
const noise = line => line.length < 2 || line.length > 200 || NOISE.some(r => r.test(line))

// A CSV's title column: one headed title, name or game, else the first
function csvRows(text) {
 const rows = [], row = [], push = () => { rows.push(row.splice(0)) }
 let cell = '', quoted = false
 for (let i = 0; i < text.length; i++) {
  const ch = text[i]
  if (quoted) {
   if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ }
   else if (ch === '"') quoted = false
   else cell += ch
  } else if (ch === '"') quoted = true
  else if (ch === ',' || ch === ';' || ch === '\t') { row.push(cell); cell = '' }
  else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; push() }
  else cell += ch
 }
 if (cell || row.length) { row.push(cell); push() }
 return rows.filter(r => r.some(c => c.trim()))
}
function fromCSV(text) {
 const rows = csvRows(text)
 if (!rows.length) return []
 const head = rows[0].map(c => c.trim().toLowerCase())
 let col = head.findIndex(h => ['title', 'name', 'game', 'game title', 'game name'].includes(h))
 const body = col >= 0 ? rows.slice(1) : rows
 if (col < 0) col = 0
 return body.map(r => (r[col] || '').trim())
}
function titlesOf(text) {
 const seen = new Set(), out = []
 for (const raw of text.split(/\r?\n/)) {
  const line = raw.replace(/\s+/g, ' ').trim()
  const key = line.toLowerCase()
  if (noise(line) || seen.has(key)) continue
  seen.add(key); out.push(line)
 }
 return out
}
function countLine() {
 const n = titlesOf($('#list').value).length
 $('#count').textContent = n ? n.toLocaleString('en-US') + (n === 1 ? ' title' : ' titles') + (n > LIMIT ? ' · only the first ' + LIMIT.toLocaleString('en-US') + ' are checked' : '') : ''
}
$('#list').oninput = countLine
$('#file').onchange = async () => {
 const f = $('#file').files[0]
 if (!f) return
 if (f.size > 2_000_000) { $('#listStatus').textContent = 'That file is over 2 MB. Paste the titles instead.'; return }
 const text = await f.text()
 const csv = /\.csv$/i.test(f.name) || f.type === 'text/csv'
 $('#list').value = (csv ? fromCSV(text) : text.split(/\r?\n/)).join('\n')
 countLine()
}

// The GOG cover, small (GOG's image server makes the 196-pixel size); an empty slot keeps rows aligned
function cover(g) {
 const img = el('img', null, 'thumb'); img.alt = ''; img.loading = 'lazy'
 if (g?.cover) { img.src = g.cover.replace(/\.(jpg|png)$/, '_196.jpg'); img.onerror = () => img.classList.add('empty') }
 else img.classList.add('empty')
 return img
}
function row(r) {
 // A card: the cover on the left; title, what was found, the players' list mark and the links beside it
 const li = el('li', null, 'checkRow ' + r.status)
 const text = el('span', null, 'checkText'), links = el('span', null, 'checkLinks')
 text.append(el('strong', r.input))
 const g = r.game
 if (r.status === 'match') {
  text.append(el('span', g.title.toLowerCase() !== r.input.toLowerCase() ? 'On GOG as ' + g.title : 'On GOG', 'muted'))
  links.append(external(g.url, 'View on GOG ↗', 'go'))
 } else if (r.status === 'possible') {
  text.append(el('span', 'Maybe ' + g.title + '? Check that it’s the same game.', 'muted'))
  links.append(external(g.url, 'View on GOG ↗', 'go'), external(dreamlistFor(r.input), 'Not it? Dreamlist ↗', 'go dim'))
 } else {
  text.append(el('span', 'Not on GOG yet', 'muted'))
  links.append(external(dreamlistFor(r.input), 'Vote on the Dreamlist ↗', 'go'))
 }
 if (r.owned) text.append(el('span', 'In your GOG library', 'badge owned'))
 if (r.issues?.length) {
  // On the players' list of GOG versions that fall short of other stores
  const details = el('details', null, 'issues')
  const summary = el('summary'); summary.append(el('small', 'Players’ list', 'badge warn'), ' ' + [...new Set(r.issues.map(i => i.kind))].join(', '))
  const ul = el('ul'); for (const i of r.issues) { const item = el('li'); item.append(el('strong', i.kind + ': '), i.text); ul.append(item) }
  details.append(summary, ul); text.append(details)
 }
 text.append(links)
 li.append(cover(g), text)
 return li
}
function render() {
 const counts = Object.fromEntries(GROUPS.map(([k]) => [k, results.filter(r => r.status === k).length]))
 const owned = results.filter(r => r.owned).length
 const listed = results.filter(r => r.status !== 'none' && r.issues?.length).length
 const summary = $('#checkSummary')
 summary.replaceChildren()
 for (const [value, label] of [[counts.match, 'On GOG' + (owned ? ' · ' + owned + ' already yours' : '')], [counts.possible, 'Possible matches'], [counts.none, 'Not on GOG yet'], [listed, 'On the players’ list']]) {
  const box = el('div'); box.append(el('strong', value.toLocaleString('en-US')), el('small', label)); summary.append(box)
 }
 const filters = $('#filters')
 filters.replaceChildren()
 for (const [key, label] of [['all', 'All · ' + results.length], ...GROUPS.map(([k, l]) => [k, l + ' · ' + counts[k]])]) {
  const b = el('button', label); b.type = 'button'
  b.setAttribute('aria-pressed', String(filter === key))
  b.onclick = () => { filter = key; render() }
  filters.append(b)
 }
 const order = {match: 0, possible: 1, none: 2}
 const shown = results.filter(r => filter === 'all' || r.status === filter)
  .sort((a, b) => order[a.status] - order[b.status] || a.input.localeCompare(b.input))
 $('#rows').replaceChildren(...shown.map(row))
 $('#listBlock').hidden = false
}
$('#checkForm').onsubmit = async e => {
 e.preventDefault()
 const titles = titlesOf($('#list').value).slice(0, LIMIT)
 if (!titles.length) { $('#listStatus').textContent = 'Paste at least one game title.'; return }
 $('#go').disabled = true
 $('#listStatus').textContent = 'Checking ' + titles.length.toLocaleString('en-US') + ' titles' + ($('#gog').value.trim() ? ' and your GOG library' : '') + '…'
 try {
  const response = await fetch('/match', {method: 'POST', headers: {'Content-Type': 'application/json'},
   body: JSON.stringify({titles, gog: $('#gog').value.trim()})})
  if (response.status === 429) throw Error('Too many checks in a row. Wait a minute and try again.')
  const d = await response.json().catch(() => ({}))
  if (!response.ok) throw Error(d.error || 'The check failed. Try again.')
  results = d.results; filter = 'all'
  $('#gogNote').textContent = d.gogError || (d.gog ? 'Ownership from ' + d.gog.name + '’s public GOG library (' + d.gog.count.toLocaleString('en-US') + ' games). Different editions can count as the same game.' : '')
  const note = $('#listPlayersNote'); note.replaceChildren()
  if (d.players?.count) note.append(el('small', 'Players’ list', 'badge warn'), ' marks games on the players’ list of GOG versions that fall short of other stores' + (d.players.updated ? ' (updated ' + d.players.updated + ')' : '') + '. Open a mark for details, or ', external(d.players.url, 'open the list ↗'), '.')
  $('#listStatus').textContent = 'Checked against ' + d.count.toLocaleString('en-US') + ' GOG games and packs.'
  render()
  $('#listBlock').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'})
 } catch (err) {
  $('#listStatus').textContent = err.message
 } finally { $('#go').disabled = false }
}
$('#export').onclick = () => {
 const label = {match: 'On GOG', possible: 'Possible match', none: 'Not on GOG'}
 const cell = v => /[",\n]/.test(v) ? '"' + v.replaceAll('"', '""') + '"' : v
 const lines = [['Your title', 'Result', 'GOG title', 'GOG link', 'In your GOG library', 'Players’ list issues'].join(',')]
 for (const r of results) lines.push([r.input, label[r.status], r.game?.title || '', r.game?.url || (r.status === 'none' ? dreamlistFor(r.input) : ''), r.owned ? 'Yes' : '', (r.issues || []).map(i => i.kind + ': ' + i.text).join(' | ')].map(cell).join(','))
 const a = el('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], {type: 'text/csv'}))
 a.download = 'games-on-GOG.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
countLine()

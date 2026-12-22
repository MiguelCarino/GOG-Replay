// Developers and publishers on GOG, from the server's daily catalog copy and players' list (/rankings).
const $ = s => document.querySelector(s)
const n = x => x.toLocaleString('en-US')
const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '—'
// How each order ranks companies; `min` games keeps one-game wonders out of the shares
const SORTS = {
 games: {label: 'Most games', note: 'By number of games on GOG.', by: (a, b) => b.games - a.games || b.reviews - a.reviews},
 rated: {label: 'Highest rated', min: 3, rated: true, note: 'By GOG player rating, with at least 3 rated games. Companies with few ratings are pulled towards GOG’s average.',
  by: (a, b) => b.score - a.score || b.reviews - a.reviews},
 reliable: {label: 'Most reliable', min: 10, reviews: 1000, note: 'Fewest games on the players’ list of GOG versions that lag behind, as a share of their games. With at least 10 games and 1,000 ratings.',
  by: (a, b) => a.flagged / a.games - b.flagged / b.games || b.games - a.games},
 flagged: {label: 'Most flagged', min: 10, reviews: 1000, note: 'Most games on the players’ list, as a share of their games. With at least 10 games and 1,000 ratings.',
  by: (a, b) => b.flagged / b.games - a.flagged / a.games || b.flagged - a.flagged},
}
const STEP = 25
let data, who = 'byPublisher', sort = 'games', shown = STEP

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
const stars = r => r == null ? '—' : r.toFixed(1)

function overview(d) {
 const box = $('#overview'); box.replaceChildren()
 for (const [value, label] of [
  [n(d.games), 'games'], [n(d.developers), 'developers'], [n(d.publishers), 'publishers'],
  [d.rating.toFixed(1), 'average rating, of 5'], [pct(d.flagged, d.games), `on the players’ list (${n(d.flagged)})`],
  [pct(d.linux, d.games), 'have a Linux build'], [pct(d.mac, d.games), 'have a Mac build']]) {
  const div = el('div'); div.append(el('strong', value), el('span', label)); box.append(div)
 }
}

function table() {
 const s = SORTS[sort], q = $('#filter').value.trim().toLowerCase()
 // A name search shows every match, even below the order's minimum
 const list = data[who].filter(c => q ? c.name.toLowerCase().includes(q) : c.games >= (s.min || 0) && c.reviews >= (s.reviews || 0) && (!s.rated || c.rated >= 3)).sort(s.by)
 $('#sortNote').textContent = s.note + (q ? ` ${n(list.length)} ${list.length === 1 ? 'name matches' : 'names match'} “${$('#filter').value.trim()}”.` : '')
 const rows = $('#rows'); rows.replaceChildren()
 list.slice(0, shown).forEach((c, i) => {
  const tr = el('tr')
  const share = c.flagged / c.games
  const flag = el('td', null, 'flagCell')
  flag.append(el('span', c.flagged ? `${c.flagged} · ${pct(c.flagged, c.games)}` : '0'))
  const bar = el('i'); bar.style.setProperty('--w', Math.round(100 * share) + '%'); flag.append(bar)
  const rating = el('td', stars(c.rating)); if (c.reviews) rating.append(el('small', ' ' + n(c.reviews)))
  rating.title = c.rated ? `${n(c.reviews)} ratings over ${c.rated} games` : 'No ratings yet'
  const top = el('td'); top.append(external(c.top.url, c.top.title + ' ↗'))
  tr.append(el('td', i + 1, 'num'), el('th', c.name), el('td', n(c.games), 'num'), rating, flag,
   el('td', `${c.linux} · ${c.mac}`, 'num'), top)
  tr.firstChild.nextSibling.scope = 'row'
  rows.append(tr)
 })
 if (!list.length) { const tr = el('tr'); const td = el('td', 'No company matches.'); td.colSpan = 7; tr.append(td); rows.append(tr) }
 $('#more').hidden = list.length <= shown
}

function topGames(games) {
 const ul = $('#top'); ul.replaceChildren()
 for (const g of games) {
  const li = el('li'), a = external(g.url, null, 'result')
  const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.onerror = () => img.style.visibility = 'hidden'
  if (g.cover) img.src = g.cover.replace(/\.(jpg|png)$/, '_196.jpg')
  const text = el('span', null, 'resultText')
  text.append(el('strong', g.title + ' ↗'), el('span', [g.rating.toFixed(1) + ' of 5', n(g.reviews) + ' ratings', g.year].filter(Boolean).join(' · '), 'meta'))
  if (g.issues.length) text.append(el('span', '⚑ Players’ list: ' + g.issues.join(', ').toLowerCase(), 'flag'))
  a.title = [g.title, g.developer].filter(Boolean).join(' · ') + (g.issues.length ? '\nOn the players’ list: ' + g.issues.join(', ') : '') + '\nOpen on GOG'
  a.append(img, text); li.append(a); ul.append(li)
 }
}

function buttons() {
 const box = $('#sort')
 for (const [key, s] of Object.entries(SORTS)) {
  const b = el('button', s.label); b.type = 'button'; b.dataset.sort = key; b.setAttribute('aria-pressed', key === sort)
  box.append(b)
 }
 box.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return
  sort = b.dataset.sort; shown = STEP
  for (const x of box.children) x.setAttribute('aria-pressed', x === b)
  table()
 })
 $('#who').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return
  who = b.dataset.who; shown = STEP
  for (const x of $('#who').children) x.setAttribute('aria-pressed', x === b)
  table()
 })
 $('#filter').addEventListener('input', () => { shown = STEP; table() })
 $('#more').addEventListener('click', () => { shown += STEP; table() })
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
  data = d
  const when = d.catalog.updated ? new Date(d.catalog.updated).toLocaleDateString('en-GB', {timeZone: 'UTC', dateStyle: 'medium'}) : ''
  $('#status').textContent = `GOG’s catalog as of ${when}` + (d.players.updated ? ` · players’ list updated ${d.players.updated}` : '')
  overview(d); table(); topGames(d.topGames)
 } catch {
  $('#status').textContent = 'The figures could not be loaded. Try again soon.'
 }
}

buttons()
load()

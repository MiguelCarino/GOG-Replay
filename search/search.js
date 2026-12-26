// Search GOG's catalog (the server's daily copy, /find) and point to the Dreamlist when a game isn't there.
// The page's other mode, a whole list of games (#list), is check.js.
const $ = s => document.querySelector(s)
const DREAMLIST = 'https://www.gog.com/dreamlist'
// The Dreamlist opened on a search for one title: https://www.gog.com/dreamlist/?title=Grand%20Theft%20Auto
const dreamlistFor = title => DREAMLIST + '/?title=' + encodeURIComponent(title)
const OS = {windows: 'Windows', osx: 'Mac', mac: 'Mac', linux: 'Linux'}
const STATE = {'coming-soon': 'Coming soon', 'early-access': 'Early access'}
let request, timer, shown = ''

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
function dreamlistLine(query, found) {
 const p = $('#dreamlist')
 p.replaceChildren()
 if (found) {
  p.append('Not the game you meant? ', external(dreamlistFor(query), 'Vote for it on the Dreamlist ↗'))
  p.className = 'dreamlist'
 } else {
  p.append(el('span', 'If it isn’t on GOG yet, ask for it: the Dreamlist is where people vote for the games they want GOG to bring.'), external(dreamlistFor(query), 'Find “' + query + '” on the Dreamlist ↗', 'primary'))
  p.className = 'dreamlist empty'
 }
}
function card(g) {
 // A compact card: cover, title (two lines at most), one line of details, the players' list mark; the whole card
 // links to the game on GOG, and the tooltip carries genres and the list's details
 const li = el('li'), a = external(g.url, null, 'result')
 li.dataset.id = g.id
 const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.onerror = () => img.style.visibility = 'hidden'
 if (g.cover) img.src = g.cover.replace(/\.(jpg|png)$/, '_196.jpg')
 const text = el('span', null, 'resultText')
 const title = el('strong', g.title + ' ↗')
 const badges = [STATE[g.state] || ''].filter(Boolean)   // no "Pack": GOG files many base games (Cyberpunk 2077) as packs
 const os = [...new Set((g.os || []).map(o => OS[o] || o))].join(', ')
 const meta = [g.release ? g.release.slice(0, 4) : '', (g.developers || [])[0] || '', os].filter(Boolean).join(' · ')
 text.append(title, el('span', meta || 'GOG', 'meta'), el('span', null, 'version'))
 if (badges.length) { const b = el('span', null, 'badges'); for (const x of badges) b.append(el('small', x, 'badge')); text.append(b) }
 const tip = [g.title, (g.genres || []).join(', ')]
 if (g.issues?.length) {
  // On the players' list of GOG versions that fall short of other stores
  const flag = el('span', null, 'flag')
  flag.append(el('small', 'Players’ list', 'badge warn'), ' ' + [...new Set(g.issues.map(i => i.kind))].join(', '))
  tip.push('', 'On the players’ list:', ...g.issues.map(i => i.kind + ': ' + i.text))
  text.append(flag)
 }
 // DRM: what the GOG forum's list reports, and files from other stores in GOG's build (a file doesn't prove DRM)
 const reported = g.drm?.reported || [], files = g.drm?.files || []
 if (reported.length || files.length) {
  const line = el('span', null, 'drmLine')
  if (reported.length) line.append(el('small', 'DRM reported', 'badge drm'), ' ')
  if (files.length) line.append('Ships ' + files.map(([kind, name]) => kind + ' (' + name + ')').join(', '))
  else line.append('on the GOG forum’s DRM list')
  if (reported.length) tip.push('', 'On the GOG forum’s DRM list:', ...reported.map(r => (r.kind === 'mention' ? '(Dishonorable mention) ' : '') + r.text))
  if (files.length) tip.push('', 'In GOG’s build, files from other stores or anti-cheat kits (a file doesn’t prove DRM):', ...files.map(([kind, name]) => kind + ': ' + name))
  text.append(line)
 }
 a.title = tip.filter((x, i) => x || i > 1).join('\n') + '\n\nOpen on GOG'
 a.setAttribute('aria-label', g.title + (meta ? ', ' + meta : '') + (g.issues?.length ? ', on the players’ list' : '') + (reported.length ? ', DRM reported' : '') + '. Open on GOG.')
 a.append(img, text); li.append(a)
 return li
}
// Each result's installer version on GOG (/versions: GOG's own product data), filled in after the results show
const SYSTEMS = [['windows', 'Windows'], ['mac', 'Mac'], ['linux', 'Linux']]
async function addVersions(query, ids) {
 if (!ids.length) return
 try {
  const response = await fetch('/versions?ids=' + ids.join(','), {signal: request.signal})
  if (!response.ok || shown !== query) return
  const found = (await response.json()).versions || {}
  for (const li of $('#results').children) {
   const v = found[li.dataset.id], line = li.querySelector('.version')
   if (!v || !line) continue
   const all = SYSTEMS.filter(([k]) => v[k]).map(([k, name]) => [name, v[k]])
   if (!all.length) continue
   const same = all.every(x => x[1] === all[0][1])
   // One version for every system: "Version 2.51"; else each by name: "Windows 2.51 · Mac 2.51_macOS"
   line.textContent = same ? 'Version ' + all[0][1] : all.map(x => x[0] + ' ' + x[1]).join(' · ')
   const a = li.querySelector('a')
   a.title = a.title.replace(/\n\nOpen on GOG$/, '\nVersion on GOG: ' + all.map(x => x[0] + ' ' + x[1]).join(', ') + '\n\nOpen on GOG')
  }
 } catch {}   // a missing version line is all that happens
}
// Where the DRM marks come from, under the results: the forum's list, and how far the build scan has got
function drmNote(results, s) {
 const note = $('#drmNote'); note.replaceChildren()
 const reported = results.filter(g => g.drm?.reported?.length).length, files = results.filter(g => g.drm?.files?.length).length
 if (!s || !(reported || files)) return
 if (reported) note.append(el('small', 'DRM reported', 'badge drm'), ' ' + reported + (reported === 1 ? ' result is' : ' results are') + ' on ', external(s.url, 'the GOG forum’s list of games with DRM ↗'), ', kept by a player' + (s.edited ? ' (edited ' + s.edited + ')' : '') + '. ')
 if (files) note.append(files + (files === 1 ? ' result ships' : ' results ship') + ' files from other stores or anti-cheat kits in GOG’s build; a file doesn’t prove DRM. ')
 note.append('Hover a result for details.')
}
function status(d) {
 if (d.error) return d.error
 if (!d.ready) return 'Searching GOG’s catalog directly while the daily copy loads' + (d.progress ? ' (' + d.progress + ')' : '') + '.'
 const when = d.updated ? new Date(d.updated).toLocaleString('en-GB', {timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short'}) + ' UTC' : ''
 return d.count.toLocaleString('en-US') + ' games and packs, copied from GOG’s catalog' + (when ? ' on ' + when : '') + '.'
}
async function search(query, push) {
 query = query.trim()
 if (query === shown) return
 shown = query
 const url = new URL(location.href)
 if (query) url.searchParams.set('q', query); else url.searchParams.delete('q')
 history[push ? 'pushState' : 'replaceState'](null, '', url)
 if (!query) { $('#resultsBlock').hidden = true; return }
 request?.abort(); request = new AbortController()
 $('#status').textContent = 'Searching…'
 try {
  const response = await fetch('/find?q=' + encodeURIComponent(query), {signal: request.signal})
  if (response.status === 429) throw Error('Too many searches in a row. Wait a moment and try again.')
  const d = await response.json()
  $('#status').textContent = status(d)
  if (d.error) throw Error(d.error)
  const results = d.results || []
  $('#resultsTitle').textContent = results.length ? (results.length === 24 ? 'Top 24 matches' : results.length + (results.length === 1 ? ' match' : ' matches')) + ' for “' + query + '”' : 'No GOG game matches “' + query + '”'
  $('#results').replaceChildren(...results.map(card))
  addVersions(query, results.map(g => g.id).slice(0, 24))
  dreamlistLine(query, results.length > 0)
  const flagged = results.filter(g => g.issues?.length).length, list = $('#playersNote')
  list.replaceChildren()
  if (flagged && d.players) list.append(el('small', 'Players’ list', 'badge warn'), ' ' + flagged + (flagged === 1 ? ' result is' : ' results are') + ' on the players’ list of GOG versions that fall short of other stores' + (d.players.updated ? ' (updated ' + d.players.updated + ')' : '') + '. Hover a result for details, or ', external(d.players.url, 'open the list ↗'), '.')
  drmNote(results, d.drm)
  $('#resultsBlock').hidden = false
 } catch (e) {
  if (e.name === 'AbortError') return
  shown = ''
  $('#status').textContent = e.message || 'Search failed. Try again.'
 }
}
$('#find').onsubmit = e => { e.preventDefault(); clearTimeout(timer); search($('#q').value, true) }
$('#q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => search($('#q').value, false), 300) }
function fromAddress() {
 const q = new URL(location.href).searchParams.get('q') || ''
 $('#q').value = q; shown = null; search(q, false)
}
window.onpopstate = fromAddress
// One game or a list: the list mode is /search/#list (where /check/ leads)
function mode(list, focus) {
 document.body.classList.toggle('listMode', list)
 for (const b of $('#mode').children) b.setAttribute('aria-pressed', String((b.dataset.mode === 'list') === list))
 if (focus) $(list ? '#list' : '#q').focus()
}
$('#mode').onclick = e => {
 const b = e.target.closest('button'); if (!b) return
 const list = b.dataset.mode === 'list', url = new URL(location.href)
 url.hash = list ? 'list' : ''
 history.replaceState(null, '', url.hash ? url : url.href.replace(/#$/, ''))
 mode(list, true)
}
window.onhashchange = () => mode(location.hash === '#list', false)
mode(location.hash === '#list', false)
fromAddress()
if (!$('#q').value) {
 if (location.hash !== '#list') $('#q').focus()
 fetch('/find?q=').then(r => r.json()).then(d => { if (!shown) $('#status').textContent = status(d) }).catch(() => {})
}

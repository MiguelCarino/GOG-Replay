"""DRM in GOG games, from two sources:

ForumDrm   the GOG forum's "DRM on GOG: list of singleplayer games with DRM", kept by a volunteer: each game with what
           is locked behind an account, Galaxy or an online check. Read once a week (one request), matched by title.
BuildScan  the names of the files in each game's current GOG build, from GOG's public build lists: files from other
           stores' or anti-cheat kits (steam_api64.dll, Easy Anti-Cheat…). A file's presence doesn't prove DRM: many
           builds carry steam_api.dll and never call it. Kept in builds.sqlite in the data folder; a slow, steady crawl
           (one request every 2 seconds), most-reviewed games first, each game checked again after 30 days.
Standard library only.
"""
import html, json, re, sqlite3, sys, threading, time, zlib
from datetime import datetime, timezone
from store import core, fetch_json, norm

FORUM = 'https://www.gog.com/forum/general/drm_on_gog_list_of_singleplayer_games_with_drm'
WEEK, HOUR = 7 * 24 * 3600, 3600
# Entries that name several games at once: the forum's title (as norm() makes it) and the titles it stands for
ALIASES = {'kingdom come deliverance 1 and 2': ['kingdom come deliverance', 'kingdom come deliverance 2'],
           'saintsrow': ['saints row the third remastered'],
           'doom i and 2 and hexen i and 2 kex version': ['doom doom 2', 'heretic hexen'],
           'cyberpunk phantom liberty': ['cyberpunk 2077'],      # an expansion: shown on the game
           'f e a r': ['f e a r platinum'],
           'dragons dogma': ['dragons dogma dark arisen'],
           'spellforce 3': ['spellforce 3 reforced'],
           'total war': ['total war three kingdoms']}


def post_text(page, n=0):
    """The plain text of the n-th post on a GOG forum page, one line per line."""
    parts = page.split('class="post_text_c"')
    if len(parts) <= n + 1:
        raise ValueError('no post')
    body = parts[n + 1].split('class="post_text_c"')[0]
    body = re.sub(r'<br\s*/?>|</(p|div|li)>', '\n', body, flags=re.I)
    text = html.unescape(re.sub(r'<[^>]+>', '', body))
    return [re.sub(r'\s+', ' ', l).strip() for l in text.split('\n')]


def entries(lines):
    """[(candidates, kind)] from the list's first post, candidates being (title, text) for each cut. A title can itself
    hold ' - ' ("The Witcher 3 - Wild Hunt - …"), so every cut before a separator is a candidate; matching keeps the
    longest that names a game."""
    out, kind = [], 'drm'
    for line in lines:
        line = line.lstrip('> ')
        low = line.lower().rstrip(':')
        if low.startswith('dishonorable mention'):
            kind = 'mention'; continue
        if low.startswith('fyi') or low.startswith('post edited'):
            break                                  # notes about things that aren't DRM, then the signature
        if not line or line == '.' or line.startswith('Unfortunately, this list'):
            continue
        cuts = [m for m in re.finditer(r'\s*[-–]\s|:\s', line)]   # "Title - text", "Title- text", "Title: text"
        # A line that goes on from the entry above: no cut, or a sentence before the first one
        if out and (not cuts or len(line[:cuts[0].start()].split()) > 6 or line[:4] in ('But ', 'Edit')):
            out[-1] = ([(t, x + ' ' + line) for t, x in out[-1][0]], out[-1][1])
            continue
        if cuts:
            # The text shown is the whole entry, title included: the list's own words ("Cyberpunk 2077 - Piggyback
            # Interactive Map - requires…")
            out.append(([(line[:m.start()].strip(' ,:'), line) for m in cuts], kind))
    return out


class ForumDrm:
    def __init__(self, opener, catalog):
        self.opener, self.catalog = opener, catalog
        self.by_key, self.count, self.matched, self.edited, self.fetched, self.error = {}, 0, 0, '', 0, ''

    def refresh(self):
        with self.opener(FORUM + '/post1', 30) as r:
            page = r.read(5_000_000).decode('utf-8', 'replace')
        found = entries(post_text(page))
        if len(found) < 15:                        # a changed page must not empty the list
            raise ValueError(f'only {len(found)} entries')
        keys = set(self.catalog.by_core) if self.catalog.items else set()
        by_key, matched = {}, 0
        for candidates, kind in found:
            # The longest candidate that is a GOG game (by title without edition words) wins; an alias can name several
            best = []
            for title, text in candidates:
                names = ALIASES.get(norm(title), [norm(title)])
                hits = [n for n in names if not keys or core(n) in keys]
                if hits and (not best or len(title) > len(best[0])):
                    best = (title, text, hits)
            if best:
                for n in best[2]:
                    by_key.setdefault(core(n), []).append(dict(text=best[1][:600], kind=kind))
                matched += 1
        m = re.search(r'Post edited ([A-Z][a-z]+ \d{1,2}, \d{4})', page)
        self.by_key, self.count, self.matched = by_key, len(found), matched
        self.edited = m[1] if m else ''
        self.fetched, self.error = time.time(), ''

    def reported(self, key):
        return self.by_key.get(core(key), [])

    def loop(self):
        while not self.catalog.items:              # titles are matched against the catalog
            time.sleep(30)
        while True:
            try:
                self.refresh()
                wait = WEEK
            except Exception as e:
                self.error, wait = type(e).__name__, 6 * HOUR
            time.sleep(wait)

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name='forum-drm').start()

    def status(self):
        return dict(entries=self.count, matched=self.matched, edited=self.edited, url=FORUM)


# Files that come from another store's or an anti-cheat kit, by name (paths lower-cased, '/' separators)
FILES = [('Steam API', r'(^|/)(steam_api(64)?\.dll|libsteam_api\.(so|dylib))$'),
         ('Steam client', r'(^|/)steamclient(64)?\.dll$'),
         ('Epic Online Services', r'(^|/)eossdk-(win32|win64|mac|linux)[^/]*$'),
         ('Easy Anti-Cheat', r'(^|/)easyanticheat[^/]*$'),
         ('BattlEye', r'(^|/)(beservice(_x64)?\.exe|battleye/)'),
         ('Ubisoft Connect', r'(^|/)(uplay_r[12]_loader(64)?\.dll|upc_r[12]_loader(64)?\.dll)$'),
         ('SecuROM', r'securom'),
         ('Denuvo', r'denuvo')]
BUILDS = 'https://content-system.gog.com/products/{}/os/windows/builds?generation=2'
V1 = 'https://cdn.gog.com/content-system/v1/manifests/{}/windows/{}/{}'
V2 = 'https://cdn.gog.com/content-system/v2/meta/{}/{}/{}'
ENGLISH = {'en-US', 'en', 'English', 'Neutral', '*'}
PACE, AGAIN = 2.0, 30 * 24 * 3600


def found_in(paths):
    """[[label, file]] for the first file that matches each kind: its name, or folder and name when the folder is what
    matched (securom\\FEARMP.exe). Paths as GOG lists them; matched lower-cased with '/' separators."""
    out = []
    for label, pattern in FILES:
        for path in paths:
            low = path.lower().replace('\\', '/').rstrip('/')
            if re.search(pattern, low):
                parts = path.replace('\\', '/').rstrip('/').split('/')
                name = parts[-1] if re.search(pattern, parts[-1].lower()) or len(parts) < 2 else '\\'.join(parts[-2:])
                out.append([label, name])
                break
    return out


class BuildScan:
    def __init__(self, opener, catalog, path):
        self.opener, self.catalog = opener, catalog
        self.db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.lock = threading.Lock()
        with self.lock:
            self.db.execute('PRAGMA journal_mode=WAL')
            self.db.executescript("""
CREATE TABLE IF NOT EXISTS scans(id TEXT PRIMARY KEY, build TEXT, version TEXT, published TEXT, checked TEXT,
    found TEXT, files INTEGER);
CREATE TABLE IF NOT EXISTS packs(id TEXT PRIMARY KEY, includes TEXT, checked TEXT);""")
            self.found = {i: json.loads(f) for i, f in self.db.execute('SELECT id, found FROM scans')}
            self.packs = {i: json.loads(inc) for i, inc in self.db.execute('SELECT id, includes FROM packs')}
        self.requests, self.progress, self.error = 0, '', ''

    def get(self, url, packed=False):
        """GOG's JSON, zlib-packed for build data."""
        self.requests += 1
        time.sleep(PACE)
        if not packed:
            return fetch_json(self.opener, url, 30)
        with self.opener(url, 30) as r:
            body = r.read(200_000_000)
        try:
            body = zlib.decompress(body)
        except zlib.error:
            pass
        return json.loads(body)

    def scan(self, pid):
        """The current public Windows build of one product: its English (or language-free) files, checked by name."""
        items = [b for b in self.get(BUILDS.format(pid)).get('items') or [] if not b.get('branch') and b.get('public', True)]
        now = datetime.now(timezone.utc).isoformat(timespec='seconds')
        if not items:
            row = (pid, '', '', '', now, '[]', 0)
        else:
            b = items[0]
            build = str(b.get('build_id') or b.get('legacy_build_id') or '')
            with self.lock:
                old = self.db.execute('SELECT build FROM scans WHERE id=?', (pid,)).fetchone()
            if old and old[0] == build:
                with self.lock:
                    self.db.execute('UPDATE scans SET checked=? WHERE id=?', (now, pid))
                return
            meta, paths = self.get(b['link'], packed=True), []
            if b.get('generation') == 1:
                depots = [d for d in (meta.get('product') or {}).get('depots') or [] if d.get('manifest')
                          and pid in (d.get('gameIDs') or [pid]) and ENGLISH & set(d.get('languages') or ['*'])]
                for d in depots[:4]:
                    m = self.get(V1.format(pid, b.get('legacy_build_id'), d['manifest']))
                    paths += [f.get('path', '') for f in (m.get('depot') or {}).get('files') or []]
            else:
                depots = [d for d in meta.get('depots') or [] if d.get('manifest')
                          and str(d.get('productId')) == pid and ENGLISH & set(d.get('languages') or ['*'])]
                for d in depots[:4]:
                    h = d['manifest']
                    m = self.get(V2.format(h[:2], h[2:4], h), packed=True)
                    paths += [f.get('path', '') for f in (m.get('depot') or {}).get('items') or [] if f.get('type') == 'DepotFile']
            row = (pid, build, str(b.get('version_name') or '')[:120], str(b.get('date_published') or '')[:10], now,
                   json.dumps(found_in(paths)), len(paths))
        with self.lock:
            self.db.execute('INSERT OR REPLACE INTO scans VALUES (?,?,?,?,?,?,?)', row)
            self.found[pid] = json.loads(row[5])

    def includes(self, pack):
        """The products a pack holds, from GOG's v2 data."""
        links = self.get('https://api.gog.com/v2/games/' + pack).get('_links', {}).get('includesGames') or []
        ids = [m[1] for l in links if (m := re.search(r'/games/([0-9]{1,16})', l.get('href') or ''))][:20]
        with self.lock:
            self.db.execute('INSERT OR REPLACE INTO packs VALUES (?,?,?)',
                            (pack, json.dumps(ids), datetime.now(timezone.utc).isoformat(timespec='seconds')))
            self.packs[pack] = ids
        return ids

    def files(self, item):
        """What a catalog product's build carries: its own scan, or for a pack the scans of the games it holds.
        None until scanned."""
        if item.get('type') == 'pack':
            inside = [self.found[i] for i in self.packs.get(item['id'], []) if i in self.found]
            if not inside:
                return None
            seen = {}
            for f in inside:
                for label, name in f:
                    seen.setdefault(label, name)
            return [[l, n] for l, n in seen.items()]
        return self.found.get(item['id'])

    def todo(self):
        """Products to scan: never scanned first, then the oldest checks; most-reviewed first."""
        with self.lock:
            checked = dict(self.db.execute('SELECT id, checked FROM scans'))
            packs = dict(self.db.execute('SELECT id, checked FROM packs'))
        cutoff = datetime.fromtimestamp(time.time() - AGAIN, timezone.utc).isoformat(timespec='seconds')
        items = sorted(self.catalog.items, key=lambda it: -it.get('reviews', 0))
        fresh = [it for it in items if (packs if it['type'] == 'pack' else checked).get(it['id']) is None]
        stale = [it for it in items if (c := (packs if it['type'] == 'pack' else checked).get(it['id'])) and c < cutoff]
        return fresh + stale

    def loop(self):
        while not self.catalog.items:
            time.sleep(60)
        time.sleep(15 * 60)                        # after the copy and the Stats extras
        while True:
            queue = self.todo()
            for n, it in enumerate(queue):
                self.progress = f'{n} of {len(queue)}'
                try:
                    if it['type'] == 'pack':
                        for pid in self.includes(it['id']):
                            if pid not in self.found:
                                self.scan(pid)
                    else:
                        self.scan(it['id'])
                    self.error = ''
                except Exception as e:             # one product's odd answer must not stop the crawl
                    self.error = type(e).__name__
                    print(f'builds: {it["id"]}: {type(e).__name__}: {e}', file=sys.stderr, flush=True)
                    time.sleep(30)
            self.progress = ''
            print(f'builds: {len(queue)} products checked, {self.requests} requests so far', file=sys.stderr, flush=True)
            time.sleep(HOUR)

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name='build-scan').start()

    def status(self):
        with self.lock:
            scanned = self.db.execute("SELECT count(*), sum(found != '[]') FROM scans").fetchone()
        return dict(scanned=scanned[0], withFiles=scanned[1] or 0, progress=self.progress)

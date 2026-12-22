"""A copy of GOG's store catalog (games and packs), refreshed daily, and title search over it.

The copy comes from the catalog API GOG's own store pages use (catalog.gog.com/v1/catalog), read page by
page with the server's capped opener, so it counts against the same limit on requests to GOG. Until the
first copy is complete, search asks the catalog API directly. Standard library only.
"""
import json, math, re, threading, time, unicodedata
from datetime import datetime, timezone
from urllib.parse import urlencode

API = 'https://catalog.gog.com/v1/catalog?'
BASE = dict(productType='in:game,pack', countryCode='US', locale='en-US', currencyCode='USD')
DAY, RETRY = 24 * 3600, 3600


# Two letters or more only: a lone V or X is too often a letter (X-COM, V-Rally)
ROMAN = {'ii': '2', 'iii': '3', 'iv': '4', 'vi': '6', 'vii': '7', 'viii': '8', 'ix': '9'}


def norm(text):
    """Lower case, accents, apostrophes and ™®© gone, '&' as 'and', Roman numerals II to IX as digits, a leading
    'the' dropped, anything else not a letter or digit a single space: "The Baldur's Gate II" -> "baldurs gate 2"."""
    text = unicodedata.normalize('NFKD', re.sub("[™®©'’`]", '', text or ''))   # before NFKD, which turns ™ into TM
    text = ''.join(ch for ch in text if not unicodedata.combining(ch)).lower().replace('&', ' and ')
    words = re.sub(r'[\W_]+', ' ', text).split()
    words = [ROMAN.get(w, w) for w in words]
    return ' '.join(words[1:] if len(words) > 1 and words[0] == 'the' else words)


# Words that name an edition, not a different game: "Fallout: New Vegas" on Steam is "Fallout: New Vegas Ultimate
# Edition" on GOG. Only stripped from the end of a title, so "Game of Thrones" keeps its words.
EDITION = set("""edition editions enhanced definitive complete ultimate gold goty game of the year remastered remaster
    deluxe directors director cut collection collectors anniversary special classic hd redux digital standard premium
    and soundtrack ost bundle pack complete""".split())


def core(key):
    """A normalised title without its trailing edition words: 'witcher 3 wild hunt goty edition' -> 'witcher 3 wild hunt'."""
    words = key.split()
    while len(words) > 1 and words[-1] in EDITION:
        words.pop()
    return ' '.join(words)


def item(p):
    """The fields the site shows, from one catalog product."""
    images = [p.get('coverVertical') or '', p.get('coverHorizontal') or '']
    link = p.get('storeLink') or ''
    return dict(id=str(p.get('id', '')), title=p.get('title') or '', slug=p.get('slug') or '',
                url=link if link.startswith('https://www.gog.com/') else '',
                cover=next((i for i in images if i.startswith('https://images.gog-statics.com/')), ''),
                release=(p.get('releaseDate') or '').replace('.', '-')[:10],
                developers=(p.get('developers') or [])[:2], publishers=(p.get('publishers') or [])[:2],
                genres=[g.get('name') for g in (p.get('genres') or [])[:3] if g.get('name')],
                os=p.get('operatingSystems') or [],
                type=p.get('productType') or 'game', state=p.get('productState') or '',
                reviews=int(p.get('reviewsCount') or 0), rating=int(p.get('reviewsRating') or 0))


class Catalog:
    def __init__(self, opener):
        self.opener = opener          # opener(url, timeout) -> context manager with the response
        self.items, self.updated, self.progress, self.error = [], 0, '', ''

    def page(self, n, **extra):
        with self.opener(API + urlencode({**BASE, 'limit': 48, 'page': n, 'order': 'asc:title', **extra}), 20) as r:
            return json.load(r)

    def refresh(self):
        first = self.page(1)
        pages, found = int(first.get('pages') or 1), list(first.get('products') or [])
        for n in range(2, pages + 1):
            self.progress = f'{n - 1} of {pages} pages'
            found += self.page(n).get('products') or []
            time.sleep(0.25)          # gentle: about a minute for the whole catalog
        items = {}
        for p in found:
            it = item(p)
            if it['id'] and it['title'] and it['url']:
                it['key'] = norm(it['title'])
                items[it['id']] = it
        if len(items) < 1000:         # a broken answer must not replace a good copy
            raise ValueError(f'only {len(items)} products')
        self.index(list(items.values()))
        self.updated, self.progress, self.error = time.time(), '', ''

    def index(self, items):
        """Lookups for matching lists: by title without edition words, and by word."""
        by_core, by_word = {}, {}
        for it in items:
            by_core.setdefault(core(it['key']), []).append(it)
            for w in set(it['key'].split()):
                by_word.setdefault(w, []).append(it)
        self.by_core, self.by_word, self.items = by_core, by_word, items

    def loop(self):
        while True:
            try:
                self.refresh()
                wait = DAY
            except Exception as e:    # keep the old copy and try again later
                self.error, wait = type(e).__name__, RETRY
            time.sleep(wait)

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name='catalog').start()

    @staticmethod
    def rank(it, q, words):
        k = it['key']
        if k == q: s = 1000
        elif k.startswith(q + ' ') or k.startswith(q): s = 800
        elif f' {q}' in f' {k}': s = 600
        elif all(w in k for w in words):
            tokens = k.split()
            s = 450 if all(any(t.startswith(w) for t in tokens) for w in words) else 400
        elif q.replace(' ', '') in k.replace(' ', ''): s = 300
        else: return None
        if 'demo' in k.split() and 'demo' not in words: s -= 150
        if it['type'] == 'pack' and 'bundle' not in words and 'pack' not in words: s -= 40
        # Shorter titles first, then what more people reviewed on GOG (the main game over its extras)
        return s - len(k) * 0.5 + min(120, 30 * math.log10(1 + it.get('reviews', 0)))

    def search(self, query, limit=24):
        q = norm(query)
        if not q:
            return []
        words = q.split()
        items = self.items
        if not items:                 # no copy yet: ask GOG's catalog, which also matches tags, then rank by title
            items = [dict(item(p), key=norm(p.get('title'))) for p in
                     self.page(1, query='like:' + query[:100], order='desc:score').get('products') or []]
        scored = [(s, it) for it in items if (s := self.rank(it, q, words)) is not None]
        scored.sort(key=lambda x: (-x[0], x[1]['title']))
        return [{k: v for k, v in it.items() if k != 'key'} for _, it in scored[:limit]]

    @staticmethod
    def best(found):
        """Of several products with the same title, the one most people reviewed, a full game before a demo."""
        return max(found, key=lambda it: ('demo' not in it['key'].split(), it.get('reviews', 0), -len(it['key'])))

    def match(self, title):
        """One title from someone's list: ('match', product) when GOG sells that game (any edition),
        ('possible', product) when a GOG title only resembles it, ('none', None) when nothing does."""
        q = norm(title)
        if not q:
            return 'none', None
        found = self.by_core.get(core(q))
        if found:
            return 'match', self.best(found)
        words = q.split()
        # Candidates share a word with the title; one of three letters or more when there is one
        pool = [w for w in words if len(w) >= 3] or words
        seen, candidates = set(), []
        for w in pool:
            for it in self.by_word.get(w, ()):
                if it['id'] not in seen:
                    seen.add(it['id']); candidates.append(it)
        scored = [(s, it) for it in candidates if (s := self.rank(it, q, words)) is not None and s >= 300]
        if not scored:
            return 'none', None
        return 'possible', max(scored, key=lambda x: x[0])[1]

    def status(self):
        return dict(ready=bool(self.items), count=len(self.items), progress=self.progress,
                    updated=datetime.fromtimestamp(self.updated, timezone.utc).isoformat(timespec='minutes') if self.updated else '')


# Company suffixes left out when grouping names: "Ubisoft" and "Ubisoft Entertainment SA" are one publisher
SUFFIX = {'inc', 'ltd', 'llc', 'gmbh', 'co', 'corp', 'corporation', 'limited', 'sa', 's', 'a', 'srl', 'ab', 'oy',
          'bv', 'b', 'v', 'pty', 'kk', 'sp', 'z', 'o', 'r', 'l', 'as', 'ag', 'plc', 'lp', 'entertainment', 'interactive',
          'games', 'studios', 'studio', 'software', 'productions', 'publishing', 'digital', 'the'}


def company(name):
    words = re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFKD', name.lower())).split()
    kept = [w for w in words if w not in SUFFIX]
    return ' '.join(kept or words)


def stats(items, issues, minimum=3):
    """Figures for the Stats page: one entry per game (editions and packs of a game count once), then each
    developer and publisher with at least `minimum` released games. `issues(key)` gives a game's players' list issues."""
    best = {}
    for it in items:
        if it.get('state') in ('coming-soon', 'preorder') or 'demo' in it['key'].split():
            continue
        c = core(it['key'])
        old = best.get(c)
        if not old or (it['type'] == 'game', it['reviews']) > (old['type'] == 'game', old['reviews']):
            best[c] = it
    games = list(best.values())
    rated = [g for g in games if g['rating'] and g['reviews']]
    mean = sum(g['rating'] * g['reviews'] for g in rated) / max(1, sum(g['reviews'] for g in rated))
    flags = {g['id']: [i['kind'] for i in issues(g['key'])] for g in games}

    def groups(field):
        found = {}
        for g in games:
            for name in dict.fromkeys(company(n) for n in g.get(field) or [] if n.strip()):
                found.setdefault(name, []).append(g)
        names = {}
        for g in games:
            for n in g.get(field) or []:
                names.setdefault(company(n), {}).setdefault(n.strip(), 0)
                names[company(n)][n.strip()] += 1
        out = []
        for key, gs in found.items():
            if len(gs) < minimum:
                continue
            r = [g for g in gs if g['rating'] and g['reviews']]
            reviews = sum(g['reviews'] for g in r)
            top = max(gs, key=lambda g: g['reviews'])
            out.append(dict(
                name=max(names[key].items(), key=lambda kv: kv[1])[0], games=len(gs), rated=len(r), reviews=reviews,
                rating=round(sum(g['rating'] * g['reviews'] for g in r) / reviews / 10, 2) if reviews else None,
                # Weighted towards the catalog's average until a company has many reviews, so a few
                # five-star reviews don't top the list
                score=round((sum(g['rating'] * g['reviews'] for g in r) + mean * 500) / (reviews + 500) / 10, 3),
                flagged=sum(bool(flags[g['id']]) for g in gs),
                linux=sum('linux' in g['os'] for g in gs), mac=sum('osx' in g['os'] for g in gs),
                top=dict(title=top['title'], url=top['url'])))
        return out

    flagged = [g for g in games if flags[g['id']]]
    top = sorted((g for g in rated if g['reviews'] >= 1000), key=lambda g: (-g['rating'], -g['reviews']))[:10]
    return dict(
        games=len(games), rated=len(rated), rating=round(mean / 10, 2), flagged=len(flagged),
        linux=sum('linux' in g['os'] for g in games), mac=sum('osx' in g['os'] for g in games),
        developers=len({company(n) for g in games for n in g.get('developers') or []}),
        publishers=len({company(n) for g in games for n in g.get('publishers') or []}),
        minimum=minimum, byDeveloper=groups('developers'), byPublisher=groups('publishers'),
        topGames=[dict(title=g['title'], url=g['url'], cover=g['cover'], rating=g['rating'] / 10, reviews=g['reviews'],
                       year=g['release'][:4], developer=(g['developers'] or [''])[0], issues=flags[g['id']]) for g in top])


SHEET = 'https://docs.google.com/spreadsheets/d/14haGnU2kcY6wV6ssBeyW6_mMk6kkVqZX-QvMKlgXGu0'
# The spreadsheet's columns, and how the site names them
KINDS = {'Missing Updates': 'Missing updates', 'Missing Languages': 'Missing languages',
         'Missing Free DLC': 'Missing free DLC', 'Missing Paid DLC': 'Missing paid DLC',
         'Missing Features': 'Missing features', 'Missing Soundtrack': 'Missing soundtrack', 'Other': 'Other',
         'Missing Builds': 'Missing Linux or Mac build', 'Region Locking': 'Region locking'}


class PlayersList:
    """The players' public spreadsheet of games whose GOG versions fall short of other stores, copied daily as CSV.
    A game matches by its normalised title, or by that title without edition words."""

    def __init__(self, opener):
        self.opener = opener
        self.by_key, self.by_core, self.count, self.updated, self.fetched, self.error = {}, {}, 0, '', 0, ''

    def refresh(self):
        import csv, io
        with self.opener(SHEET + '/export?format=csv&gid=0', 30) as r:
            rows = list(csv.reader(io.StringIO(r.read(5_000_000).decode('utf-8', 'replace'))))
        updated = ''
        for i, row in enumerate(rows[:10]):          # the Stats block: "Last update:" with its date below
            for j, cell in enumerate(row):
                if cell.strip().lower().startswith('last update') and i + 1 < len(rows) and j < len(rows[i + 1]):
                    updated = rows[i + 1][j].strip()
        head = next(i for i, row in enumerate(rows) if row and row[0].strip() == 'Title')
        cols = {name: rows[head].index(name) for name in KINDS if name in rows[head]}
        by_key, by_core = {}, {}
        for row in rows[head + 1:]:
            title = row[0].strip() if row else ''
            if not title:
                continue
            issues = [dict(kind=KINDS[name], text=row[c].strip()[:300])
                      for name, c in cols.items() if c < len(row) and row[c].strip()]
            if not issues:
                continue
            key = norm(title)
            by_key[key] = issues
            by_core.setdefault(core(key), issues)
        if len(by_key) < 200:                          # a broken answer must not replace a good copy
            raise ValueError(f'only {len(by_key)} games')
        self.by_key, self.by_core, self.count, self.updated = by_key, by_core, len(by_key), updated
        self.fetched, self.error = time.time(), ''

    def issues(self, key):
        return self.by_key.get(key) or self.by_core.get(core(key)) or []

    def loop(self):
        while True:
            try:
                self.refresh()
                wait = DAY
            except Exception as e:
                self.error, wait = type(e).__name__, RETRY
            time.sleep(wait)

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name='players-list').start()

    def status(self):
        return dict(count=self.count, updated=self.updated, url=SHEET + '/edit?gid=0#gid=0')

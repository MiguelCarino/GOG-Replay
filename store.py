"""A copy of GOG's store catalog (games and packs), refreshed daily, title search over it, and the Stats page's figures.

The copy comes from the catalog API GOG's own store pages use (catalog.gog.com/v1/catalog), read page by
page with the server's capped opener, so it counts against the same limit on requests to GOG. Until the
first copy is complete, search asks the catalog API directly. Standard library only.
"""
import gzip, json, math, re, statistics, sys, threading, time, unicodedata
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlencode

API = 'https://catalog.gog.com/v1/catalog?'
BASE = dict(productType='in:game,pack', countryCode='US', locale='en-US', currencyCode='USD')
TYPES = ('in:game', 'in:pack')   # copied apart, so each stays under GOG's window of 10,000 results per order
LIMIT, WINDOW = 100, 100          # products a page (GOG accepts up to 140) and pages per order (page 101 answers 400)
DAY, RETRY = 24 * 3600, 3600


def fetch_json(opener, url, timeout=20):
    """GET a JSON body through the capped opener, gzip-compressed when the server agrees."""
    with opener(url, timeout, {'Accept-Encoding': 'gzip'}) as r:
        body = r.read(60_000_000)
        if (r.headers.get('Content-Encoding') or '').lower() == 'gzip':
            body = gzip.decompress(body)
    return json.loads(body)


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


# Compact letters for the Stats page: Galaxy features, and tags or age ratings that mark a product
FEAT = {'single': 's', 'multi': 'm', 'coop': 'c', 'achievements': 'a', 'leaderboards': 'l',
        'controller_support': 'p', 'cloud_saves': 'v', 'overlay': 'o', 'galaxy_multiplayer': 'g'}
FLAG = {'Only On GOG': 'O', 'Good Old Game': 'G', 'Free Game': 'F', 'Demo': 'D', 'NSFW': 'N'}


def cents(money):
    try:
        return round(float((money or {}).get('amount')) * 100)
    except (TypeError, ValueError):
        return None


def extra(p):
    """The fields only the Stats page uses, kept apart under item()['x'] so Search's answers don't carry them."""
    pr = p.get('price') or {}
    ages = {r.get('name'): r.get('ageRating') for r in p.get('ratings') or [] if isinstance(r, dict)}
    tags = [t.get('name') for t in p.get('tags') or [] if isinstance(t, dict) and t.get('name')]
    flags = ''.join(f for name, f in FLAG.items() if name in tags) + ('A' if ages.get('gogRating') == '18' else '')
    base, final = (cents(pr.get('baseMoney')), cents(pr.get('finalMoney'))) if pr else (None, None)
    if base is None or final is None:   # a price is both, or none (coming soon)
        base = final = None
    added = (p.get('storeReleaseDate') or '').replace('.', '-')[:10]
    try:                              # a real date, or none: one '2025-02-30' must not break every figure
        added = date.fromisoformat(added).isoformat() if re.fullmatch(r'\d{4}-\d\d-\d\d', added) else ''
    except ValueError:
        added = ''
    x = dict(added=added, base=base, final=final,
                feat=''.join(FEAT[f['slug']] for f in p.get('features') or [] if isinstance(f, dict) and f.get('slug') in FEAT),
                flags=flags, tags=tuple(sys.intern(t) for t in tags),
                pegi=int(ages['pegiRating']) if str(ages.get('pegiRating') or '').isdigit() else 0,
                esrb=int(ages['esrbRating']) if str(ages.get('esrbRating') or '').isdigit() else 0)
    # Every credited company, for the Stats page's counts, when there are more than the two item() keeps
    for key, field in (('devs', 'developers'), ('pubs', 'publishers')):
        names = [n for n in p.get(field) or [] if isinstance(n, str)]
        if len(names) > 2:
            x[key] = tuple(names)
    return x


def credits(g, field):
    """All the developers (or publishers) of a folded game: the full list when item() cut it to two."""
    return g.get('devs' if field == 'developers' else 'pubs') or g.get(field) or []


def item(p):
    """The fields the site shows, from one catalog product, and under 'x' those only the Stats page uses."""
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
                reviews=int(p.get('reviewsCount') or 0), rating=int(p.get('reviewsRating') or 0), x=extra(p))


def public(it):
    """An item as Search and Check send it: without the lookup key and the Stats-only fields."""
    return {k: v for k, v in it.items() if k not in ('key', 'x')}


OLD_IDS = (1207658000, 1207670000)   # GOG's sequential product ids, 2008 to early 2015 (plus the launch ids under 100)


def redate(items):
    """storeReleaseDate is the date a product was last listed. Old ids run in order, so a product cannot have arrived
    later than the earliest store date of any product with a higher old id. Use that bound when the product has no
    store date, or when its own date is more than 365 days later. Sets x['added'] in place, and x['redated'] to the
    date GOG gives ('none' when it gives none). Returns (re-dated products, undated products given a date)."""
    def old(it):
        n = int(it['id']) if it['id'].isdigit() else 0
        return OLD_IDS[0] < n < OLD_IDS[1] or 0 < n < 100
    m, fixed, filled = '', 0, 0
    for it in sorted((it for it in items if old(it)), key=lambda it: -int(it['id'])):
        x = it['x']
        a = x['added']
        if m and (not a or a > (date.fromisoformat(m) + timedelta(days=365)).isoformat()):
            x['redated'] = a or 'none'
            x['added'] = m
            fixed += bool(a); filled += not a
        if a:
            m = min(m, a) if m else a
    return fixed, filled


class Catalog:
    def __init__(self, opener):
        self.opener = opener          # opener(url, timeout, headers=None) -> context manager with the response
        self.items, self.updated, self.progress, self.error = [], 0, '', ''
        self.languages, self.total, self.requests = {}, 0, 0
        self.every = DAY              # time between copies (the server sets it from GOG_REPLAY_COPY_HOURS)
        self.listeners = []           # called with the items after each complete copy (the price history)

    def page(self, n, **extra):
        self.requests += 1
        return fetch_json(self.opener, API + urlencode({**BASE, 'limit': LIMIT, 'page': n, 'order': 'asc:title', **extra}))

    def copy(self, kind):
        """Every product of one type: title order, then from the other end when GOG's window of 100 pages
        can't hold them all, until the two halves meet. Returns (products, productCount, first page)."""
        first = self.page(1, productType=kind)
        count, pages = int(first.get('productCount') or 0), int(first.get('pages') or 1)
        if count > 2 * (WINDOW - 1) * LIMIT:
            raise ValueError(f'{count} products of {kind}: more than two windows')
        found = {}
        def add(products):
            met = False
            for p in products:
                pid = str(p.get('id') or '')
                met |= pid in found
                if pid:
                    found.setdefault(pid, p)
            return met
        add(first.get('products') or [])
        for n in range(2, min(pages, WINDOW) + 1):
            self.progress = f'{kind[3:]}s: {n - 1} of {pages} pages'
            time.sleep(0.25)          # gentle: under a minute for the whole catalog
            add(self.page(n, productType=kind).get('products') or [])
        if count > (WINDOW - 1) * LIMIT:
            for n in range(1, WINDOW + 1):
                time.sleep(0.25)
                products = self.page(n, productType=kind, order='desc:title').get('products') or []
                if add(products) or not products or len(found) >= count:
                    break
        return list(found.values()), count, first

    def refresh(self):
        self.requests, found, total, languages = 0, {}, 0, {}
        for kind in TYPES:
            products, count, first = self.copy(kind)
            for p in products:
                found.setdefault(str(p.get('id')), p)
            total += count
            languages = languages or {l['slug']: l.get('name') or l['slug'] for l in
                                      (first.get('filters') or {}).get('languages') or [] if isinstance(l, dict) and l.get('slug')}
        items = {}
        for p in found.values():
            it = item(p)
            if it['id'] and it['title'] and it['url']:
                it['key'] = norm(it['title'])
                items[it['id']] = it
        if len(items) < 1000:         # a broken answer must not replace a good copy
            raise ValueError(f'only {len(items)} products')
        if len(found) < 0.98 * total:
            raise ValueError(f'{len(found)} of {total} products')
        self.redated = redate(list(items.values()))
        self.languages, self.total = languages, total
        self.index(list(items.values()))
        self.updated, self.progress, self.error = time.time(), '', ''
        print(f'catalog: {len(items)} products in {self.requests} requests', file=sys.stderr, flush=True)
        for listener in self.listeners:
            try:
                listener(self.items)
            except Exception as e:    # a listener's failure must not cost the copy
                print(f'catalog listener: {type(e).__name__}: {e}', file=sys.stderr, flush=True)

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
                wait = self.every
            except Exception as e:    # keep the old copy and try again later
                self.error, wait = type(e).__name__, RETRY
            time.sleep(wait)

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name='catalog').start()

    def asof(self):
        """The copy's date (UTC)."""
        return datetime.fromtimestamp(self.updated, timezone.utc).date().isoformat() if self.updated else ''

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
                     self.page(1, query='like:' + query[:100], order='desc:score', limit=48).get('products') or []]
        scored = [(s, it) for it in items if (s := self.rank(it, q, words)) is not None]
        scored.sort(key=lambda x: (-x[0], x[1]['title']))
        return [public(it) for _, it in scored[:limit]]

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


# Countries whose catalog size the Stats page compares with the US, and those whose prices it samples
COUNTRIES = 'GB DE AT FR PL UA TR RU BY CN JP KR IN ID AU BR AR MX CA ZA SA'.split()
PRICED = 'GB DE PL TR CN BR AR MX'.split()
DREAMLIST = 'https://wishlist.gog.com/api/global_wishlist/sections/'
WISHED = 'https://gamesdb.gog.com/wishlist/wishlisted_games?limit=50&page=1'


class Extras:
    """Figures from GOG beyond the catalog copy, each block on its own: a block that fails keeps its last value,
    or stays missing, and the Stats page leaves it out. Raw compact results only; stats() crosses them with the games.
    Daily: DLC count, bestsellers, Dreamlist totals and top, Dreamlist success stories (5 requests).
    Weekly: products per language (30), per country (21), and bestseller prices in 8 countries (8)."""
    PAUSE, WAIT = 1, 600              # seconds between requests; after the first catalog copy (each restart reruns it)

    def __init__(self, opener, catalog):
        self.opener, self.catalog = opener, catalog
        self.data, self.dates, self.done, self.tried, self.updated, self.error = {}, {}, {}, {}, 0, {}
        self.blocks = [('dlc', DAY, self.dlc), ('bestsellers', DAY, self.bestsellers), ('dreamlist', DAY, self.dreamlist),
                       ('granted', DAY, self.granted), ('languages', 7 * DAY, self.languages),
                       ('countries', 7 * DAY, self.countries), ('prices', 7 * DAY, self.prices)]

    def get(self, url):
        try:
            return fetch_json(self.opener, url)
        finally:
            time.sleep(self.PAUSE)

    def page(self, **query):
        data = self.get(API + urlencode({**BASE, 'limit': 1, 'page': 1, **query}))
        if not isinstance(data, dict):
            raise ValueError('not a catalog answer')
        return data

    def count(self, **query):
        n = self.page(**query).get('productCount')
        if not isinstance(n, int) or isinstance(n, bool) or n < 0:
            raise ValueError('no productCount')
        return n

    def dlc(self):                    # E2
        return self.count(productType='in:dlc')

    def bestsellers(self):            # E5: product ids in GOG's own bestselling order
        ids = [str(p['id']) for p in self.page(order='desc:bestselling', limit=100).get('products') or [] if p.get('id')]
        if len(ids) < 50:
            raise ValueError('short list')
        return ids

    def dreamlist(self):              # E6: totals, and the most wanted games not on GOG
        stats = {i.get('slug'): int(i.get('value')) for i in self.get(DREAMLIST + 'stats').get('items') or []
                 if isinstance(i, dict) and str(i.get('value', '')).isdigit()}
        top = []
        for g in self.get(WISHED).get('items') or []:
            w = g.get('global_wishlist') or {}
            if w.get('is_released') is not False or not isinstance(w.get('votes_count'), int):
                continue
            title = g.get('title')
            title = title.get('en-US') or title.get('*') if isinstance(title, dict) else title
            if not isinstance(title, str) or not title.strip():
                continue
            year = str(g.get('first_release_date') or '')[:4]
            pub = next((p.get('name') for p in g.get('publishers') or [] if isinstance(p, dict) and p.get('name')), '')
            top.append([title.strip(), w['votes_count'], int(year) if year.isdigit() else None, pub])
        top.sort(key=lambda r: -r[1])
        if 'total-upvotes' not in stats or len(top) < 5:
            raise ValueError('no Dreamlist figures')
        # Publishers people want most: upvotes summed over every unreleased game of the page (GOG's top 50)
        by_pub = defaultdict(lambda: [0, 0])
        for _, votes, _, pub in top:
            if pub:
                by_pub[pub][0] += votes; by_pub[pub][1] += 1
        pubs = sorted(([p, v, k] for p, (v, k) in by_pub.items()), key=lambda r: -r[1])[:5]
        return dict(upvotes=stats['total-upvotes'], voters=stats.get('total-voters'), released=stats.get('released-games'),
                    toVote=stats.get('games-to-revive'), top=top[:20], pubs=pubs, of=len(top))

    def granted(self):                # E6b: Dreamlist wishes GOG granted
        out = [[i['title'], i.get('votes_count') if isinstance(i.get('votes_count'), int) else None]
               for i in self.get(DREAMLIST + 'success_stories').get('items') or []
               if isinstance(i, dict) and isinstance(i.get('title'), str) and i['title'].strip()]
        if not out:
            raise ValueError('no success stories')
        return out

    def languages(self):              # E3: games and packs per language, from GOG's own filter
        slugs = list(self.catalog.languages)
        out = [[slug, self.count(languages='in:' + slug)] for slug in slugs]
        if len(out) < 10:
            raise ValueError('few languages')
        return sorted(out, key=lambda r: -r[1])

    def each(self, countries, read):
        """read(cc) for each country; one that fails is left out, but most must answer."""
        out = {}
        for cc in countries:
            try:
                out[cc] = read(cc)
            except Exception:
                pass
        if len(out) < len(countries) / 2:
            raise ValueError(f'{len(out)} of {len(countries)} countries')
        return out

    def countries(self):              # E4a: games and packs on sale in each country (the US from the copy)
        out = self.each(COUNTRIES, lambda cc: self.count(countryCode=cc))
        out['US'] = self.catalog.total
        return out

    def prices(self):                 # E4b: base prices of each country's 100 bestsellers, in US$ as GOG shows them there
        def read(cc):
            found = {}
            for p in self.page(countryCode=cc, order='desc:bestselling', limit=100).get('products') or []:
                c = cents(((p.get('price') or {}).get('baseMoney')))
                if p.get('id') and c:
                    found[str(p['id'])] = c
            if not found:
                raise ValueError('no prices')
            return found
        return self.each(PRICED, read)

    def run(self, force=False):
        """The blocks that are due: older than their period, or missing (each restart). A failed one waits an hour."""
        now = time.time()
        for name, period, block in self.blocks:
            if not force and (now - self.done.get(name, -1e12) < period or now - self.tried.get(name, -1e12) < RETRY):
                continue
            self.tried[name] = now
            try:
                value = block()
            except Exception as e:    # undocumented APIs: a 400, an HTML page or a new shape just drops the block
                self.error[name] = type(e).__name__
                continue
            self.data = {**self.data, name: value}
            self.dates = {**self.dates, name: datetime.now(timezone.utc).date().isoformat()}
            self.done[name], self.updated = time.time(), time.time()
            self.error.pop(name, None)

    def loop(self):
        while not self.catalog.items:
            time.sleep(30)
        time.sleep(self.WAIT)
        while True:
            self.run()
            time.sleep(RETRY)

    def start(self):
        threading.Thread(target=self.loop, daemon=True, name='extras').start()


# Company suffixes left out when grouping names: "Ubisoft" and "Ubisoft Entertainment SA" are one publisher
SUFFIX = {'inc', 'ltd', 'llc', 'gmbh', 'co', 'corp', 'corporation', 'limited', 'sa', 's', 'a', 'srl', 'ab', 'oy',
          'bv', 'b', 'v', 'pty', 'kk', 'sp', 'z', 'o', 'r', 'l', 'as', 'ag', 'plc', 'lp', 'entertainment', 'interactive',
          'games', 'studios', 'studio', 'software', 'productions', 'publishing', 'digital', 'the'}


def company(name):
    words = re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFKD', name.lower())).split()
    kept = [w for w in words if w not in SUFFIX]
    return ' '.join(kept or words)


# --- The Stats page (/rankings, schema v2) ------------------------------------------------------------------
Y0 = 2008                        # GOG's first year
R0 = 1980                        # first release year shown (older ones go into 1980)
BANDS = [0, 1, 500, 1000, 1500, 2000, 3000, 4000, 5000, 6000, 7000, 10**9]   # cents: free, <5, 5-9.99 ...
WAIT = [-1, 7, 365, 5 * 365, 10 * 365]  # days: before release, day one (0-7), 8 days-1 y, 1-5 y, 5-10 y, 10+ y
NB = len(WAIT) + 1
OST = re.compile(r'\b(soundtrack|ost|artbook|art book)\b')
CDN = 'https://images.gog-statics.com/'
GAME_URL = 'https://www.gog.com/en/game/'
STORE_TAGS = ('VR', 'Mod', 'Crossplay', 'Online-only')
PACK_KINDS = (('deluxe', re.compile(r'\bdeluxe\b')), ('soundtrack', re.compile(r'\b(soundtrack|ost)\b')),
              ('supporter', re.compile(r'\bsupporter\b')))


def days(a, b):
    try:
        return (date.fromisoformat(a) - date.fromisoformat(b)).days
    except ValueError:
        return None


def is_demo(it):
    return 'demo' in it['key'].split() or 'D' in it['flags']


def median(xs):
    return statistics.median(xs) if xs else None


def median_low(xs):            # prices: always a real price, never the mean of two
    return statistics.median_low(xs) if xs else None


def card(g, extra=''):
    c = g['cover']
    return dict(t=g['title'], u=g['url'].removeprefix(GAME_URL),
                c=c.removeprefix(CDN) if c.startswith(CDN) else '', r=round(g['rating'] / 10, 1) if g['reviews'] else None,
                n=g['reviews'], y=g['release'][:4], i=g['issues'], x=extra)


def fold(items, issues):
    """One record per game: released products (not coming soon, not demos, not soundtracks typed game), editions and
    packs that share a title core folded in. A core needs at least one product typed game. Returns games, bundles."""
    groups = defaultdict(list)
    for it in items:
        if it['state'] in ('coming-soon', 'preorder') or is_demo(it):
            continue
        groups[core(it['key'])].append(it)
    games, bundles = [], []
    for ps in groups.values():
        gs = [p for p in ps if p['type'] == 'game']
        if not gs:
            bundles += ps
            continue
        best = max(gs, key=lambda p: p['reviews'])
        if OST.search(best['key']):
            continue
        rated = [p for p in ps if p['reviews'] and p['rating']]
        n = sum(p['reviews'] for p in rated)
        added = [p['added'] for p in gs if p['added']] or [p['added'] for p in ps if p['added']]
        rels = [p['release'] for p in gs if len(p['release']) == 10]
        priced = [p for p in gs if p['base'] is not None]
        cheap = min(priced, key=lambda p: (p['final'], p['base'])) if priced else None   # base and final from ONE product
        g = dict(best, reviews=n, rating=round(sum(p['rating'] * p['reviews'] for p in rated) / n) if n else 0,
                 added=min(added) if added else '', release=min(rels) if rels else best['release'],
                 os=sorted({o for p in gs for o in p['os']}), feat=''.join(sorted({f for p in gs for f in p['feat']})),
                 flags=''.join(sorted({f for p in ps for f in p['flags']})), tags=tuple(dict.fromkeys(t for p in gs for t in p['tags'])),
                 base=cheap['base'] if cheap else None, final=cheap['final'] if cheap else None,
                 ea=any(p['state'] == 'early-access' for p in gs), editions=len(ps), redated=any('redated' in p for p in gs),
                 easince=min((p['added'] for p in gs if p['state'] == 'early-access' and p['added']), default=''),
                 ids=[p['id'] for p in ps])
        g['issues'] = list(dict.fromkeys(i['kind'] for k in dict.fromkeys(p['key'] for p in ps) for i in issues(k)))
        g['wait'] = days(g['added'], g['release']) if g['added'] and len(g['release']) == 10 else None
        games.append(g)
    return games, bundles


def pack_kind(rx, games, items):
    """Games with another product whose title matches rx and starts with the game's title core: 'X Deluxe Edition',
    'X Soundtrack', 'X Supporter Pack' (which doesn't fold, as 'supporter' isn't an edition word)."""
    cores, firsts, hit = {core(g['key']): g for g in games}, {g['id'] for g in games}, set()
    for it in items:
        if it['id'] in firsts or it['state'] in ('coming-soon', 'preorder') or not rx.search(it['key']):
            continue
        words = it['key'].split()
        c = next((c for n in range(len(words), 0, -1) if (c := ' '.join(words[:n])) in cores), None)
        if c and c != it['key']:
            hit.add(c)
    return len(hit)


def self_published(g):
    """A game published by (one of) its own developers."""
    return bool({company(d) for d in credits(g, 'developers')} & {company(p) for p in credits(g, 'publishers')})


def wavg(gs):
    """Average of all ratings (weighted by ratings), out of 5, or None without ratings."""
    n = sum(g['reviews'] for g in gs)
    return round(sum(g['rating'] * g['reviews'] for g in gs) / n / 10, 2) if n else None


def beyond(extras, games, items):
    """The Stats page's 'Beyond the catalog' block: the Extras results crossed with the games."""
    out = dict(updated=dict(extras.get('dates') or {}))
    if isinstance(extras.get('dlc'), int):
        out['dlc'] = extras['dlc']
    if extras.get('languages'):
        out['languages'] = extras['languages']
    counts, prices = extras.get('countries') or {}, extras.get('prices') or {}
    if counts or prices:              # [cc, games and packs on sale, median price against the US, prices compared]
        us = {it['id']: it['x']['base'] for it in items if it['x']['base']}
        rows = []
        for cc in ['US'] + COUNTRIES:
            if cc not in counts and cc not in prices:
                continue
            ratios = [c / us[i] for i, c in (prices.get(cc) or {}).items() if i in us]
            rows.append([cc, counts.get(cc), 1 if cc == 'US' else round(statistics.median(ratios), 2) if ratios else None,
                         len(ratios)])
        out['countries'] = rows
    if extras.get('bestsellers'):
        by_id = {i: g for g in games for i in g['ids']}
        gs = list({id(by_id[i]): by_id[i] for i in extras['bestsellers'] if i in by_id}.values())   # in GOG's order
        if gs:
            waits = [g['wait'] for g in gs if g['wait'] is not None and g['wait'] >= 0]
            years = [int(g['release'][:4]) for g in gs if g['release'][:4].isdigit()]
            out['bestsellers'] = dict(n=len(gs), of=len(extras['bestsellers']), flagged=sum(bool(g['issues']) for g in gs),
                                      linux=sum('linux' in g['os'] for g in gs), mac=sum('osx' in g['os'] for g in gs),
                                      medianYear=median_low(years), medianWait=round(median(waits)) if waits else None,
                                      rating=wavg([g for g in gs if g['reviews']]), cards=[card(g) for g in gs[:12]])
    dream = extras.get('dreamlist')
    if dream:
        by_core = {}
        for g in games:
            by_core.setdefault(core(g['key']), g)
        granted = []
        for title, votes in extras.get('granted') or []:
            g = by_core.get(core(norm(title)))
            granted.append([title, votes, g['url'] if g else None, (g['added'] or None) if g else None])
        out['dreamlist'] = dict(dream, granted=granted)
    return out


def stats(items, issues, asOf, extras=None, minimum=3):
    """Figures for the Stats page (/rankings, schema v2), from the catalog copy of `asOf` (its UTC date): one record
    per game (editions and packs of a game fold into one), then years, prices, lists and companies. `issues(key)`
    gives a game's players' list issues; `extras` the Extras block results (a dict, or None)."""
    today, extras = asOf, extras or {}
    items = [dict(it, **it['x']) for it in items]     # flat, as the folds below read them; the copy stays untouched
    games, bundles = fold(items, issues)
    year = int(today[:4])
    YEARS = range(Y0, year + 1)
    yi = lambda d: int(d[:4]) - Y0 if d[:4].isdigit() and Y0 <= int(d[:4]) <= year else None
    zeros = lambda: [0] * len(YEARS)
    rated = [g for g in games if g['reviews']]
    total_reviews = sum(g['reviews'] for g in rated)
    mean = sum(g['rating'] * g['reviews'] for g in rated) / max(1, total_reviews)
    flagged = [g for g in games if g['issues']]

    # Years: arrivals by earliest store date
    Y = {k: zeros() for k in ('added', 'ytd', 'linux', 'mac', 'ach', 'cloud', 'pad', 'multi', 'adult', 'self', 'flagged', 'ea')}
    wait = [[0] * NB for _ in YEARS]
    waits, prices, revs, newp = defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list)
    best, pubs = {}, defaultdict(Counter)
    genre_years = defaultdict(zeros)
    for g in games:
        i = yi(g['added'])
        if i is None:
            continue
        Y['added'][i] += 1
        Y['ytd'][i] += g['added'][5:] <= today[5:]
        if g['reviews'] > best.get(i, (0, ''))[0]:
            best[i] = (g['reviews'], g['title'])
        for name in dict.fromkeys(company(x) for x in credits(g, 'publishers') if x.strip()):
            pubs[i][name] += 1
        Y['linux'][i] += 'linux' in g['os']; Y['mac'][i] += 'osx' in g['os']
        Y['ach'][i] += 'a' in g['feat']; Y['cloud'][i] += 'v' in g['feat']; Y['pad'][i] += 'p' in g['feat']
        Y['multi'][i] += bool(set('mcg') & set(g['feat']))
        Y['adult'][i] += 'A' in g['flags'] or 'N' in g['flags']
        Y['self'][i] += self_published(g)
        Y['flagged'][i] += bool(g['issues']); Y['ea'][i] += g['ea']
        if g['wait'] is not None:
            w = g['wait']
            if w >= 0:
                waits[i].append(w)
            wait[i][sum(w > t for t in WAIT)] += 1
            if 0 <= w <= 365 and g['base']:
                newp[i].append(g['base'])
        if g['base']:
            prices[i].append(g['base'])
        revs[i].append(g['reviews'])
        for name in dict.fromkeys(g['genres']):
            genre_years[name][i] += 1
    packs = zeros()
    for it in items:
        if it['type'] == 'pack' and (i := yi(it['added'])) is not None:
            packs[i] += 1
    years = dict(start=Y0, **Y, packs=packs, wait=wait,
                 waitMedian=[round(median(waits[i])) if waits[i] else None for i in range(len(YEARS))],   # days
                 priceMedian=[median_low(prices[i]) for i in range(len(YEARS))],
                 newPriceMedian=[median_low(newp[i]) for i in range(len(YEARS))], newPriceN=[len(newp[i]) for i in range(len(YEARS))],
                 best=[best.get(i, (0, ''))[1] for i in range(len(YEARS))],
                 topPub=[list(pubs[i].most_common(1)[0]) if pubs[i] else None for i in range(len(YEARS))],
                 reviewsMedian=[median(revs[i]) for i in range(len(YEARS))])
    # New games' list price, pooled over the games themselves: the first three years with 20 or more such games
    # against the last three FULL years with 20 or more (never the current year): [first year, last year, median, n]
    enough = [i for i in range(len(YEARS)) if len(newp[i]) >= 20]
    early, late = enough[:3], [i for i in enough if i < len(YEARS) - 1][-3:]
    pool = lambda ix: [c for i in ix for c in newp[i]]
    years['newPricePool'] = [[Y0 + ix[0], Y0 + ix[-1], median_low(pool(ix)), len(pool(ix))] for ix in (early, late)] \
        if len(early) == 3 and len(late) == 3 and late[0] > early[-1] else None
    months = Counter(g['added'][:7] for g in games if g['added'])
    m0 = date(year - 2, int(today[5:7]), 1)
    keys = [f'{m0.year + (m0.month - 1 + k) // 12}-{(m0.month - 1 + k) % 12 + 1:02}' for k in range(25)]
    dated = [g for g in games if g['added']]
    weekday = Counter(date.fromisoformat(g['added']).weekday() for g in dated)
    since = lambda n: sum(days(today, g['added']) is not None and 0 <= days(today, g['added']) < n for g in dated)

    # Release years
    rel = defaultdict(lambda: [0, 0])
    for g in games:
        if g['release'][:4].isdigit():
            r = max(R0, int(g['release'][:4])); rel[r][0] += 1; rel[r][1] += g['reviews']
    decades = defaultdict(list)
    for g in games:
        if g['release'][:4].isdigit():
            decades[max(1980, int(g['release'][:3] + '0'))].append(g)
    released = dict(start=R0, games=[rel[y][0] for y in range(R0, year + 1)], reviews=[rel[y][1] for y in range(R0, year + 1)],
                    decades=[[f'{d}s', len(gs), sum(g['reviews'] for g in gs),
                              round(sum(g['rating'] * g['reviews'] for g in gs if g['reviews']) / max(1, sum(g['reviews'] for g in gs)) / 10, 2),
                              median_low([g['base'] for g in gs if g['base']]), sum('linux' in g['os'] for g in gs), sum(bool(g['issues']) for g in gs),
                              sum('osx' in g['os'] for g in gs), sum('a' in g['feat'] for g in gs), sum('v' in g['feat'] for g in gs),
                              sum('p' in g['feat'] for g in gs), sum(bool(g['base']) for g in gs),
                              sum(bool(g['base']) and g['final'] < g['base'] for g in gs),
                              median_low([round(100 * (g['base'] - g['final']) / g['base']) for g in gs if g['base'] and g['final'] < g['base']])]
                             for d, gs in sorted(decades.items())])

    # What's on GOG
    genre_n = Counter(x for g in games for x in dict.fromkeys(g['genres']))
    def avg(gs):                 # average of all ratings (weighted by ratings), as in the hero, decades and companies
        n = sum(g['reviews'] for g in gs)
        return round(sum(g['rating'] * g['reviews'] for g in gs) / n / 10, 2) if n >= 100 else None
    by_genre = defaultdict(list)
    for g in games:
        for x in dict.fromkeys(g['genres']):
            by_genre[x].append(g)
    genres = [[name, n, avg(by_genre[name]), median_low([g['base'] for g in by_genre[name] if g['base']]),
               sum('linux' in g['os'] for g in by_genre[name]), sum(bool(g['issues']) for g in by_genre[name]),
               sum(yi(g['added']) is not None and int(g['added'][:4]) >= year - 3 for g in by_genre[name])]
              for name, n in genre_n.most_common()]
    top_genres = [name for name, _ in genre_n.most_common(16)]
    tag_n = Counter(t for g in games for t in g['tags'])
    by_tag = defaultdict(list)
    for g in games:
        for t in g['tags']:
            by_tag[t].append(g)
    tags = [[t, n, avg(by_tag[t])] for t, n in tag_n.most_common(40)]
    os_combo = Counter(''.join(o[0] for o in ('windows', 'osx', 'linux') if o in g['os']) or '-' for g in games)
    feat = Counter(f for g in games for f in g['feat'])

    # Ratings
    ten = [g for g in games if g['reviews'] >= 10]
    hist = [0] * 8
    for g in ten:
        hist[min(7, max(0, g['rating'] // 5 - 2))] += 1     # under 1.5, 1.5-1.9, 2.0-2.4 ... 4.0-4.4, 4.5-5.0
    buckets = [sum(lo <= g['reviews'] < hi for g in games) for lo, hi in ((0, 1), (1, 10), (10, 100), (100, 1000), (1000, 10**9))]
    srt = sorted(rated, key=lambda g: -g['reviews'])
    share = lambda k: round(100 * sum(g['reviews'] for g in srt[:k]) / max(1, total_reviews), 1)

    # Prices
    priced = [g for g in games if g['base'] is not None and g['final'] is not None]
    band = lambda c: next(i for i, hi in enumerate(BANDS[1:]) if c < hi)
    bands, today_bands, flagged_bands = [0] * 11, [0] * 11, [0] * 11
    for g in priced:
        bands[band(g['base'])] += 1; today_bands[band(g['final'])] += 1; flagged_bands[band(g['base'])] += bool(g['issues'])
    sale = [g for g in priced if g['base'] and g['final'] < g['base']]
    paid = [g for g in priced if g['base']]
    off = lambda g: round(100 * (g['base'] - g['final']) / g['base'])
    disc = [0] * 10
    for g in sale:
        disc[min(9, off(g) // 10)] += 1
    eras = defaultdict(list)
    for g in priced:
        if g['base'] and g['release'][:4].isdigit():
            eras[max(1985, min(2025, int(g['release'][:4]) // 5 * 5))].append(g['base'])
    era_name = lambda e: 'Before 1990' if e == 1985 else '2025 on' if e == 2025 else f'{e}–{e + 4}'
    pack_base = [it['base'] for it in items if it['type'] == 'pack' and it['base'] and it['state'] != 'coming-soon']
    fmt = lambda c: f'${c / 100:,.2f}'
    prices = dict(bands=bands, today=today_bands, onSale=len(sale), priced=len(priced), paid=len(paid),
                  points=[[c, n] for c, n in Counter(g['base'] for g in priced if g['base']).most_common(8)],
                  discounts=disc, discountMedian=median([off(g) for g in sale]),
                  totalBase=sum(g['base'] for g in priced), totalFinal=sum(g['final'] for g in priced),
                  medianBase=median_low([g['base'] for g in paid]), medianFinal=median_low([g['final'] for g in paid]),
                  eras=[[era_name(e), median_low(v), len(v)] for e, v in sorted(eras.items())],
                  packsMedian=median_low(pack_base), packs=len(pack_base), flaggedBands=flagged_bands)

    # Lists (cards)
    def top(gs, key, k=12, extra=lambda g: ''):
        return [card(g, extra(g)) for g in sorted(gs, key=key)[:k]]
    recent = [g for g in dated if not g['redated'] and 0 <= days(today, g['added']) < 365]
    yrs = lambda g: f'{g["wait"] / 365.25:.1f} years after release'
    lists = dict(
        rated=top([g for g in rated if g['reviews'] >= 1000], lambda g: (-g['rating'], -g['reviews'])),
        reviewed=top(rated, lambda g: -g['reviews']),
        classics=top([g for g in rated if g['reviews'] >= 300 and g['release'][:4] < '2000'], lambda g: (-g['rating'], -g['reviews'])),
        gems=top([g for g in rated if 100 <= g['reviews'] < 1000], lambda g: (-g['rating'], -g['reviews'])),
        lowest=top([g for g in rated if g['reviews'] >= 500], lambda g: (g['rating'], -g['reviews']), 8),
        waits=top([g for g in games if g['wait'] is not None and not g['redated']], lambda g: -g['wait'], 8, yrs),
        newest=top([g for g in dated if not g['redated']], lambda g: (-int(g['added'].replace('-', '')), -g['reviews']), 12,
                   lambda g: 'Added ' + g['added']),
        onlyOnGog=top([g for g in games if 'O' in g['flags']], lambda g: -g['reviews']),
        earlyAccess=top([g for g in games if g['ea'] and g['easince']], lambda g: g['easince'], 6, lambda g: 'Early access since ' + g['easince']),
        recentReviewed=top(recent, lambda g: -g['reviews'], 12, lambda g: 'Added ' + g['added']),
        recentRated=top([g for g in recent if g['reviews'] >= 50], lambda g: (-g['rating'], -g['reviews']), 12, lambda g: 'Added ' + g['added']),
        free=top([g for g in priced if g['base'] == 0], lambda g: -g['reviews'], 8),
        deals=top([g for g in sale if g['reviews'] >= 100], lambda g: (-off(g), -g['reviews']), 8,
                  lambda g: f'{fmt(g["base"])} → {fmt(g["final"])}, {off(g)}% off'),
        priciest=top([g for g in priced if g['base']], lambda g: (-g['base'], -g['reviews']), 6, lambda g: fmt(g['base'])),
        flagged=top(flagged, lambda g: -g['reviews']))
    soon = [it for it in items if it['state'] == 'coming-soon' and not is_demo(it)]
    upcoming = sorted((it for it in soon if it['release'] >= today), key=lambda it: it['release'])[:8]
    lists['comingSoon'] = [card(dict(it, issues=[]), 'Due ' + it['release']) for it in upcoming]

    # Players' list
    kinds = Counter(k for g in flagged for k in g['issues'])
    issues_block = dict(games=len(flagged), issues=sum(kinds.values()), kinds=kinds.most_common(),
                        top100=sum(bool(g['issues']) for g in srt[:100]), top1000=sum(bool(g['issues']) for g in srt[:1000]),
                        winOnlyMissingBuild=sum(g['os'] == ['windows'] and any('Linux' in k or 'Mac' in k for k in g['issues']) for g in games))

    # Companies, as columns and rows
    def groups(field):
        found, names = defaultdict(list), defaultdict(Counter)
        for g in games:
            for n in credits(g, field):
                if n.strip():
                    names[company(n)][n.strip()] += 1
            for name in dict.fromkeys(company(n) for n in credits(g, field) if n.strip()):
                found[name].append(g)
        rows = []
        for key, gs in found.items():
            if len(gs) < minimum:
                continue
            r = [g for g in gs if g['rating'] and g['reviews']]
            reviews = sum(g['reviews'] for g in r)
            s = sum(g['rating'] * g['reviews'] for g in r)
            t = max(gs, key=lambda g: g['reviews'])
            adds = [g['added'][:4] for g in gs if g['added']]
            rows.append([names[key].most_common(1)[0][0], len(gs), len(r), reviews,
                         round(s / reviews / 10, 2) if reviews else None, round((s + mean * 500) / (reviews + 500) / 10, 3),
                         sum(bool(g['issues']) for g in gs), sum('linux' in g['os'] for g in gs), sum('osx' in g['os'] for g in gs),
                         int(min(adds)) if adds else None, sum(a >= str(year - 1) for a in adds), t['title'],
                         t['url'].removeprefix(GAME_URL)])
        return rows
    dev, pub = groups('developers'), groups('publishers')
    def counts(field):
        c = Counter(n for g in games for n in dict.fromkeys(company(x) for x in credits(g, field) if x.strip()))
        top10 = sum(n for _, n in c.most_common(10))
        return dict(n=len(c), one=sum(v == 1 for v in c.values()), top10=round(100 * top10 / max(1, len(games)), 1))
    companies = dict(cols=['name', 'games', 'rated', 'reviews', 'rating', 'score', 'flagged', 'linux', 'mac', 'since',
                           'recent', 'top', 'topUrl'], minimum=minimum, developers=dev, publishers=pub,
                     dev=counts('developers'), pub=counts('publishers'),
                     self=sum(self_published(g) for g in games))

    ea = [it for it in items if it['state'] == 'early-access']
    eadays = [days(today, g['easince']) for g in games if g['ea'] and g['easince']]
    redated = [it['redated'] for it in items if it.get('redated')]
    totals = dict(redated=sum(r != 'none' for r in redated), datedById=sum(r == 'none' for r in redated), eaMedianDays=median_low(eadays),
                  top100=[sum('linux' in g['os'] for g in srt[:100]), sum('osx' in g['os'] for g in srt[:100])],
                  top1000=[sum('linux' in g['os'] for g in srt[:1000]), sum('osx' in g['os'] for g in srt[:1000])],
                  products=len(items), games=len(games), gameProducts=sum(it['type'] == 'game' for it in items),
                  packs=sum(it['type'] == 'pack' for it in items), bundles=len(bundles),
                  demos=sum(is_demo(it) for it in items), earlyAccess=sum(g['ea'] for g in games), earlyAccessProducts=len(ea),
                  comingSoon=len(soon), comingSoonDated=sum(bool(it['release']) for it in soon),
                  undated=sum(not g['added'] for g in games), noRelease=sum(len(g['release']) < 4 for g in games),
                  reviews=total_reviews, rated=len(rated), rating=round(mean / 10, 2), ratingMedian=median([g['rating'] / 10 for g in ten]),
                  reviewsMedian=median([g['reviews'] for g in games]), top10Share=share(10), top1Share=share(len(srt) // 100),
                  linux=sum('linux' in g['os'] for g in games), mac=sum('osx' in g['os'] for g in games),
                  free=sum(g['base'] == 0 for g in priced), onlyOnGog=sum('O' in g['flags'] for g in games),
                  goodOld=sum('G' in g['flags'] for g in games), adult=sum('A' in g['flags'] or 'N' in g['flags'] for g in games),
                  editions=sum(g['editions'] > 1 for g in games), flagged=len(flagged),
                  added7=since(7), added30=since(30), added365=since(365),
                  pegi=Counter(g['pegi'] for g in games if g['pegi']).most_common(), esrb=Counter(g['esrb'] for g in games if g['esrb']).most_common(),
                  # One-line readouts: store tags (P3), packs folded into games (C1), Only On GOG on the players' list (L3)
                  storeTags=[[t, tag_n.get(t, 0)] for t in STORE_TAGS],
                  packKinds=[[name, pack_kind(rx, games, items)] for name, rx in PACK_KINDS],
                  onlyOnGogFlagged=sum('O' in g['flags'] and bool(g['issues']) for g in games))
    body = dict(v=2, asOf=today, totals=totals, years=years,
                months=[[k, months.get(k, 0)] for k in keys], weekday=[weekday.get(d, 0) for d in range(7)],
                released=released, genres=genres, genreYears={n: genre_years[n] for n in top_genres}, tags=tags,
                os=os_combo.most_common(), features=feat.most_common(),
                ratingHist=hist, reviewBuckets=buckets, prices=prices, lists=lists, issues=issues_block,
                companies=companies, extras=beyond(extras, games, items))
    if 'bestsellers' in body['extras']:
        issues_block['bestsellers'] = body['extras']['bestsellers']['flagged']
    return body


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

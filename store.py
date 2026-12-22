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
                developers=(p.get('developers') or [])[:2],
                genres=[g.get('name') for g in (p.get('genres') or [])[:3] if g.get('name')],
                os=p.get('operatingSystems') or [],
                type=p.get('productType') or 'game', state=p.get('productState') or '',
                reviews=int(p.get('reviewsCount') or 0))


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

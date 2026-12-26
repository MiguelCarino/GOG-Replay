"""Run with python3 server.py. Standard library only.

Settings for a hosted copy (all optional; the defaults are the local app at http://127.0.0.1:8769):
  GOG_REPLAY_BIND    address to listen on (default 127.0.0.1)
  GOG_REPLAY_PORT    port (default 8769; a port number after server.py wins)
  GOG_REPLAY_ORIGIN  the public address, e.g. https://gog.example.org: exports are accepted from it too
  GOG_REPLAY_GOG_CONNECTIONS  most requests to GOG at once, for every visitor together (default 8)
  GOG_REPLAY_CATALOG, GOG_REPLAY_PLAYERS_LIST, GOG_REPLAY_EXTRAS  0 skips that daily copy (default 1)
  GOG_REPLAY_COPY_HOURS  hours between copies of GOG's catalog (default 6, at least 1)
  GOG_REPLAY_DATA    a writable folder: the price history (prices.sqlite) and the build scan (builds.sqlite) are kept
                     there; unset, neither is kept
  GOG_REPLAY_DRM     0 skips the forum's DRM list and the build scan (default 1)
"""
from encoder import encode
from drm import BuildScan, ForumDrm
from prices import Prices
from owned import profile_stats
from store import Catalog, Extras, PlayersList, core, fetch_json, norm, public, stats
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen, Request
from contextlib import contextmanager
from urllib.error import HTTPError
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from concurrent.futures import ThreadPoolExecutor
import hashlib, json, os, re, signal, sys, time, mimetypes, threading

root = Path(__file__).resolve().parent
# The site's files, by the path they are served at: the guide at /, the Replay app at /replay/
SITE = ('index.html','site.css','space.ttf','OFL.txt','search/index.html','search/search.js','search/check.js','compare/index.html','stats/index.html','stats/stats.js',
        *('replay/'+f for f in ('index.html','app.js','chapters.js','profile.js','export.js','studio.js','chapters.css','style.css','dusk.png')))
pool = ThreadPoolExecutor(max_workers=4)
cache = {}
# One cap on GOG requests for the whole server: a single /unlocks call can read 100 pages, and many visitors at
# once must not get this address rate-limited or blocked by GOG
gog_slots = threading.BoundedSemaphore(max(1,int(os.environ.get('GOG_REPLAY_GOG_CONNECTIONS') or 8)))
agent = 'GOG-Replay/1.0 (+'+(os.environ.get('GOG_REPLAY_ORIGIN') or 'https://github.com/MiguelCarino/GOG-Replay')+')'

@contextmanager
def gog_open(url, timeout, headers=None):
    with gog_slots, urlopen(Request(url,headers={**(headers or {}),'User-Agent':agent}),timeout=timeout) as response:
        yield response

def username(value):
    match = re.fullmatch(r'(?:(?:https?://)?(?:www\.)?gog\.com/u/)?([\w.-]{1,64})(?:/games)?/?(?:[?#].*)?', value.strip(), re.I|re.ASCII)
    if not match or match[1] in ('.','..'):
        raise ValueError('Enter a username or a link like gog.com/u/YourName.')
    return match[1]

def page(name, n):
    url = f'https://www.gog.com/u/{name}/games/stats?page={n}&sort=total_playtime'
    with gog_open(url, timeout=15) as response:
        result = json.load(response)
    if not isinstance(result,dict) or result.get('page') != n:
        raise ValueError('GOG did not return the requested page. Check your profile and try again.')
    return result

def profile_field(name,field,suffix=''):
    with gog_open(f'https://www.gog.com/u/{name}{suffix}',timeout=10) as response:
        html = response.read(8_000_000).decode('utf-8')
    start = re.search(r'window\.profilesData\.'+field+r'\s*=\s*',html)
    if not start:
        raise ValueError('No profile data')
    return json.JSONDecoder().raw_decode(html,start.end())[0]

def achievement_total(name):
    try:
        value = profile_field(name,'profileUser')['stats']['achievements']
        return int(value) if str(value).isdigit() else None
    except (OSError,ValueError,KeyError,TypeError):
        return None

from datetime import datetime, timezone
from collections import Counter
from functools import lru_cache
detail_pool = ThreadPoolExecutor(max_workers=3)

@lru_cache(maxsize=1024)
def unlocks(name,game_id,period):
    rows = profile_field(name,'achievements','/game/'+game_id)
    dates, events = [], []
    for row in rows:
        stats = next(iter((row.get('stats') or {}).values()),{})
        if stats.get('isUnlocked'):
            stamp = stats.get('unlockDate')
            dates.append(datetime.fromtimestamp(int(stamp),timezone.utc).date().isoformat() if stamp else '')
            a = row.get('achievement',{})
            image = a.get('imageUrlUnlocked') or ''
            events.append(dict(title=a.get('name') or 'Hidden achievement',description=a.get('description') or '',
                               time=int(stamp or 0),rarity=a.get('rarity'),level=a.get('rarityLevelSlug'),
                               icon=image if image.startswith(('https://images.gog.com/','https://images.gog-statics.com/')) else ''))
    return dict(count=len(dates),available=len(rows),dates=dates,events=events)

def breakdown(name):
    data = library(name)
    def read(game):
        try:
            return game['id'],unlocks(name,game['id'],int(time.time()//900))
        except (OSError,KeyError,ValueError,TypeError,AttributeError,OverflowError):
            return game['id'],None
    candidates = [g for g in data['games'] if g.get('progress')]
    results = dict(detail_pool.map(read,candidates[:100]))
    dates = [date for detail in results.values() if detail for date in detail['dates'] if date]
    by_year = Counter(date[:4] for date in dates)
    return dict(details=results,years=by_year,verified=len(dates),complete=len(dates)==data['achievements'])


def library(name):
    stamp, cached = cache.get(name,(0,None))
    if cached is not None and time.monotonic()-stamp<180:
        return cached
    total_future = pool.submit(achievement_total,name)
    first = page(name,1)
    games = {}
    pages = pool.map(lambda n: page(name,n),range(2, first['pages']+1))
    from itertools import chain
    for batch in chain([first],pages):
        for item in batch['_embedded']['items']:
            game = item['game']
            stats = next(iter((item.get('stats') or {}).values()),{})
            image = game.get('image') or ''
            games[str(game['id'])] = dict(id=str(game['id']), title=game['title'], minutes=stats.get('playtime'),
                last=(stats.get('lastSession') or '')[:10], progress=stats.get('achievementsPercentage'),
                art=image if image.startswith('https://images.gog-statics.com/') else '')
    if not games:
        raise ValueError('No public games found. Check the Games privacy setting on GOG.')
    result = dict(achievements=total_future.result(),games=list(games.values()), total=first['total'])
    if len(cache)>=30:
        cache.pop(next(iter(cache)))
    cache[name] = time.monotonic(), result
    return result

@lru_cache(maxsize=32)
def artwork(game_id,cover,scene):
    image = 'https://images.gog-statics.com/'+cover if cover and not scene else ''
    if not image:
        with gog_open('https://api.gog.com/products/'+game_id+'?expand=screenshots',timeout=7) as response:
            product = json.load(response)
        shots = product.get('screenshots') or []
        if shots:
            image = next((x['image_url'] for x in shots[0]['formatted_images'] if x['formatter_name']=='ggvgl'),'')
        image = image or product['images']['background']
    if not re.fullmatch(r'(?:https:)?//images(?:-[0-9]+)?[.]gog-statics[.]com/[a-zA-Z0-9_-]+[.](jpg|png|webp)', image):
        raise ValueError('Missing artwork')
    with gog_open(image if image.startswith('https:') else 'https:'+image,timeout=8) as response:
        mime = response.headers.get_content_type()
        if mime not in ('image/jpeg','image/png','image/webp'):
            raise ValueError('Invalid image type')
        return response.read(6000000), mime, image if image.startswith('https:') else 'https:'+image

catalog_pool = ThreadPoolExecutor(max_workers=4)

@lru_cache(maxsize=2000)
def catalog(game_id):
    with gog_open('https://api.gog.com/v2/games/'+game_id,timeout=7) as response:
        data = json.load(response)
    info = data['_embedded']
    source = data['_links'].get('boxArtImage',{}).get('href','')
    return dict(genre=next((t['name'] for t in info['tags'] if t['level']==1),None),
                tags=[t['name'] for t in info['tags']],
                release=(info['product'].get('globalReleaseDate') or '')[:10],
                studio=', '.join(t['name'] for t in info.get('developers',[])),
                modes=[t['name'] for t in info.get('features',[]) if re.search('player|co-op|multiplayer',t['name'],re.I)],
                cover=source if source.startswith('https://images.gog-statics.com/') else '')

# GOG's store catalog, copied daily, for /find (the Search page)
store = Catalog(gog_open)
store.every = max(1.0, float(os.environ.get('GOG_REPLAY_COPY_HOURS') or 6)) * 3600
# Price history: every price change, arrival and removal seen by the copies, when a data folder is given
price_history = None
if os.environ.get('GOG_REPLAY_DATA'):
    price_history = Prices(os.path.join(os.environ['GOG_REPLAY_DATA'], 'prices.sqlite'))
    store.listeners.append(price_history.record)
# DRM: the forum's list (weekly), and with a data folder the files from other stores in each game's build (a slow crawl)
forum_drm = ForumDrm(gog_open, store)
build_scan = BuildScan(gog_open, store, os.path.join(os.environ['GOG_REPLAY_DATA'], 'builds.sqlite')) \
    if os.environ.get('GOG_REPLAY_DATA') else None
# The players' list of GOG versions that lag behind other stores, copied daily, for flags in Search (one game or a list)
players_list = PlayersList(gog_open)
# Figures from GOG beyond the catalog (DLC count, bestsellers, Dreamlist, languages, countries), for Stats only
extras = Extras(gog_open, store)

def flagged(item):
    """A catalog product as the site shows it, with the players' list issues for that game, and its DRM: what the
    forum's list reports, and the files from other stores in its build (None: not scanned yet, or no data folder)."""
    out = public(item)
    key = item['key'] if 'key' in item else norm(item.get('title',''))
    out['issues'] = players_list.issues(key)
    out['drm'] = dict(reported=forum_drm.reported(key), files=build_scan.files(item) if build_scan else None)
    return out

ranking_cache = {}
ranking_lock = threading.Lock()
def rankings():
    """The Stats page's figures and their ETag, worked out again only when the catalog, the players' list or the
    extras change."""
    with ranking_lock:
        stamp = (store.updated, players_list.fetched, extras.updated)
        if ranking_cache.get('stamp') != stamp:
            data = dict(stats(store.items, players_list.issues, store.asof(), dict(extras.data, dates=extras.dates)),
                        catalog=store.status(), players=players_list.status())
            body = json.dumps(data, separators=(',',':')).encode()
            ranking_cache.update(stamp=stamp, body=body, etag='"'+hashlib.sha256(body).hexdigest()[:20]+'"')
        return ranking_cache['body'], ranking_cache['etag']

# Each game's installer version on GOG, for Search: one GOG request for up to 24 games, each answer kept 12 hours,
# and only for ids in the catalog copy, so random ids can't make the server ask GOG for more
VERSION_HOURS = 12
versions_cache, known_ids = {}, {}

def installer_versions(product):
    """{'windows': '5.02', 'mac': …, 'linux': …} from a product's installers: the English one, else the first."""
    out = {}
    for i in (product.get('downloads') or {}).get('installers') or []:
        system, version = i.get('os'), str(i.get('version') or '').strip()[:120]
        if system in ('windows','mac','linux') and version and (system not in out or i.get('language')=='en'):
            out[system] = version
    return out

def versions(ids):
    if known_ids.get('stamp') != store.updated:
        known_ids.update(stamp=store.updated, ids={it['id'] for it in store.items})
    ids = [i for i in dict.fromkeys(ids) if i in known_ids['ids']]
    now = time.time()
    missing = [i for i in ids if now - versions_cache.get(i, (0,))[0] > VERSION_HOURS*3600]
    if missing:
        found, packs = {}, []
        for p in products(missing):
            found[p['id']] = installer_versions(p)
            if not found[p['id']] and p.get('game_type') == 'pack':
                packs.append(p['id'])
        # GOG files some games as a pack of one (Cyberpunk 2077): such a pack shows its game's version. A bundle of
        # several games shows none, since one version would mislead.
        inside = {pack: pack_games(pack) for pack in packs}
        wanted = list(dict.fromkeys(i for ids_in in inside.values() for i in ids_in))[:50]
        games = {p['id']: installer_versions(p) for p in products(wanted) if p.get('game_type') == 'game'} if wanted else {}
        for pack, ids_in in inside.items():
            playable = [games[i] for i in ids_in if games.get(i)]
            if len(playable) == 1:
                found[pack] = playable[0]
        for i in missing:
            versions_cache[i] = (now, found.get(i, {}))
    return {i: versions_cache[i][1] for i in ids}

def products(ids):
    """GOG's product data with downloads, for up to 50 ids in one request: [{'id': str, …}]."""
    answer = fetch_json(gog_open, 'https://api.gog.com/products?ids='+','.join(ids)+'&expand=downloads', 15)
    return [dict(p, id=str(p['id'])) for p in answer if isinstance(p, dict) and p.get('id')]

pack_contents = {}
def pack_games(pack):
    """The products a pack includes (games and DLC), from GOG's v2 data; kept for the server's life."""
    if pack not in pack_contents:
        try:
            links = fetch_json(gog_open, 'https://api.gog.com/v2/games/'+pack, 10).get('_links', {}).get('includesGames') or []
        except (OSError, ValueError, AttributeError):
            return []    # asked again next time; the other results still get their versions
        pack_contents[pack] =[m[1] for l in links if (m := re.search(r'/games/([0-9]{1,16})', l.get('href') or ''))][:20]
    return pack_contents[pack]

def library_stats(games):
    """Your profile's Stats chapter: the profile's games read against the catalog copy (None until the first copy)."""
    try:
        stats = profile_stats(games, store, players_list.issues, forum_drm.reported,
                              build_scan.files if build_scan else (lambda item: None))
        if stats:    # which lists were there to check against: "none of your games" only means that when one was
            stats['loaded'] = dict(players=players_list.count > 0, forum=forum_drm.count > 0)
        return stats
    except Exception as e:    # the replay must still load when a figure can't be worked out
        sys.stderr.write(f'profile: {type(e).__name__}: {e}\n')
        return None

def metadata(game_id):
    try:
        return game_id,catalog(game_id)
    except (OSError,KeyError,ValueError,TypeError,AttributeError):
        return game_id,{}

def check_list(titles, gog_user):
    """Each title of someone's list against GOG's catalog, and against their GOG library when they name a profile."""
    owned_ids, owned_titles, gog, gog_error = set(), set(), None, ''
    if gog_user:
        try:
            name = username(gog_user)
            games = library(name)['games']
            owned_ids = {g['id'] for g in games}
            owned_titles = {core(norm(g['title'])) for g in games}
            gog = dict(name=name, count=len(games))
        except HTTPError as e:
            gog_error = {403:'That GOG library is private, so ownership isn’t shown. Set Games to public on GOG.',
                         404:'GOG profile not found, so ownership isn’t shown.'}.get(e.code,'GOG could not load that profile, so ownership isn’t shown.')
        except ValueError as e:
            gog_error = str(e)
        except (OSError,KeyError,TypeError,AttributeError,json.JSONDecodeError):
            gog_error = 'GOG could not load that profile, so ownership isn’t shown.'
    results = []
    for title in titles:
        status, game = store.match(title)
        owned = bool(game) and (game['id'] in owned_ids or core(game['key']) in owned_titles or core(norm(title)) in owned_titles)
        results.append(dict(input=title, status=status, owned=owned,
                            game={k: game[k] for k in ('id','title','url','cover','release')} if game else None,
                            issues=players_list.issues(game['key']) if game else []))
    return dict(results=results, gog=gog, gogError=gog_error, players=players_list.status())

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if urlsplit(self.path).path=='/match':
            return self.match()
        return encode(self)
    def match(self):
        # A list of game titles (Search's list mode): {"titles": [...], "gog": "optional GOG username"}
        size = self.headers.get('Content-Length','')
        if not size.isdecimal() or not 0 < int(size) <= 600_000:
            return self.send_error(413 if size.isdecimal() else 411)
        try:
            data = json.loads(self.rfile.read(int(size)))
            titles = [t.strip()[:200] for t in data.get('titles',[]) if isinstance(t,str) and t.strip()]
            gog_user = data.get('gog') or ''
            if not isinstance(gog_user,str) or not titles or len(titles)>3000:
                raise ValueError
        except (ValueError,AttributeError,TypeError):
            return self.send_error(400)
        if not store.items:
            code, body = 503, dict(store.status(), error='GOG’s catalog is still being copied. Try again in a few minutes.')
        else:
            code, body = 200, dict(store.status(), **check_list(titles, gog_user.strip()))
        body = json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, format, *args):
        # The path only: queries hold GOG usernames, and a hosted copy must not keep them in its logs
        sys.stderr.write('%s %s\n' % (self.command, urlsplit(self.path).path))
    def do_GET(self):
        url = urlsplit(self.path)
        path = url.path[1:] or 'index.html'
        if path in ('check','check/','check/index.html'):
            # Check became Search's list mode
            self.send_response(301)
            self.send_header('Location','/search/#list')
            self.send_header('Content-Length','0')
            self.end_headers()
            return
        if path in ('replay','search','compare','stats'):
            self.send_response(301)
            self.send_header('Location','/'+path+'/'+('?'+url.query if url.query else ''))
            self.send_header('Content-Length','0')
            self.end_headers()
            return
        if path.endswith('/'):
            path += 'index.html'
        code = 200
        if path=='health':
            body, mime = b'ok', 'text/plain'
        elif path=='art':
            try:
                game_id = parse_qs(url.query).get('id',[''])[0]
                if not re.fullmatch(r'[0-9]{1,16}', game_id):
                    return self.send_error(400)
                query = parse_qs(url.query)
                cover = query.get('cover',[''])[0]
                if not re.fullmatch(r'[a-f0-9]{32,64}[.](?:jpg|png|webp)',cover):
                    cover = ''
                body,mime,source = artwork(game_id,cover,query.get('scene')==['1'])
            except (OSError,KeyError,TypeError,ValueError):
                return self.send_error(404)
        elif path=='find':
            query = parse_qs(url.query).get('q',[''])[0][:100]
            try:
                data = dict(store.status(), players=players_list.status(),
                            drm=dict(forum_drm.status(), **(build_scan.status() if build_scan else {})),
                            results=[flagged(dict(r, key=norm(r['title']))) for r in store.search(query)])
            except (OSError,ValueError,KeyError,TypeError,json.JSONDecodeError):
                code, data = 502, dict(store.status(), error='GOG’s catalog could not be read. Try again soon.')
            body, mime = json.dumps(data).encode(), 'application/json'
        elif path=='profilestats':
            # Your profile's sample mode: up to 60 games as JSON [[id, minutes, title]], read against the catalog only
            # (no GOG request)
            try:
                games = json.loads(parse_qs(url.query).get('games',['[]'])[0])
                assert isinstance(games, list) and 0 < len(games) <= 60
                games = [dict(id=str(int(i)) if i is not None else '', minutes=int(m or 0), title=str(t)[:200]) for i, m, t in games]
            except (ValueError, TypeError, AssertionError):
                return self.send_error(400)
            data = dict(profile=library_stats(games))
            body, mime = json.dumps(data, separators=(',',':')).encode(), 'application/json'
        elif path=='pricehistory':
            game_id = parse_qs(url.query).get('id',[''])[0]
            if not re.fullmatch('[0-9]{1,16}', game_id):
                return self.send_error(400)
            if not price_history:
                code, data = 404, dict(error='This server keeps no price history.')
            else:
                data = price_history.history(game_id)
            body, mime = json.dumps(data, separators=(',',':')).encode(), 'application/json'
        elif path=='versions':
            ids = parse_qs(url.query).get('ids',[''])[0].split(',')
            if len(ids)>24 or not all(re.fullmatch('[0-9]{1,16}',i) for i in ids):
                return self.send_error(400)
            try:
                data = dict(versions=versions(ids))
            except (OSError,ValueError,KeyError,TypeError,AttributeError):
                code, data = 502, dict(error='GOG’s versions could not be read.')
            body, mime = json.dumps(data).encode(), 'application/json'
        elif path=='rankings':
            if not store.items:
                code, body = 503, json.dumps(dict(store.status(), error='GOG’s catalog is still being copied. Try again in a few minutes.')).encode()
            else:
                try:
                    body, etag = rankings()
                except Exception as e:    # a figure that can't be worked out must not drop the connection
                    sys.stderr.write(f'rankings: {type(e).__name__}: {e}\n')
                    code, body = 500, json.dumps(dict(store.status(), error='The figures could not be worked out.')).encode()
            if code==200:
                # A repeat visit costs nothing while the figures stand (W/: a proxy that compresses weakens the tag)
                if etag in [t.strip().removeprefix('W/') for t in self.headers.get('If-None-Match','').split(',')]:
                    self.send_response(304)
                    self.send_header('ETag',etag)
                    self.send_header('Cache-Control','no-cache')
                    self.end_headers()
                    return
            mime = 'application/json'
        elif path=='catalog':
            ids = parse_qs(url.query).get('ids',[''])[0].split(',')
            if len(ids)>50 or not all(re.fullmatch('[0-9]{1,16}',i) for i in ids):
                return self.send_error(400)
            body,mime=json.dumps(dict(catalog_pool.map(metadata,ids))).encode(),'application/json'
        elif path in ('api','unlocks'):
            try:
                query = parse_qs(url.query)
                user = query.get('user',[''])[0]
                name = username(user)
                data = breakdown(name) if path=='unlocks' else dict(name=name,platform='GOG',uid=name.lower(),**library(name))
                if path=='api':
                    data['profile'] = library_stats(data['games'])
            except HTTPError as e:
                code = e.code
                data = dict(error={403:'This library is private. Set Games to public on GOG.',404:'Profile not found. Check the username.',429:'GOG is busy. Please wait and try again.'}.get(code,'GOG could not load this profile. Try again later.'))
            except (OSError,KeyError,TypeError,AttributeError,json.JSONDecodeError):
                code, data = 502, dict(error='Could not read GOG’s public stats. Check your connection and try again.')
            except ValueError as e:
                code, data = 400, dict(error=str(e))
            body, mime = json.dumps(data).encode(), 'application/json'
        elif path in SITE:
            body, mime = (root/path).read_bytes(), mimetypes.guess_type(path)[0]
        else:
            return self.send_error(404)
        self.send_response(code)
        if path=='art':
            self.send_header('Content-Location', source)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Referrer-Policy','no-referrer')
        if path=='rankings' and code==200:
            self.send_header('ETag',etag)
            self.send_header('Cache-Control','no-cache')
        else:
            self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)

if __name__=='__main__':
    port = int(sys.argv[1] if len(sys.argv)>1 else os.environ.get('GOG_REPLAY_PORT') or 8769)
    bind = os.environ.get('GOG_REPLAY_BIND') or '127.0.0.1'
    print(f'Open {os.environ.get("GOG_REPLAY_ORIGIN") or f"http://127.0.0.1:{port}"}',flush=True)
    # Stop at once on SIGTERM too (podman stop, systemctl stop), not only Ctrl+C
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    ThreadingHTTPServer.daemon_threads = True
    if os.environ.get('GOG_REPLAY_CATALOG','1')!='0':
        store.start()
    if os.environ.get('GOG_REPLAY_PLAYERS_LIST','1')!='0':
        players_list.start()
    if os.environ.get('GOG_REPLAY_CATALOG','1')!='0' and os.environ.get('GOG_REPLAY_EXTRAS','1')!='0':
        extras.start()
    if os.environ.get('GOG_REPLAY_CATALOG','1')!='0' and os.environ.get('GOG_REPLAY_DRM','1')!='0':
        forum_drm.start()
        if build_scan:
            build_scan.start()
    ThreadingHTTPServer((bind,port),Handler).serve_forever()

"""A public GOG profile's games read against the server's catalog copy, for the Stats chapter of Your profile:
what the library is worth today, how much of it is played, where it runs, its genres and ratings against GOG's whole
catalog, the games on the players' list or with DRM reported, and well-rated games in the player's genres they don't
own. Everything comes from data the server already holds: no request to GOG. Standard library only.
"""
from collections import Counter
from statistics import median_low
from store import core, norm


def owned_items(games, catalog):
    """Each owned game's catalog product: by product id, else by title without edition words. Several owned
    products of one game (editions, a pack and its game) count once."""
    by_id = {it['id']: it for it in catalog.items}
    found, missing = {}, []
    for g in games:
        it = by_id.get(str(g.get('id')))
        if not it:
            status, it = catalog.match(g.get('title') or '')
            it = it if status == 'match' else None
        if not it:
            missing.append(g.get('title') or '')
            continue
        key = core(it['key'])
        old = found.get(key)
        minutes = g.get('minutes') or 0
        if old:
            old[1] += minutes
        else:
            found[key] = [it, minutes, g]
    return list(found.values()), missing


def card(it, extra=''):
    return dict(t=it['title'], u=it['url'], c=it['cover'], r=round(it['rating'] / 10, 1) if it['reviews'] else None,
                n=it['reviews'], y=it['release'][:4], x=extra)


def profile_stats(games, catalog, issues, reported, files):
    """games: the profile's [{id, title, minutes, …}]. issues(key), reported(key) and files(item): the players' list,
    the forum's DRM list and the build scan (None when not scanned)."""
    if not catalog.items:
        return None
    owned, missing = owned_items(games, catalog)
    if not owned:
        return dict(owned=len(games), matched=0, missing=len(missing))
    items = [it for it, _, _ in owned]
    keys = {core(it['key']) for it in items}
    priced = [it for it in items if it['x'].get('base') is not None]
    played = [(it, m) for it, m, _ in owned if m]
    unplayed = [it for it, m, _ in owned if not m]
    hours = sum(m for _, m in played) / 60

    # The whole catalog, once per game (editions folded), to compare against
    every = {}
    for it in catalog.items:
        k = core(it['key'])
        if it['type'] == 'game' and (k not in every or it['reviews'] > every[k]['reviews']):
            every[k] = it
    allgames = list(every.values())

    def share(group, test):
        return round(100 * sum(1 for it in group if test(it)) / len(group), 1) if group else 0

    def genres(group):
        c = Counter(g for it in group for g in dict.fromkeys(it['genres']))
        return c, len(group)
    mine, n_mine = genres(items)
    theirs, n_all = genres(allgames)
    taste = [[g, n, round(100 * n / n_mine, 1), round(100 * theirs[g] / n_all, 1)] for g, n in mine.most_common(10)]

    def decade(it):
        y = it['release'][:4]
        return (y[:3] + '0s') if y.isdigit() and y >= '1980' else ('Before 1980' if y.isdigit() else '')
    decades = Counter(d for it in items if (d := decade(it)))
    decades_all = Counter(d for it in allgames if (d := decade(it)))
    rated = [it for it in items if it['reviews'] >= 10]

    def mean_rating(group):
        group = [it for it in group if it['reviews'] >= 10]
        return round(sum(it['rating'] for it in group) / len(group) / 10, 2) if group else None

    companies = {f: Counter(n for it in items for n in dict.fromkeys(it[f]) if n.strip()).most_common(5)
                 for f in ('developers', 'publishers')}
    flagged = [(it, issues(it['key'])) for it in items]
    flagged = sorted([(it, i) for it, i in flagged if i], key=lambda x: -x[0]['reviews'])
    drm = [(it, reported(it['key'])) for it in items]
    drm = sorted([(it, r) for it, r in drm if r], key=lambda x: -x[0]['reviews'])
    shipped = [(it, f) for it in items if (f := files(it))]
    scanned = sum(files(it) is not None for it in items)

    # Well-rated games in the player's three biggest genres that they don't own: 1,000 ratings or more, by rating
    top = [g for g, *_ in taste[:3]]
    picks = sorted((it for it in allgames if core(it['key']) not in keys and it['reviews'] >= 1000
                    and set(it['genres']) & set(top) and it['x'].get('base') is not None),
                   key=lambda it: (-it['rating'], -it['reviews']))[:8]
    by_minutes = sorted(owned, key=lambda o: -o[1])
    best_unplayed = sorted((it for it in unplayed if it['reviews'] >= 100), key=lambda it: (-it['rating'], -it['reviews']))[:6]
    kinds = Counter(k for _, i in flagged for k in dict.fromkeys(x['kind'] for x in i))

    return dict(
        owned=len(games), matched=len(items), missing=len(missing), missingTitles=missing[:12],
        value=sum(it['x']['base'] for it in priced), today=sum(it['x']['final'] for it in priced), priced=len(priced),
        free=sum(1 for it in priced if it['x']['base'] == 0),
        medianPrice=median_low([it['x']['base'] for it in priced if it['x']['base']] or [0]),
        hours=round(hours, 1), played=len(played), unplayed=len(unplayed),
        unplayedValue=sum(it['x']['base'] for it in unplayed if it['x'].get('base') is not None),
        perHour=round(sum(it['x']['base'] for it, _ in played if it['x'].get('base') is not None) / 100 / hours, 2) if hours >= 1 else None,
        linux=share(items, lambda it: 'linux' in it['os']), mac=share(items, lambda it: 'osx' in it['os']),
        linuxAll=share(allgames, lambda it: 'linux' in it['os']), macAll=share(allgames, lambda it: 'osx' in it['os']),
        achievements=share(items, lambda it: 'a' in it['x']['feat']), cloud=share(items, lambda it: 'v' in it['x']['feat']),
        onlyOnGog=sum('O' in it['x']['flags'] for it in items), goodOld=sum('G' in it['x']['flags'] for it in items),
        rating=mean_rating(items), ratingAll=mean_rating(allgames), rated=len(rated),
        taste=taste,
        decades=[[d, decades[d], round(100 * decades[d] / len(items), 1), round(100 * decades_all[d] / len(allgames), 1)]
                 for d in sorted(decades, key=lambda d: (d != 'Before 1980', d))],
        oldest=card(min((it for it in items if it['release'][:4].isdigit()), key=lambda it: it['release'], default=items[0])),
        companies=companies,
        mostPlayed=[card(it, f'{round(m / 60, 1)} hours') for it, m, _ in by_minutes[:6] if m],
        bestUnplayed=[card(it) for it in best_unplayed],
        topRated=[card(it) for it in sorted(rated, key=lambda it: (-it['rating'], -it['reviews']))[:6]],
        lowestRated=[card(it) for it in sorted((it for it in rated if it['reviews'] >= 100), key=lambda it: (it['rating'], -it['reviews']))[:4]],
        flagged=len(flagged), flaggedKinds=kinds.most_common(), flaggedGames=[card(it, ', '.join(dict.fromkeys(x['kind'] for x in i))) for it, i in flagged[:8]],
        drm=len(drm), drmGames=[card(it, r[0]['text'][:300]) for it, r in drm[:8]],
        shipped=len(shipped), scanned=scanned, shippedGames=[card(it, ', '.join(f'{k} ({n})' for k, n in f)) for it, f in shipped[:8]],
        picks=[card(it, '' if it['x']['final'] == it['x']['base'] else f'${it["x"]["final"] / 100:.2f} today, was ${it["x"]["base"] / 100:.2f}') for it in picks],
        pickGenres=top)

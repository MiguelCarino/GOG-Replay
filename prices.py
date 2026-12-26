"""Price history of GOG's catalog: after every complete copy, the prices that changed (US$, in cents), the products that
arrived, left or came back, in one SQLite file. Only changes are stored, so a year is a few MB.

Tables:
  copies    at (UTC, ISO), products, changes: one row per copy recorded
  products  id, title, type, first_seen, last_seen, missed (complete copies in a row without it), removed
  prices    id, at, base, final: a row when either price changes (both NULL: no price, e.g. not out yet)
  events    id, at, kind: added, removed (missing from 2 complete copies in a row), back
  meta      key, value: 'since', the first copy (its products are not 'added', they were already there)
Standard library only.
"""
import sqlite3, sys, threading
from datetime import datetime, timezone

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS copies(at TEXT PRIMARY KEY, products INTEGER, changes INTEGER);
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, title TEXT, type TEXT, first_seen TEXT, last_seen TEXT,
    missed INTEGER NOT NULL DEFAULT 0, removed TEXT);
CREATE TABLE IF NOT EXISTS prices(id TEXT, at TEXT, base INTEGER, final INTEGER, PRIMARY KEY(id, at)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS events(id TEXT, at TEXT, kind TEXT);
CREATE INDEX IF NOT EXISTS events_at ON events(at);
"""
GONE = 2    # complete copies in a row a product must be missing from before it counts as removed


class Prices:
    def __init__(self, path):
        self.db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.lock = threading.Lock()
        with self.lock:
            self.db.execute('PRAGMA journal_mode=WAL')
            self.db.executescript(SCHEMA)
            # The latest price of each product, so a copy only compares in memory
            self.last = {i: (b, f) for i, b, f in self.db.execute(
                'SELECT id, base, final FROM prices p WHERE at = (SELECT max(at) FROM prices WHERE id = p.id)')}
            self.since = (self.db.execute("SELECT value FROM meta WHERE key='since'").fetchone() or [''])[0]

    def record(self, items, at=None):
        """One complete copy: items as store.item() makes them (id, title, type, x.base, x.final)."""
        at = at or datetime.now(timezone.utc).isoformat(timespec='seconds')
        seen, changes = set(), 0
        with self.lock:
            db = self.db
            db.execute('BEGIN')
            try:
                first = not self.since
                known = {i: (missed, removed) for i, missed, removed in db.execute('SELECT id, missed, removed FROM products')}
                for it in items:
                    pid, x = it['id'], it.get('x') or {}
                    seen.add(pid)
                    price = (x.get('base'), x.get('final'))
                    if self.last.get(pid) != price:
                        db.execute('INSERT OR REPLACE INTO prices VALUES (?,?,?,?)', (pid, at, *price))
                        self.last[pid] = price
                        changes += 1
                    if pid not in known:
                        db.execute('INSERT INTO products VALUES (?,?,?,?,?,0,NULL)', (pid, it['title'], it['type'], at, at))
                        if not first:
                            db.execute('INSERT INTO events VALUES (?,?,?)', (pid, at, 'added'))
                    else:
                        if known[pid][1]:
                            db.execute('INSERT INTO events VALUES (?,?,?)', (pid, at, 'back'))
                        db.execute('UPDATE products SET title=?, type=?, last_seen=?, missed=0, removed=NULL WHERE id=?',
                                   (it['title'], it['type'], at, pid))
                for pid, (missed, removed) in known.items():
                    if pid in seen or removed:
                        continue
                    if missed + 1 >= GONE:
                        db.execute('UPDATE products SET missed=?, removed=? WHERE id=?', (missed + 1, at, pid))
                        db.execute('INSERT INTO events VALUES (?,?,?)', (pid, at, 'removed'))
                    else:
                        db.execute('UPDATE products SET missed=? WHERE id=?', (missed + 1, pid))
                db.execute('INSERT OR REPLACE INTO copies VALUES (?,?,?)', (at, len(items), changes))
                if first:
                    db.execute("INSERT OR REPLACE INTO meta VALUES ('since', ?)", (at,))
                db.execute('COMMIT')
            except BaseException:
                db.execute('ROLLBACK')
                self.last = {}    # reloaded below: the rolled-back rows must not be taken as recorded
                raise
            finally:
                if not self.last:
                    self.last = {i: (b, f) for i, b, f in db.execute(
                        'SELECT id, base, final FROM prices p WHERE at = (SELECT max(at) FROM prices WHERE id = p.id)')}
            if first:
                self.since = at
        print(f'prices: {changes} changes over {len(items)} products', file=sys.stderr, flush=True)
        return changes

    def history(self, pid):
        """One product's prices and events, oldest first."""
        with self.lock:
            prices = [list(r) for r in self.db.execute('SELECT at, base, final FROM prices WHERE id=? ORDER BY at', (pid,))]
            events = [list(r) for r in self.db.execute('SELECT at, kind FROM events WHERE id=? ORDER BY at', (pid,))]
            copies, last = self.db.execute('SELECT count(*), max(at) FROM copies').fetchone()
        return dict(id=pid, since=self.since, copies=copies, lastCopy=last, prices=prices, events=events)

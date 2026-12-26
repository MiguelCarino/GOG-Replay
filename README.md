# True GOG

An unofficial fan site about GOG at https://gog.carino.systems: a short guide to what GOG offers (DRM-free games, offline installers, GOG Galaxy, the Preservation Program, the Dreamlist, refunds) with links to GOG's main pages, and tools for your own library. The guide also weighs GOG's strengths against its gaps, including games whose GOG versions lag behind other stores, with counts from the players' public spreadsheet. `/compare/` compares GOG with Steam first, then the Epic Games Store, the Microsoft Store and Xbox app, itch.io and the publishers' launchers (DRM, installers, refunds, launcher platforms, sharing, mods, subscriptions) in one table, from the stores' own pages as checked on 22 December 2026 (the figures are written into the page with their date; update them from the spreadsheet's Stats row). `/stats/` counts GOG's whole catalog: growth, game ages, Linux and Mac, Galaxy features, ratings, prices, the players' list and companies, all worked out from the daily catalog copy (`/rankings`, recomputed when a copy changes, with an ETag so a repeat visit costs nothing). The guide is `index.html` and `site.css`. Not affiliated with GOG.

## Search

`/search/` searches every game and pack in GOG's store. The server copies GOG's catalog every 6 hours (`GOG_REPLAY_COPY_HOURS`) from the catalog API GOG's store pages use (`store.py`, about 8,650 products in 88 gzip-compressed pages of 100, games and packs copied apart, about a minute per copy, counted against the same limit on requests to GOG). Store dates of products added before 2015 are corrected from GOG's product ids, which ran in order until then. Until the first copy is complete, a search asks GOG's catalog directly. Titles match without regard to case, accents, apostrophes, ™ and ®, a leading "The" or Roman numerals II to IX, and shorter titles and games with more GOG reviews come first. When nothing matches, the page explains the Dreamlist and links to a Dreamlist search for that title (`https://www.gog.com/dreamlist/?title=…`). The guide's search box opens Search with its title. Set `GOG_REPLAY_CATALOG=0` to skip the copies.

Each result also shows its installer version on GOG, per system when they differ. The page asks `/versions?ids=` (up to 24 ids) after the results show; the server reads GOG's product data with downloads in one request, keeps each answer 12 hours, and answers only for ids in the catalog copy. GOG files some games as a pack of one (Cyberpunk 2077): such a pack shows its game's version, read from the pack's contents (one more request per pack, kept while the server runs). A bundle of several games, an online-only game and a game not out yet show none.

## The players' list in Search and Check

The server also copies the players' public spreadsheet of games whose GOG versions fall short of other stores (`store.py`, `PlayersList`: its CSV export, once a day; a short or broken copy keeps the old one). A game matches by its title, or by its title without edition words; about 95% of the list matches a GOG title, and the rest isn't flagged rather than guessed. Search results and Check rows on the list show a "Players' list" mark with the kinds of issue (missing updates, languages, DLC, features, soundtrack, Linux or Mac builds, region locking), the details on hover in Search and in an expandable list in Check, and a link to the list with its last update date. Check counts them and adds them to its CSV export. Set `GOG_REPLAY_PLAYERS_LIST=0` to skip the copy.

For Stats only, the server also reads a few figures beyond the catalog (`store.py`, `Extras`, ten minutes after the first catalog copy, one request a second): the number of DLC, GOG's 100 bestsellers and the Dreamlist's totals, most-wanted games and success stories once a day (5 requests), and products per language, per country and bestseller prices in eight countries once a week (59 requests). These APIs are undocumented: a block that fails keeps its last value, or is left out of the page. Set `GOG_REPLAY_EXTRAS=0` to skip them.

## DRM

GOG sells games DRM-free, but some keep parts behind Galaxy, an account or an online check, and some builds still carry another store's files. Search marks both (`drm.py`):

- **Reported DRM:** the GOG forum's [list of singleplayer games with DRM](https://www.gog.com/forum/general/drm_on_gog_list_of_singleplayer_games_with_drm), kept by a player, read once a week (one request). Each entry is matched to the catalog by title (the longest part of the entry that names a GOG game, with edition words folded), and the card shows a "DRM reported" mark with the entry's own words on hover. About 41 of its 44 entries match a game on GOG; a few name games or DLC GOG no longer sells.
- **Files in GOG's build:** with a data folder (`GOG_REPLAY_DATA`), the server reads the file names of each game's current public Windows build from GOG's public build lists (English or language-free depots, old and new build formats) and notes files from other stores and anti-cheat kits: Steam's API and client, Epic Online Services, Easy Anti-Cheat, BattlEye, Ubisoft Connect, SecuROM, Denuvo. A file doesn't prove DRM: many builds carry `steam_api64.dll` and never use it, so the card says "Ships …", not "has DRM". The crawl is slow on purpose (one request every 2 seconds, about 4 per game, most-reviewed games first; a pack is read through the games it holds) and each game is checked again after 30 days, or sooner when its build changed. Results are kept in `builds.sqlite`. Only names are read, never the files themselves, so DRM built into a game's executable, such as Steam's DRM wrapper (SteamStub), can't be seen.

`GOG_REPLAY_DRM=0` skips both.

## Price history

With a writable data folder (`GOG_REPLAY_DATA`), the server keeps GOG's US prices over time (`prices.py`, `prices.sqlite` there): after every complete copy it stores each price that changed (base and final, in cents), each product that arrived, and each that went missing from two complete copies in a row (and when it came back). Only changes are kept: the first copy is about 1.6 MB, and a year a few more. A copy every 6 hours catches sales that last a day or more. `/pricehistory?id=<product id>` answers with that product's prices and events, oldest first, and the date recording began. Without a data folder nothing is kept and that address answers 404.

## Check a list

Search's list mode (`/search/#list`; `/check/` leads there) takes a list of game titles, pasted or from a text or CSV file (a column headed title, name or game, else the first), and checks each against the catalog copy: on GOG, a possible match to verify, or not on GOG with a link to a Dreamlist search for that title. Games found on GOG show their cover. Lines copied from a games page that aren't titles (play times, dates, buttons) are skipped, and up to 3,000 titles are checked at once. Edition words at the end of a title don't count ("Fallout: New Vegas" is on GOG as "Fallout: New Vegas Ultimate Edition"). With a public GOG username it also marks the games already in that library, by GOG ID or by title. Nothing is read from Steam or any other store: a Steam library can be copied from your own games page while signed in. Results export as CSV. The server answers `POST /match` with `{"titles": [...], "gog": "optional username"}`.

# Your profile (GOG Replay)

Your profile is at `/replay/` (its files are in `replay/`; the nav calls it Your profile): stats and a replay of a public GOG profile.

## Stats

The Stats chapter reads the profile's games against the server's catalog copy (`owned.py`; no request to GOG): each owned game is found by its GOG ID, or by its title without edition words (GOG files some games, like Cyberpunk 2077, as packs), and editions count once. It shows what the library is worth at full price and at today's US prices, hours played, games never played and their worth, the cost per hour played, Linux and Mac shares, the average GOG rating, achievements and cloud saves, and tags such as Only On GOG, each against GOG's whole catalog; genres and release decades against the catalog; the most played, the best rated never played and the highest rated games; the games on the players' list, on the GOG forum's DRM list and, with a data folder, those whose build ships files from other stores; and picks: games with 1,000 or more ratings in the profile's three biggest genres that it doesn't own. Games GOG no longer sells, or sells only in packs, are counted apart. `/api` carries it as `profile`; the samples ask `GET /profilestats?games=[[id, minutes, title], …]` (up to 60 games).

Use it at https://gog.carino.systems/replay/, or run your own copy: `python3 -B server.py` from this directory using Python 3.10 or newer. On Windows use `py -B server.py`. Open http://127.0.0.1:8769 (the guide; Replay is at /replay/) and leave the terminal running. Stop with Ctrl+C. An optional port number can follow server.py.

Enter up to five public GOG usernames or profile URLs. Select a player to view their replay. Shared games are matched by GOG ID among games with recorded time. Different editions can yield different matches. The samples use fictional statistics.

## Achievements

The all-time total comes directly from GOG's public profile. The games at 100% are a separate count. If the profile total is unavailable the app labels its fallback as games with unlocks. The yearly total and highlights use individual public unlock timestamps in UTC, even when a game was played again later.

The server checks up to 100 games reporting positive achievement progress per profile with three concurrent requests. It compares the number of dated unlocks with the public profile total. If the numbers differ or the profile total is missing, the year view marks the breakdown as partial and shows a lower bound or a dash. The all-time total remains independent of that limit. Per-game percentages are lifetime progress.

## Hours and images

Games are grouped by their most recent reported session in UTC. Hours include lifetime minutes for those games. Earlier years can lose games as they are replayed. The month chart counts latest sessions only. A coverage warning appears when GOG lists more titles than it returns.

Choose Covers or Screenshots to change the featured tiles. Click a tile for its artwork and game details. Export replay exports the selected player, period and artwork as PNG, JPG or WebP. Image sources links to original GOG files. If no cover is available the app tries a screenshot or background. The original dusk landscape is the final fallback.

The server logs request paths without their queries, so no usernames, reuses library results for three minutes, caches achievement details in 15-minute intervals and retains limited artwork in memory. No API key or sign-in is required. Space Grotesk is bundled under OFL.txt.

## Replay chapters

Activity shows UTC unlock days and a clock with local and UTC options. These are achievement times, not play sessions. Timeline has three views. Years places each game in the year of its latest recorded session with its lifetime hours, counts achievements by UTC unlock date, and lists the games with the most unlocks in years without latest sessions. Choose a year card to open that year's replay. With several players, a table shows each player's most played game per year. Play spans draws a bar for each game from its first dated achievement to its latest recorded session, so play may have started earlier. Games without dated achievements appear as a dot. A selected period shows the games active in that year, and the 30 most played appear first. Unlock story steps through exact unlock timestamps. GOG does not report playtime per year, so neither view estimates it. Trophies can be sorted and searched. GOG supplies rarity percentages, icons and descriptions.

Gaming DNA reads primary genres, release dates, developers and modes from GOG for up to 50 top games. The personality is an informal estimate. A top-three share of at least 70% yields the loyalist, otherwise six or more primary genres yields the explorer, and other classified libraries yield the specialist. Universe and Library share the selected period, search, activity, genre, decade and sort order. The first game on each page sits in the center of the Universe. Select any orbiting game to see its release date, studio and stats. A colored arc indicates achievement progress. Use the arrows to browse beyond the first 19 games. Shuffle backlog chooses a matching title with no visible activity.

Catalog details load in batches of 12 when browsing. The Playtime breakdown reads dates for visible rows. Dates use the calendar day of the global release supplied by GOG. Games with missing dates are marked Undated and appear last in both release sorts. Missing stats do not establish that a game has never been played.

Head to head compares playtime or achievement progress for all tracked games, titles shared by two or more players, or games everyone played. Export comparison uses the same filter and metric. Games are ordered by player count and then total time. The opening and closing totals cover the full period. Open the comparison details for shared playtime, awards, a radar using the first eight genres across each player's top 20 games, and shared multiplayer ideas from checked catalog tags. Compatibility uses the intersection divided by the union of tracked GOG IDs. Tags do not guarantee that online services still operate.

History is disabled by default. Start tracking separately for each real profile to save a daily snapshot on visits in this browser's local storage. Use the same address and port for later visits. Only positive minute changes for titles visible at both ends count toward time gained. This does not recreate activity between visits. Pause or delete snapshots under History.

Export replay offers six themes and seven layouts. Yearbook includes dated achievements and milestones. Years puts every year of the player's replay on one still poster, as in Timeline › Years: games last played each year with lifetime hours, the year's unlocks and its top three games, with the selected period outlined. It uses the latest 24 years, the chosen palette and Hide username. The design, game count and period don't change it, and animations use the other layouts. Use the download link or save the displayed preview from its context menu. The sample data is fictional. For large or private libraries some details can be unavailable. Artwork, game data and public achievement records come from GOG. The server uses Python's standard library and can be stopped with Ctrl+C.

## Poster designer

Choose Export replay, then pick Original, Comic Clash, Vinyl Club, Travel Journal or Neon Horizon. Each supports six formats and six palettes. Galaxy uses each design's signature colors. Hide username removes the profile name from the poster and its download filename. The comparison export uses numbered players when Hide username is selected. The switch resets on reload. The underlying dashboard, game selections and statistics remain visible.

If a profile or Games list is private, the form identifies the affected entries and links to https://www.gog.com/en/account/settings/privacy in a new tab. After updating visibility, submit the same form again.

## Exporting stills and silent clips

Select 1–12 featured games in the report or export dialog. Period and game count are synchronized. The headline totals cover the selected period's full data. If fewer games are available, the export uses the available titles. Library-only entries have no reported time. Still images are encoded by the browser as PNG, JPG or WebP.

Choose MP4, WebM or GIF in either export dialog. Select a design and open Animation artwork to add your own JPG, PNG or WebP per game. Artwork is center-cropped and kept only in this tab until removed or reloaded. Without custom artwork the app samples the selected GOG cover or screenshot at 12 × 12 pixels and uses its dominant hue in an original scene. Unavailable or neutral artwork falls back to a title-based palette. Full GOG images appear in still posters and on the dashboard. Dashboard transitions respect reduced motion, and hidden tabs pause animation previews. Choose Render and then Download. Changing a setting discards the previous render. Replay clips run six seconds plus the selected time per game. H.264 MP4 and VP9 WebM use 24 fps. GIF loops at 10 fps and half resolution. None has an audio track.

Animation encoding needs FFmpeg with libx264, libvpx-vp9 and GIF support on the server's PATH. The browser sends temporary JPEG frames only to this local server, which encodes them, returns the output and removes the temporary file. Use http://127.0.0.1:8769 or http://localhost:8769. No FFmpeg installation is needed for stills.

## Universe exports and keyboard navigation

Open Universe, filter or sort the library, and select a game. Export Universe freezes the visible page of up to 19 games with that game highlighted. The image includes the current page number, period, matched game count, achievement rings and selected game details. PNG, JPG and WebP stills use GOG artwork when available. Silent MP4, GIF and WebM tours move the spotlight to each game in turn. Each game gets 2, 3 or 5 seconds. The side panel shows the title, release date, playtime, achievement percentage and last recorded session where available. Hide username and the palette apply to both.

Use Left and Right to switch chapters and Down to enter the content. In the Universe, arrows select neighboring planets and Enter opens the selected game. Escape returns from the grid to the chapter bar. Shift + Left or Right changes Universe and Library pages. Arrow keys keep their usual behavior in fields and menus. Use Tab and Shift + Tab to reach any control. Player comparison can be collapsed above the chapter bar.

## Whole-library exports

In Universe, open Export Universe and choose Entire library under Include. This uses all games returned by GOG in descending playtime order, including games without recorded activity, regardless of dashboard filters. For PNG, JPG or WebP the ZIP contains one map per 19 games and a UTF-8 Library.csv with one row per title. Missing fields are blank. The preview shows the first map. The standard Current page option keeps the dashboard filters and highlights the selected game.

Choose MP4, GIF or WebM in Export Universe or Export replay to make one continuous silent library tour. Select Entire library and set the time per game. Long libraries can take several minutes to render. MP4 is recommended for long tours since GIF files can become very large. The browser sends up to 48 frames at a time to a single local FFmpeg process. Keep the tab open while rendering. Cancel render stops the job. Abandoned encoding sessions expire after two minutes of inactivity.

Under Animation artwork, choose multiple JPG, PNG or WebP images or a folder. Name files by game title or numeric GOG ID, for example 2125022825.png. Use IDs for ambiguous titles. Matches are shared across animation exports until cleared or the tab reloads. The batch importer fits images to 960 pixels on the longest edge or 480 for batches over 40 files. The individual picker supports up to 1200 pixels. Games without a match use original scenery. The first 19 games use GOG-derived colors where available and later games use cached colors or a title-based palette.

## Hosting a copy

The page cannot run on a static host such as GitHub Pages: GOG's profiles and API do not answer other websites, so every profile, image and catalog request goes through `server.py`. The GitHub Pages copy sends visitors to https://gog.carino.systems.

The `Containerfile` builds the server with FFmpeg (Debian's, which includes libx264):

```bash
podman build -t localhost/gog-replay .
podman run -d -p 127.0.0.1:8114:8769 -e GOG_REPLAY_ORIGIN=https://gog.example.org -e GOG_REPLAY_DATA=/data -v gog-data:/data:U --read-only --tmpfs /tmp localhost/gog-replay
```

Put a web server with HTTPS in front of it that passes the `Host` header unchanged. `GOG_REPLAY_ORIGIN` is the public address: exports are accepted from that page as well as from `127.0.0.1` and `localhost`. The server sends at most eight requests to GOG at once for all visitors together (`GOG_REPLAY_GOG_CONNECTIONS`), so add per-address limits in the web server too: one profile can mean over a hundred GOG requests. `GOG_REPLAY_BIND` and `GOG_REPLAY_PORT` choose where it listens, and `/health` answers `ok`. Exports can upload up to 160 MB and take two minutes, so allow that on `/encode`.

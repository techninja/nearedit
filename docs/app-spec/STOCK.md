# Found Pictures — Stock Stills with Their Credits

Narration without enough footage to cover it is the commonest hole in a
video. NearEdit can look for a picture in open collections, bring it into
the project, move over it slowly, and — the part people forget — keep
track of **where it came from and what is owed for it**, so the credits
write themselves.

```text
search a provider ─► pick ─► the file is copied into the project, its source
written beside it ─► a clip on the timeline carries the credit ─► the export
writes the credits, and says what the licences ask for
```

**Local first.** Nothing leaves the machine until someone searches; then
the search words go to the provider that was asked, and nowhere else. A
picture that was picked is a file in the project folder like any other:
the project works offline, and the credit cannot get lost.

What is built is everything below the interface: the model
(`src/utils/stock/`, pure, the editor and the server read the same code),
the clip's `credit` and its operations (`src/utils/edl/`), the providers
and routes (`src/api/stock/`), the credits file of a render, the credits
card of every brand kit, and `nearedit credits`. The search panel, the
credit fields of the inspector and the export dialog's switch come on top
of it — [what they need](#for-the-interface) is at the end.

## Providers

A provider answers two questions — *what do you have for these words?* and
*give me this one* — behind one interface (`src/api/stock/providers/`):

| Provider | Key | What it has |
| -------- | --- | ----------- |
| `openverse` | none | Openly licensed pictures gathered from many collections, each with its licence and creator. Openverse does not verify what it gathers: the licence and the source page are always shown |
| `wikimedia` | none | Wikimedia Commons: free licences and the public domain |
| `nasa` | none | NASA's image library — generally not under copyright; no endorsement may be implied |
| `unsplash` | `UNSPLASH_ACCESS_KEY` | Unsplash photos, under its own licence. Its API rules are followed: the photographer and Unsplash are credited with links, and each use is reported to it |
| `pexels` | `PEXELS_API_KEY` | Pexels photos, under its own licence |

A provider without its key is listed as unavailable, with what to set. Keys
live in the server's environment and are never sent to the browser. A
provider is a module (`common.js` § Provider): another is added by writing
one like the five that ship and listing it in `providers/index.js`.

What each service asks of an application, and how it is met:

- **Openverse** (`api.openverse.org`): anonymous use within the limits it
  sends with every answer (seen: 100 requests a minute and 1000 a day for
  one address — shared by everyone behind the same address), pages of 20.
  Its terms: say that the search was made using Openverse and is not
  endorsed by it (the provider's `note`), scrape nothing, attribute works.
  Licences are chosen with its own `license` filter.
- **Wikimedia Commons** (`commons.wikimedia.org`, the MediaWiki Action
  API): a descriptive User-Agent — **with a contact in it a client may ask
  200 times a minute, without one 10**; requests one after the other;
  thumbnails only in its standard widths (330 for results, 3840 for the
  file), taken from the API. The creator is credited, not the uploader.
  The API cannot choose by licence: results that may not be offered are
  left out by NearEdit and counted (`hidden`) — and most of Commons is
  share alike, so a default search shows few of a page's twenty.
- **NASA** (`images-api.nasa.gov`): no key, no stated limit. NASA is named
  as the source ("Image: NASA/…"), nothing may suggest its endorsement
  (the `note`), and a picture that belongs to someone else is marked only
  in words — a result whose credit or description mentions a copyright,
  Getty Images or "courtesy of" is not offered.
- **Unsplash** (`api.unsplash.com`): the key goes in the `Authorization`
  header to that host only; results are shown from Unsplash's own address
  (`thumbUrl`, hotlinked as its guidelines demand); once a picture was
  copied into a project its `download_location` is asked, which is how a
  download is reported; the credit links the photographer and Unsplash
  with `utm_source=<UNSPLASH_APP_NAME>&utm_medium=referral`. 50 requests
  an hour for a new key.
- **Pexels** (`api.pexels.com`): the key in the `Authorization` header; a
  prominent link to Pexels wherever its results are shown (the `note`
  "Photos provided by Pexels" and `home`); "Photo by … on Pexels" linked
  to the photo's page. 200 requests an hour, 20 000 a month.

The keyed two were built to their published documentation and tested
against stand-ins; [STOCK-SETUP.md](./STOCK-SETUP.md) is how to get a key
and check them against the real services.

A found item, whatever the provider (`normalizeItem`):

```json
{ "provider": "openverse", "id": "…", "title": "Foggy forest", "creator": "A. Person",
  "creatorUrl": "https://…", "pageUrl": "https://…", "thumbUrl": "https://…",
  "width": 4000, "height": 2667, "license": "cc-by-4.0", "licenseUrl": "https://…" }
```

Every field is there; text a provider does not have is `''`, a size it
does not know `0`. `thumbUrl` is the provider's own address: the browser
loads results from the provider, not through NearEdit.

## Licences

`licenseFacts(id)` (`src/utils/stock/licenses.js`, pure) says what a
licence asks for: **attribution**, **share alike**, **non-commercial**,
**no derivatives** — with its plain `name`, the `url` of its terms and a
`note`. An id is `cc-by-4.0`, `cc-by-sa-3.0-de` (kind, version, a
country's port), `cc0-1.0`, `pdm-1.0`, `public-domain`, or a provider's
own terms: `unsplash`, `pexels`, `nasa`.

- A search shows by default only what may be used in a video that is
  edited and may earn money: public domain, CC0, CC BY, and the providers'
  own licences. CC BY-SA can be switched in (the finished video then has to
  carry the same licence — the picker says so); non-commercial can be
  switched in with a visible mark; **no-derivatives pictures are never
  offered**, because cropping and moving over a picture changes it — and
  never fetched either, should someone ask for one by id.
  `mayOffer(id, { shareAlike, nonCommercial })` is the rule.
- An unknown licence is treated as asking for everything, and is not
  offered.
- `attribution` is also true for `unsplash` (its API terms ask for the
  credit, the licence itself does not), `pexels` ("whenever possible") and
  `nasa` (named as the source). Only the public domain and CC0 owe nothing.

## In the project

Picking a picture copies it to `<project>/stock/<provider>-<id>.<ext>` (the
largest rendition up to 3840 wide) and writes its source into the file's
sidecar:

```json
{ "source": { "provider": "openverse", "id": "…", "title": "Foggy forest",
    "creator": "A. Person", "creatorUrl": "https://…", "pageUrl": "https://…",
    "license": "cc-by-4.0", "licenseUrl": "https://…", "fetchedAt": "2026-11-28T12:00:00Z" } }
```

- The file is written beside under a hidden name and renamed when it is
  whole; a fetch that fails leaves nothing. It is told as a picture by its
  first bytes — JPEG, PNG, WebP or GIF — never by what the sender calls it.
- Where a provider has renditions the one at most 3840 wide is taken
  (Wikimedia, NASA, Unsplash). A JPEG or PNG that still arrives wider is
  made 3840 wide with FFmpeg; a WebP, a GIF or a picture that needs
  turning stays as it came.
- The media list gives the `source` with the file — only on files that
  have one — so the bin can show it. Fetching the same item again finds
  the file that is there, and asks nobody.
- `source` outlives the rest of a sidecar: analysis is discarded when the
  file changes, where the file came from is not.
- A source can be written by hand for a file NearEdit did not fetch:
  `PUT /sidecar` with `{ "source": { "title": …, "creator": …, "license": …,
  "pageUrl": … } }`.

## In the document

A clip carries its credit:

```json
{ "sourceFile": "/project/stock/openverse-abc.jpg", "timelineStart": 12, "timelineEnd": 17,
  "credit": { "title": "Foggy forest", "creator": "A. Person", "provider": "openverse",
              "license": "cc-by-4.0", "licenseUrl": "https://…", "url": "https://…" } }
```

`title`, `creator`, `creatorUrl`, `provider`, `license`, `licenseUrl`,
`url` — only the parts that say something are stored, as text cut to its
limit and web addresses (`http`, `https`) and nothing else
(`cleanCredit`). `license` is a licence id, or words of one's own ("Used
with permission"). Any clip may carry one: a picture, footage, music.

- Placing a file that has a `source` gives the clip its credit
  (`insertMedia`; the picture and the sound of a video both); so the
  document says what it owes even where the sidecars are not at hand.
  `attachCredits(edl, mediaItems)` does the same for a document that was
  made another way — a director's assembly, a script: every clip
  **without** a credit gets the one its file asks for, and none is ever
  replaced.
- A credit can be written by hand for anything — a friend's photograph,
  licensed music — and edited or removed: `setCredit(edl, clipIds, credit
  | null)`, one step for any number of clips. `updateClip` cannot write
  it. It survives split, trim, slip, move and copy; a clip relinked to
  another file (`updateClip` with `sourceFile`) loses it — the credit was
  for the file it played.
- `credits(edl, { range })` lists what the timeline owes, each source once,
  in the order of first appearance, with the clips that use it (`clips`),
  whether its licence **requires** the credit (`required` — also true when
  the licence is not known or not named), its plain `licenseName`, and
  `shareAlike`, `nonCommercial`, `noDerivatives`. Only clips that are seen
  or heard count: a muted track owes nothing.
- `creditsStatement(credits(edl))` is the plain statement for an export:
  how many sources must be credited and that the file or the card gives
  the credit, which works are share alike or non-commercial, and which
  licences NearEdit cannot read.
- `creditsText(edl, { format, heading, range })` writes them as people
  expect to read them — title, creator, source, licence — as `txt` or `md`:

```text
Credits

“Foggy forest” by A. Person — CC BY 4.0 — https://…
“Earthrise” — Image: NASA/Bill Anders — https://images.nasa.gov/details/…
Photo by Jeff Sheldon (https://unsplash.com/@…?utm_source=…) on Unsplash (https://unsplash.com/?utm_source=…)
Photo by Joey Farina on Pexels — https://www.pexels.com/photo/…

Pictures may have been cropped, resized or moved over for this video.
```

Parts that are missing are left out and the line still reads. The last
line is there when a Creative Commons work is among them: those licences
ask that changes are indicated. In Markdown the title, the creator and
the licence are links.

## Where the credits go

- **A credits file beside the video.** The render job's `credits: 'txt' |
  'md'` writes `<name>.credits.txt` (or `.md`) from `creditsText` — of the
  whole timeline, or of the part a range render shows — and names it in
  its result (`credits`, `creditsUrl`). It is served and deleted with the
  video, like subtitles. Asked for when nothing is owed, the render warns
  and writes no file. The export dialog switches it on by itself when the
  timeline owes any.
- **A credits card.** Every complete brand kit has a tenth element,
  `credits` (a segment): a heading (`title`), six credits each in a slot
  of its own (`c1` … `c6`) and a `note`. `insertCredits(edl, kit, { title,
  note })` places it after everything else from the timeline's credits —
  each as two short lines, the work and then its licence and the site it
  is from, no web address — or refreshes the one that is there, wherever
  it was moved and keeping what a person wrote in its heading. More than
  six credits go on further cards, shared evenly (fifteen: three cards of
  five), each held 2.5 s plus 1.2 s a credit. Fewer credits take cards
  away again; nothing owed takes the card away. `creditCards(edl)` finds
  them.
- **A plain statement at export**: which pictures' licences require
  attribution, and that the credits file or card is how it is given
  (`creditsStatement`). NearEdit never blocks an export over a licence; it
  makes it hard to forget.

## Server

| Method | Route | Purpose |
| ------ | ----- | ------- |
| GET | `/stock/providers` | `{ providers: [{ id, name, available, reason, needsKey, kinds, note, home }] }` |
| GET | `/stock/search?provider=&q=&page=&orientation=&licenses=` | `{ provider, items, page, pages, total, hidden }` — items as above |
| POST | `/stock/fetch` | `{ projectId, provider, id }` → `{ file, source, cached, warnings, media }`: the picture in the project, with its source written |

- `orientation`: `wide`, `tall`, `square` or nothing. `licenses`: `sa`
  and / or `nc` to switch those in (`licenses=sa,nc`). `page` from 1; a
  page holds up to 20. `hidden` counts the results of that page that were
  left out (licence, shape); `total` and `pages` are the provider's. The
  same search within five minutes asks the provider once.
- `media` is enough of a media item (`filePath`, `filename`, `type`,
  `width`, `height`, `source`) to put the picture on the timeline at once
  with `insertMedia`. `warnings` says what did not go as it should — that
  Unsplash could not be told of a download.
- Errors are `{ error, detail?, retryAfter? }` in plain words, never a
  stack: 400 a request that cannot be read, 403 an address that was
  refused, 404 no such provider, project or picture, 413 larger than
  40 MB, 422 not a picture or a licence that forbids changes, 429 the
  provider limits (with `Retry-After`), 502 the provider failed or did not
  accept the key, 503 a key is missing, 504 no answer in time.

Outbound requests go only to the provider's own hosts, over HTTPS, and to
the address a provider gives for a file, through the same guard web clips
use (`src/api/web/gate.js`): a private address is refused in every
disguise, every redirect is checked again, and the connection is made to
the address that was checked. A key is never sent along a redirect to
another host. What comes back must be a picture, of at most 40 MB, within
60 seconds; an API answer within 20.

`STOCK_USER_AGENT` sets how NearEdit names itself to providers. The
default is `NearEdit/<version>` and nothing else; Wikimedia asks for a
contact in it and allows much more with one. Where the server reaches the
internet through a proxy (`HTTPS_PROXY`, `NO_PROXY`), requests go through
it: the proxy then makes the connection, and the guard checks what a name
leads to on this machine — a name it cannot look up is left to the proxy,
a private address is refused all the same.

## The command line

`nearedit credits <edl.json> [--format txt|md] [-o file]` writes the
credits of a timeline (beside the document, `<name>.credits.txt`); when
no clip carries one it writes nothing and says so. `validate` warns for a
clip whose licence requires a credit it lacks — its file's sidecar names
a source under a licence that asks for one — for a credit that names
nobody under a licence that wants a name, and for a work that may not be
changed. `nearedit kit` lists the `credits` element like any other.

## In the editor

Pictures are found where the media is: the switch at the top of the Media
tab turns the bin from **Project files** to **Find pictures**, and so does
the command *Find pictures…* (`Alt+I`, `stock.find`, in both keymaps),
which also puts the keyboard in the search box. The interface is
`src/utils/stockUi/` with `<stock-panel>`, `<stock-search>`,
`<stock-results>`, `<stock-tile>`, `<stock-detail>`, `<stock-mark>`,
`<credit-inspector>` and `<stock-credits-option>`.

**Searching.** The form holds the words, the provider, the shape and two
licence switches, and under them one line that says what a search sends:
the words go to the chosen provider, and the small pictures of its answer
are loaded by the browser from where that provider keeps them — nothing
else, and nothing before *Search* is pressed.

- **Provider**: the five of `GET /stock/providers`. One without its key is
  listed as "needs a key"; chosen, the panel shows the server's `reason`
  (what to set) and cannot search. The choice is kept on this computer
  (`localStorage.nearedit_stock`).
- **Shape** starts on the timeline's own — wide, tall or square — until
  somebody chooses another, or "Any shape".
- **Share alike** and **Non-commercial** are off, are not remembered, and
  say what switching them on means — in a line under the switch while one
  is on.
- New words, or another provider, wait for *Search*. The shape and the
  switches ask the same provider the same words again at once.

**Results** are a grid of thumbnails in the timeline's proportions — two
across in a 280 px panel. Each is shown from the provider's own address
(`thumbUrl`, with `referrerpolicy="no-referrer"`: the provider does not
learn where the editor runs) and says who made it and, as a mark, under
which licence:

| Mark | Tone | Means |
| ---- | ---- | ----- |
| `Public domain`, `CC0` | green | Owes nothing; a credit is kept all the same |
| `CC BY`, `NASA`, `Unsplash`, `Pexels` | blue | Asks for a credit |
| `CC BY-SA`, `CC BY-NC`, `CC BY-NC-SA` | amber | Asks for more than a credit |

Hovering a mark shows the plain sentence of what the licence asks for;
choosing a tile — a click, or the keyboard — shows it in the line under
the grid, with the title, the creator and their page, the size, the source
page and the terms. Arrow keys move over the grid by the rows as they lie,
Home and End jump, Enter picks. Above the grid: the provider, the words
and how much it found. Below: what the page left out ("3 hidden on this
page because their licence does not allow use in an edited video" — or
their shape, for providers that cannot search by it — and what may show
more), the pager, and the provider's `note` with the link to its `home`,
as Openverse and Pexels require.

| The provider | The panel |
| ------------ | --------- |
| finds nothing | "Nothing found for …" |
| limits (429) | A note, not an error: the server's words with a countdown; *Search again* is offered when the wait is over |
| fails | The server's message and detail, and *Try again* |
| cannot be listed | The reason, and *Try again* |

**Picking** is one action: the plus on a tile, a double click, Enter, the
*Add* button, or dragging the tile to the timeline. The picture is copied
into the project (`POST /stock/fetch`; a bar moves while it is, since
nobody knows how far a download is) and then, as one undo step:

- it starts at the edit cursor, on **a track above the picture** that
  shows there — the lowest free one, or a new track right above that
  picture, so titles and the logo stay in front. Where nothing shows, it
  takes the lowest free track (`trackAbovePicture`);
- it lasts 5 s and has a slow move over it (`transform.kenBurns`) whose
  direction changes from one picture to the next: zoom in, pan left, zoom
  out, pan right — never the move of the picture before or after it
  (`nextMove`);
- it is named by the picture's title, carries its credit (`insertMedia`),
  is selected, and the cursor goes to its end: the next pick follows it.
  Pictures picked while others are still being copied queue up one after
  the other.

A drag lands where the timeline shows it would — the time under the
pointer, on the video track under it — and leaves the cursor alone. A
provider that limits a fetch gives the same note with a countdown; a
failed fetch says why and offers *Try again*; nothing is placed and
nothing half-copied is left. A tile whose picture is in the project wears
a tick, one that could not be copied a warning mark. A touch screen has no
drag: there the plus and *Add* are the way.

**In a short or narrow panel** — a phone's sheet, a low dock — the form
scrolls away with the results, and an answer is scrolled into view when
less than a row and a half of it would show. Below 24 rem of height the
line about the chosen picture is its title and *Add*; an "i" beside the
title opens the rest above it, so the button never moves under a finger.

**In the bin** a picked picture is a file like any other (`stock/…`), with
a mark that names where it is from; the quick look shows its source — who,
which licence, the page. The bin's search finds it by its title and
creator too.

**Inspector ▸ Credit** shows what the selected clips owe — *Title*,
*Creator*, *Source* (the page), *Licence*, and under *More* the creator's
page, the licence's terms and where it was found — each with a button that
opens what it links to. Any clip can be given one by hand: the group is
there, folded, for clips without a credit.

- Leaving a field writes it (`setCredit`): one undo step, for every
  selected clip, each keeping its other parts. Fields the clips differ in
  read "Mixed". A credit emptied of title, creator, licence and page is
  removed, as *Remove* does.
- The licence is typed as people write it — `CC BY 4.0`, `cc0`, a Creative
  Commons address — or as words of one's own ("Used with permission").
- A line says whether the credit is a must: "This credit is required by
  CC BY 2.0…", "Public domain: no credit is required…", or that NearEdit
  cannot read the licence and treats the credit as required; share alike
  and non-commercial are named.
- A clip without a credit whose file names a source offers *Put the
  credit back*.

On the timeline a clip with a credit wears the badge **Credit**. It turns
into **Credit !** when the credit names neither a title nor a creator
under a licence that asks for them, or when a clip plays a file whose
licence asks for a credit and carries none.

**Exporting.** Each time the export dialog opens for a timeline that owes
credits, *Write a credits file* is on (`.txt`, or `.md` — the format is
remembered, switching the file off is not), and the dialog states what
`creditsStatement` says: how many sources must be credited, which are
share alike or non-commercial. The render is asked for `credits` only when
the part being rendered owes any. Nothing is ever refused; but when a
credit that is a must would go missing — no file and no credits card — a
note says so and offers to switch the file on, and when the credits card
has fallen behind the timeline a note offers *Update the credits card*.
The finished export offers the file: *Download credits*, and *Copy* for a
description box.

**The credits card** is the *Credits* tile under Create ▸ Brand ▸
Segments. Pressing it, or dropping it on the timeline, calls
`insertCredits` instead of placing an element to type into: the card goes
after everything else, filled in from the timeline, or — when it is there
— is brought up to date. When the card no longer lists what is owed the
Brand section says so and offers *Update credits*; while credits are owed
and there is no card it says where to get one.

## For the interface

- **Providers**: `GET /stock/providers` once; show `note` beside a
  provider's results (Openverse and Pexels require theirs) with a link to
  `home`; an unavailable provider shows `reason`.
- **Results**: `thumbUrl` straight in an `<img>` (Unsplash requires its
  own address); the licence from `licenseFacts(item.license)` — `name`,
  and marks for `shareAlike` and `nonCommercial`; `pageUrl` as "source".
  A page can come back with few items or none while `pages` says there
  are more: say how many were `hidden` and offer the switches.
- **Picking**: `POST /stock/fetch`, then `insertMedia(doc, answer.media,
  opts)` — the clip has its credit. It can take as long as a download;
  429 carries `retryAfter` seconds.
- **The inspector**: `clip.credit` read, `setCredit` to write; an empty
  form removes it.
- **Export**: `credits(doc).length` switches the credits file on;
  `creditsStatement` is the text; `insertCredits(doc, kit)` behind a
  button, and again before an export when the card is there. In the Create
  tab the `credits` tile should call `insertCredits`, not `insertElement`.

## Limits

- Stills only: no stock video or music yet.
- The credit is as good as the provider's data; Openverse and Wikimedia
  pass on what their sources say, and NASA marks other people's pictures
  only in words.
- The credit is not drawn over the picture while it shows — only in the
  credits card and file.
- Wikimedia and NASA cannot be searched by licence or shape: what does
  not fit is left out of a page after it was fetched, so pages are uneven.
- A picture found through Openverse is the file Openverse points at —
  for Flickr usually 1024 pixels wide, not the original.
- Adding the tenth element changed the revision of every built-in kit:
  element clips made before it are called out of date once, and updating
  them changes nothing they show.
- Keyed providers were built to their published interfaces and checked
  against stand-ins; see [STOCK-SETUP.md](./STOCK-SETUP.md) for checking
  them with a real key.

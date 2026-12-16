# Found Pictures — Keys, and Checking the Keyed Providers

[STOCK.md](./STOCK.md) describes found pictures. Three of the five
providers — Openverse, Wikimedia Commons, NASA — need nothing set up.
**Unsplash** and **Pexels** need a key of your own. This page is how to get
one, where to put it, and a short checklist for seeing each provider work
against the real service: NearEdit's code for those two was written to
their published documentation and tested against stand-ins only, because
no key was at hand when it was built.

## Getting a key

**Unsplash.** Join as a developer at <https://unsplash.com/developers>,
open **Your apps**, press **New Application** and fill in what it asks
for. The application has an **Access Key** — that is the one NearEdit
needs; its Secret Key is not used. A new application is in *demo mode*:
50 requests an hour, meant for trying things out. *Apply for production*
on the same page raises that to 1000 once Unsplash has looked at how the
application follows its guidelines. Picture files themselves do not count
against the limit.

**Pexels.** <https://www.pexels.com/api/> → **Get Started**, with a Pexels
account; the key is free. When this was written (28 November 2026) that
page said that *new API key issuance is currently paused*: a key you
already have works, a new one may have to wait. The default limit is 200 requests an hour and 20 000 a
month; Pexels lifts it free of charge for applications that credit it.

Both services give a key to **a person or a company for their own
application** and forbid passing it on. That is why NearEdit ships none:
each installation uses the key of whoever runs it.

## Setting them

In the server's environment — with `npm start`, a `.env` file beside
`package.json` is read:

```text
UNSPLASH_ACCESS_KEY=<your access key>
UNSPLASH_APP_NAME=<the name you gave the application at Unsplash>
PEXELS_API_KEY=<your key>
STOCK_USER_AGENT=YourStudio/1.0 (you@example.org)
```

- `UNSPLASH_APP_NAME` goes into the links of every Unsplash credit
  (`utm_source=…&utm_medium=referral`), as its terms ask; `nearedit` when
  not set.
- `STOCK_USER_AGENT` is how NearEdit names itself to every provider.
  Without it that is `NearEdit/<version>`, with no contact in it.
  **Wikimedia** asks for a contact — a web address or an e-mail address of
  yours — and allows a client that names one 200 requests a minute
  instead of 10. Put your own there; NearEdit has no way to know it.
- Restart the server. `GET /api/stock/providers` lists both as
  `available: true`; a key is never in any answer.

Keys are read by the server only. They are sent to `api.unsplash.com` and
`api.pexels.com` in a request header, never to the browser, never in an
address, and never along a redirect to another host.

## Checking a provider against the real service

Start the server, have a project, and take its id from `GET /api/projects`.
Each check is one or two requests — well inside every limit.

### Unsplash

```text
curl 'http://localhost:3000/api/stock/search?provider=unsplash&q=forest&orientation=wide'
curl -X POST http://localhost:3000/api/stock/fetch -H 'content-type: application/json' \
  -d '{"projectId":"<id>","provider":"unsplash","id":"<an id from the search>"}'
```

- [ ] The search answers items; each has `license: "unsplash"`, a
  `creator`, and a `creatorUrl` and `pageUrl` that end in
  `utm_source=<your app name>&utm_medium=referral`.
- [ ] `thumbUrl` is an `images.unsplash.com` address with an `ixid` in it
  and opens in a browser. (Unsplash counts a view when it is shown.)
- [ ] The fetch answers `cached: false` and `warnings: []`; the file is in
  `<project>/stock/unsplash-<id>.jpg`, at most 3840 pixels wide, and
  `<file>.nearedit.json` holds the `source`.
- [ ] On the photo's page at Unsplash the download count has gone up by
  one a little later — the report through `download_location` arrived. A
  warning "Unsplash could not be told of this download" means it did not.
- [ ] The same fetch again answers `cached: true` and is not reported
  again.
- [ ] `nearedit credits` on a document that places the file writes
  `Photo by <name> (<profile link>) on Unsplash (<link>)`; with
  `--format md` both are links.
- [ ] With a wrong key the search answers 502 "Unsplash did not accept the
  key (401). Check it." After more than 50 requests in an hour: 429 in
  plain words.

### Pexels

```text
curl 'http://localhost:3000/api/stock/search?provider=pexels&q=forest&orientation=tall'
curl -X POST http://localhost:3000/api/stock/fetch -H 'content-type: application/json' \
  -d '{"projectId":"<id>","provider":"pexels","id":"<an id from the search>"}'
```

- [ ] The search answers items with `license: "pexels"`, the photographer
  as `creator`, their profile as `creatorUrl`, the photo's page as
  `pageUrl`, and a `thumbUrl` on `images.pexels.com` that opens.
- [ ] The fetch puts the original in `<project>/stock/pexels-<id>.<ext>`
  (made 3840 wide when it is a wider JPEG or PNG) with its `source`.
- [ ] `nearedit credits` writes `Photo by <name> on Pexels — <photo page>`.
- [ ] With a wrong key: 502 "Pexels did not accept the key". Pexels does
  not document what its refusals look like; if the message reads oddly,
  the place to adjust is `providerError` in `src/api/stock/errors.js`.

### The three without a key

`provider=openverse`, `wikimedia`, `nasa` in the same two requests. For
Wikimedia set `STOCK_USER_AGENT` first; without a contact, expect 429
"Wikimedia Commons is limiting requests" after a handful of searches.

## What the services ask of an application

| Rule | Where it is met |
| ---- | --------------- |
| Unsplash: keys stay confidential | Server environment only; `Authorization` header to `api.unsplash.com` |
| Unsplash: photos are shown from its own addresses (hotlinking) | `thumbUrl` is the address Unsplash gave. **The interface must show it unchanged** |
| Unsplash: a download is reported | `download_location` is asked after a picture was copied (`src/api/stock/pick.js`) |
| Unsplash: the photographer and Unsplash are credited, with referral links | The clip's credit and `creditsText`; the credits card names both without links |
| Unsplash: no use of its name or logo as the application's own; nothing that replicates Unsplash | NearEdit searches for a timeline; it is not a client for Unsplash |
| Pexels: a prominent link to Pexels where its results are shown | The provider's `note` and `home`. **The interface must show them** |
| Pexels: credit photographers where possible | The clip's credit and `creditsText` |
| Pexels: no copy of its core function, no wallpaper application | As above |
| Openverse: say the search was made using Openverse and is not endorsed by it | The provider's `note`. **The interface must show it** |
| Wikimedia: a User-Agent that names the application and a contact | `STOCK_USER_AGENT` — yours to set |

Whoever holds the key has agreed to the service's terms: read them once —
<https://unsplash.com/api-terms>, <https://help.unsplash.com/en/articles/2511245-unsplash-api-guidelines>,
<https://www.pexels.com/api/documentation/#guidelines>. A video that goes
out with Unsplash or Pexels pictures should carry the credits file or the
credits card.

## What could not be checked when this was built

- **Unsplash and Pexels against the real services**: no key. Requests,
  headers, the reading of answers, the reported download and the refusal
  messages follow the documentation and were run against stand-ins
  (`src/api/stock/providers/keyed.test.js`, `fetch.test.js`). The Pexels
  stand-ins are the examples of its documentation; the Unsplash photo is
  written to the documented shape. Whether the real answers hold a
  surprise is what the checklists above are for.
- **How each refuses a wrong or missing key, or a request over the
  limit**: Unsplash documents `{ "errors": [...] }`; Pexels documents only
  the 429. The messages NearEdit gives for 401, 403 and 429 do not depend
  on the body.
- **Wikimedia's answer to one file by id**: Wikimedia limited the address
  NearEdit was built from after one search (429 — that answer is a test
  fixture now), so the stand-in for that request was cut from the recorded
  search answer. It is the same module and the same fields.
- **Unsplash's production review**: it looks at an application's
  attribution, hotlinking and download reporting on screen — that is the
  interface's part.

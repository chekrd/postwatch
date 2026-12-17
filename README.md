# Postwatch

New Anthropic and Claude blog posts in one list, with an unread count in the macOS menu bar. A single-user app that
runs on your Mac.

The posts sit on three sites with no shared feed. Postwatch reads four sources every 3 hours and keeps every post it
has seen:

| Source | Read from |
| --- | --- |
| Anthropic news | `anthropic.com/listing/news/default/<page>` (JSON behind the site's "See more" button) |
| Anthropic research | `anthropic.com/listing/research/default/<page>` (includes engineering posts) |
| claude.com articles | `claude.com/resources/articles/rss.xml` |
| claude.dev | `claude.dev/rss.xml` |

The two Anthropic endpoints are undocumented. After a long pause the app pages back through them until it reaches a
post it knows (5 pages at most). An empty or unexpected answer counts as a failure, and a failing source shows a
warning on the page and in the menu.

## Use

- Unread posts have a dot and a bold title; read posts are grey. A click on a title opens the post and marks it read.
  The dot toggles read, **Mark all read** clears the rest.
- The ✕ marks a post as skipped (not going to read it): it stops counting as unread, is struck through, and stays
  under **Skipped**. Opening it later makes it read.
- The star marks a post useful. **Useful** lists those; the search box looks through titles and summaries.
- Posts are never deleted. On the first run each source loads its newest page only (about 120 posts in all), and
  posts older than 14 days start read.
- No notifications are sent.

## Run it

```sh
pnpm install
pnpm start        # http://127.0.0.1:7460
pnpm check        # types, lint, tests
```

pnpm downloads the pinned Node (see `devEngines` in `package.json`), so the Mac needs no Node of its own.

`POSTWATCH_DATA_DIR` and `POSTWATCH_PORT` change where the database lives (default
`~/Library/Application Support/postwatch`) and the port. `POSTWATCH_SWIFTBAR_REFRESH=0` stops the server from asking
SwiftBar to redraw the menu.

## Service and menu bar

```sh
pnpm service:install     # registers dev.postwatch, starts it now and at login, links the SwiftBar plugin
pnpm service:restart     # also :status, :uninstall
```

The service runs this checkout with pnpm's Node, restarts it if it exits, and logs to `server.log` in the data
directory. Run `pnpm service:restart` after pulling.

`install` links `scripts/postwatch.1m.sh` into `~/.config/swiftbar` (`POSTWATCH_SWIFTBAR_DIR` changes it). The plugin
shows the unread count, **Open posts** and **Mark all read**, and a warning per failing source. The server builds the
menu text at `/swiftbar`; whenever the unread count changes it runs
`open -g "swiftbar://refreshplugin?name=postwatch"` so the count updates at once.

To start, restart and read the log from a general SwiftBar app menu that lists apps as `name|label|port|log|kept`,
add:

```text
Postwatch|dev.postwatch|7460|$HOME/Library/Application Support/postwatch/server.log|kept
```

## API

| Route | Does |
| --- | --- |
| `GET /` | the page; `?view=unread\|useful\|skipped`, `&source=<id>`, `&q=<search>` |
| `GET /go/<id>` | marks the post read, redirects to it |
| `POST /api/posts/<id>` | `{"read": true, "useful": false, "skipped": false}`, every key optional |
| `POST /api/read-all` | marks every post read |
| `GET /swiftbar` | the menu in SwiftBar's format |
| `GET /api/status` | unread count, per-source last success and last error |
| `POST /api/refresh` | fetches every source now |

The server answers only on `127.0.0.1` and refuses requests made under another host name or from another origin.

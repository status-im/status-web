# Universal links and app associations

Which `status.app` paths the Status mobile apps claim, and how the association files that grant them
are served. The files are
[`public/.well-known/apple-app-site-association`](../public/.well-known/apple-app-site-association)
for iOS and [`public/.well-known/assetlinks.json`](../public/.well-known/assetlinks.json) for
Android, both served with a JSON content type by [`next.config.mjs`](../next.config.mjs).

The web team owns these files; the Status app team owns the paths in them. A new deep link in the app
only reaches the app once the matching path lands here, so every change comes from a request on the
app side.

## How iOS uses the file

iOS fetches `https://status.app/.well-known/apple-app-site-association` when the app installs, then
matches every tapped `status.app` link against the `components` list of the app's bundle ID. The
first matching component wins: an entry without `exclude` opens the app, an entry with
`"exclude": true` sends the link to Safari, and a link that matches nothing also goes to Safari.

On iOS 14 and later, devices fetch the file through Apple's CDN (`app-site-association.cdn-apple.com`),
which caches it and refreshes on its own schedule, so a deploy can take hours or days to reach
devices that already have the app installed.

The file must be valid JSON served over HTTPS with no redirect. It carries no signature, so Branch's third-party
[AASA validator](https://branch.io/resources/aasa-validator/) is the quickest check after a deploy.

`components` patterns are not path segments: `*` matches any run of characters and `?` matches one,
so `/wallet/*` covers everything under `/wallet` but not `/wallet` itself, and `/settings` matches
only that exact path. Each path therefore needs its own entry.

## Claimed paths

The same list applies to both app IDs, `8B5X2M6H2Y.app.status.mobile` for the App Store build and
`8B5X2M6H2Y.app.status.mobile.pr` for PR builds. Keep the two blocks identical; a path added to one
of them only works on that build.

Sharing links. Only `/c/*`, `/cc/*`, `/u/*` and `/m/*` have a preview page on the web; the others
return 404 in a browser:

| Path    | Opens             |
| ------- | ----------------- |
| `/c/*`  | Community         |
| `/cc/*` | Community channel |
| `/u/*`  | User              |
| `/p/*`  | Private chat      |
| `/b/*`  | Browser           |
| `/cr/*` | Community request |
| `/g/*`  | Group chat        |
| `/m/*`  | Message           |

Navigation links, which move the app to a section, a setting or a wallet action:

| Path                      | Opens                 |
| ------------------------- | --------------------- |
| `/home-page`              | Home                  |
| `/wallet`, `/wallet/*`    | Wallet                |
| `/market`                 | Market                |
| `/browser`                | Browser               |
| `/communities-portal`     | Discover communities  |
| `/chats`                  | Messages              |
| `/ac`                     | Activity centre       |
| `/contact-requests`       | Contact requests      |
| `/profile`                | Own profile           |
| `/settings`               | Settings              |
| `/settings/profile`       | Profile settings      |
| `/settings/password`      | Password settings     |
| `/settings/keycard`       | Keycard settings      |
| `/settings/notifications` | Notification settings |
| `/send`                   | Send                  |
| `/swap`                   | Swap                  |
| `/buy`                    | Buy                   |
| `/receive`                | Receive               |

`/` is excluded, so the home page stays a web page on iOS. Every path the list does not mention,
including the whole marketing site and the help centre under `/help`, opens in the browser as before.

## Overlap with website routes

Most navigation paths have no route on the website. `/wallet` and `/profile` do have one: both are
301 redirects to the help centre in the `redirects()` block of
[`next.config.mjs`](../next.config.mjs), `/wallet` to `/help/wallet` and `/profile` to
`/help/profile`, together with their `/:slug+` variants.

On iOS with the app installed those two links now open the app instead of following the redirect.
That was already the case for everything under `/wallet/*`. The help centre pages keep their
canonical `/help/...` URLs, which are not claimed, so the content stays reachable everywhere.

The navigation paths with no website route return the 404 page in a browser. Serving something
better there, a page that offers the app or the matching help article, is a web-side decision and not
part of the association files.

## Android

[`assetlinks.json`](../public/.well-known/assetlinks.json) grants
`delegate_permission/common.handle_all_urls` to four packages, the current `app.status.mobile` and
its `.pr` build plus the legacy `im.status.ethereum` pair. Android has no per-path list: the app
declares its own intent filters and this file only vouches for the signing certificates. Paths added
for iOS need no change here.

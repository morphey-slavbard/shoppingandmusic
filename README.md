# Shop your sound

A localhost-only, Muse-first feasibility experiment. The first phase sends a
manually authored artist-inspired shopping brief to your real Dynamic Yield
Shopping Muse catalogue. Spotify login displays your top tracks, and an explicit
"Shop my artists" action builds a brief from selected artist names.
The app does not invent products or infer personal clothing preferences.

## Run locally

Requires Node.js 24+ and npm. The dev/start scripts use Node's `--use-system-ca`
flag so HTTPS calls trust certificates installed in the operating system,
including managed corporate certificate authorities. TLS verification stays on.

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open http://127.0.0.1:3000. Without DY configuration, submissions display an
explicit setup error.
If `.env.local` already exists, edit it instead of overwriting it.

## Obtain DY access

1. Obtain access to a DY Experience OS site with Shopping Muse enabled. If you
   do not have a site, contact DY or your organisation's DY administrator;
   this repository cannot provision the service.
2. Configure and activate a clothing product feed and Shopping Muse campaign.
3. Under Settings > API Keys, create a **server-side** key with the permissions
   required to serve Shopping Muse. This needs Admin + code editing access.
4. Set `DY_API_KEY`, `DY_REGION` (`EU` or `US`) and `DY_PAGE_URL` in `.env.local`.
   The page URL must match your campaign targeting. Confirm these values with
   your administrator; a section ID alone is not the documented request selector.
5. Restart the app after changing environment variables.

The app uses `POST /v2/serve/user/agent`, selector `Shopping Muse`, and a
placeholder cart ID because cart actions are outside this demo. Confirm your
site's requirements with DY. Keys never go to the browser; `.env.local` is
ignored by Git. Do not paste keys into chat or commit them.

## Feasibility check

Submit an artist-inspired brief, then compare it with an explicit style brief.
For example, compare an Oasis-inspired request with a request for sporty track
tops and relaxed casual clothing. Check relevance, available catalogue items,
clarification questions and latency. An Adidas association is not guaranteed.

Prompts are limited to 250 characters. Every initial and follow-up request
appends "Return products now. No questions; assume missing details." (kept
short to leave room for outfit prompts).
The brief input reserves space for this instruction; longer briefs are rejected,
not silently truncated. The full submitted prompt is displayed with results.
This is a prompt instruction, not a guarantee that Muse can always return
products: catalogue gaps or unsupported requests can still produce none.
Follow-ups retain `chatId`; "New
conversation" omits it. DY user/session identifiers use HTTP-only, session
cookies; clear browser site data to remove them. No database or saved music
history is used. Current response blocks and the documented legacy widget shape
are supported. Unknown content, missing decisions and API failures are errors,
not synthetic recommendations.

Standard product feed fields `name`, `image_url`, `url`, `price`, and `currency`
are displayed when supplied; `dy_display_price` takes precedence when supplied.
Raw product data is available for inspecting feed
differences. Only HTTPS product/image links are rendered. Prices are shown as
provided, without assuming a currency. Click reporting and cart actions are not
implemented; do not use this prototype to measure DY campaign conversions.
The current feed supplies relative product URLs, so retailer links are not
rendered until a retailer base URL is established. Do not resolve those paths
against localhost or guess the retailer domain.

Live US-region smoke testing returned 24 products for "Show casual clothing",
19 products for a manually authored Oasis-inspired brief, and five trainers
for a follow-up using the same `chatId`. The browser rendered the collections
without warnings. This verifies connectivity and conversation handling, not
the accuracy of artist-to-fashion associations.

The consent checkbox starts unchecked. Each request explicitly sends
`user.active_consent_accepted`. Visitor/session cookies are used only when
checked. Changing the choice clears the local conversation; submitting an
opted-out request clears the local DY identifiers. The brief still goes to DY
when submitted. An artist-inspired brief includes selected artist names only.
DY cookie consent and the explicit action to send artist names are separate:
artist inspiration can work without visitor/session personalisation.

## Shop using your Spotify artists

The page is styled as a storefront ("Sound & Style"). When Spotify is not
connected, the hero shows a Connect Spotify call to action. Once connected, the
hero becomes an auto-scrolling carousel of your top tracks (artwork, title,
artist and a link back to Spotify) with a centred **Shop my artists** button.
The carousel pauses on hover/focus and becomes a static scrollable row when
the OS requests reduced motion. Recommendations appear below as product
collections. Writing or refining a prompt is optional, behind "Or write your
own prompt" in the hero and "Refine" above the results. The palette is
deliberately distinct from Spotify's branding.

Click **Shop my artists** after connecting to get a "Dress like …" gig outfit
for each of up to three artists. Choose Menswear, Womenswear or Any first.
Each artist gets its own Muse request, run in parallel:

> Men's gig outfit inspired by Oasis's style: tees, trousers, trainers or
> boots, a jacket. Clothing only, no merch. One line on the inspiration.

Muse typically returns one collection per garment type (for example Graphic
Tees, Straight Trousers, Trainers, Boots, Denim Jackets). The page assembles a
head-to-toe outfit from those collections: up to 2 jackets, 2 tops, 2 bottoms
and 2 pairs of shoes. Pieces are taken round-robin across collections for
variety and classified by the feed's `product_type`, `categories` or name.
Accessories and unclassified items are excluded, as are products whose
`categories` belong to the other gender when one is selected. Muse's reply
(minus trailing questions and markdown product tables) is shown as "The
inspiration". Every suggested product remains under "More options". If fewer
than three outfit pieces can be assembled, all of Muse's collections are shown
instead. Muse declines follow-up requests asking it to explain earlier results,
so the explanation request is part of each original prompt. Outfit composition
and explanations rely on prompt instructions and aren't guaranteed.
Refine applies to custom prompts; artist outfits each use a separate
conversation, so "Start over" resets them.
The button explicitly sends up to three unique artist names to DY; nothing is
sent automatically when tracks load. It starts a new Muse conversation,
fetches products immediately and displays the full prompt alongside results.
You can edit the brief or refine the recommendations afterward.

Artists follow the top-track order. Only complete names that fit the prompt
budget are included; duplicates and empty names are skipped. If no usable
artist name fits, the page displays an error rather than inventing a profile.
Track titles, artwork, Spotify IDs and tokens are never included in the Muse
request. Artist associations are creative inspiration, not established
personal shopping preferences.

The runtime requires `context.page.data`, including an empty array for the
homepage. Upstream validation messages and campaign warnings are displayed
instead of a generic error. `W004` with no variation means DY reported an
internal campaign error: check Muse configuration and feed readiness in
Experience OS, and contact DY support if it persists.

## Connect your Spotify account

1. Reuse your existing Personal-tier Spotify developer app. Ensure you meet
   current Premium/access requirements and your account is allowlisted.
2. Add exactly `http://127.0.0.1:3000/api/spotify/callback` to the app's redirect
   URIs. Existing Postman callbacks can remain.
3. In your ignored `.env.local`, set `SPOTIFY_CLIENT_ID`, paste your client secret
   into `SPOTIFY_CLIENT_SECRET`, and set the redirect URI above. Do not paste the
   secret into chat, browser code or version control.
4. Restart with `npm run dev`, open **http://127.0.0.1:3000** (not localhost),
   then click **Connect Spotify** and approve `user-top-read`.

The login uses server-side Authorization Code with PKCE and a random,
10-minute, HTTP-only state cookie. State is verified before exchanging any
code, including when access is denied. Only `user-top-read` is requested.
Tokens stay in server memory; the browser receives only an opaque session ID.
No refresh tokens are retained. Reconnect when the access token expires or the
server restarts. This in-memory session store is for a single local server,
not serverless/multi-instance hosting.

The page displays
`GET /v1/me/top/tracks?time_range=medium_term&limit=10` and unique artist names.
These are affinity-ranked tracks, not liked songs. Artwork and track names
include Spotify attribution and links back to Spotify. No playback is provided.
Disconnect deletes local tokens and clears the displayed tracks. To revoke
Spotify's grant as well, remove the app at https://www.spotify.com/account/apps/.

If the page reports missing configuration, fill in `.env.local` and restart.
If login reports an invalid redirect URI, check exact spelling and port in both
the Dashboard and local configuration. If port 3000 is occupied, stop only your
own conflicting server or deliberately update the registered URI, local URI
and server port together. A 403 can mean account eligibility, allowlisting
or scope restrictions.

If approval returns you to "Connect Spotify", check the displayed login error.
For certificate-chain errors, restart via `npm run dev` so Node loads trusted
system certificates. Do not use `NODE_TLS_REJECT_UNAUTHORIZED=0`. Development
effect replays preserve callback errors even after removing them from the URL.

This integration is a local technical experiment. Confirm applicable platform
terms before public use of Spotify-derived shopping personalisation; localhost
or personal use is not an automatic exemption.

## Validation

```sh
npm test
npm run lint
npm run typecheck
npm run build
```

Tests use mocked HTTP responses to check protocol handling, not recommendation
quality. The live smoke test above used the configured DY catalogue.

## Security and publishing

All credentials live only in `.env.local`, which `.gitignore` excludes (`.env*`
except `.env.example`). The repository contains no API keys, client secrets,
tokens or account identifiers; `.env.example` holds blank placeholders.

Before pushing, or if you fork this:

- Check `git status` and `git diff --cached` before every commit; never
  force-add `.env.local`.
- Push only your branch (`git push -u origin main`). Don't use `--all` or
  `--mirror`, which can include editor or tooling refs.
- If a secret is ever committed, rotate it immediately: Spotify Dashboard >
  **Rotate client secret**, or DY **Settings > API Keys**. Rewriting Git
  history is not enough once a secret has been pushed.
- Enable GitHub secret scanning and push protection on the repository.
- A Spotify client ID alone is not secret, but keep it in `.env.local` anyway.
  Your Spotify app's allowlist (User Management) limits who can log in while
  it is in Personal/development mode.

The app is designed for `127.0.0.1` only. Before hosting it anywhere, add
persistent session storage instead of the in-memory token map, serve over
HTTPS with secure cookies, add rate limiting to `/api/muse`, register the
hosted callback URL with Spotify, and review Spotify's developer terms for
the public use of Spotify-derived shopping personalisation.

## References

- [Shopping Muse API reference](https://dy.dev/reference/shoppingmuse)
- [Shopping Muse guide](https://dy.dev/docs/muse)
- [DY API keys](https://dy.dev/docs/api-keys)
- [Spotify top items](https://developer.spotify.com/business/documentation/web-api/reference/get-users-top-artists-and-tracks)
- [Spotify developer policy](https://developer.spotify.com/policy)
- [Spotify app setup](https://developer.spotify.com/personal/documentation/web-api/concepts/apps)
- [Spotify Authorization Code](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-flow)

# Sound & Style

**Dress like your band.** A local prototype that reads your Spotify top tracks
and asks Dynamic Yield **Shopping Muse** to build a gig-ready outfit (jacket,
tops, trousers, shoes) inspired by each of your favourite artists.

> **Status:** a local technical experiment that runs on `127.0.0.1` only. It is
> not a hosted service. Read [Security](#security) and
> [Limitations](#known-limitations) before sharing or deploying it.

---

## Contents

1. [How it works](#how-it-works)
2. [Prerequisites](#prerequisites)
3. [Quick start](#quick-start)
4. [Step 1: Install](#step-1-install)
5. [Step 2: Set up Spotify](#step-2-set-up-spotify)
6. [Step 3: Set up Dynamic Yield Shopping Muse](#step-3-set-up-dynamic-yield-shopping-muse)
7. [Step 4: Configure `.env.local`](#step-4-configure-envlocal)
8. [Step 5: Run the app](#step-5-run-the-app)
9. [Step 6: Test it end to end](#step-6-test-it-end-to-end)
10. [Automated checks](#automated-checks)
11. [Troubleshooting](#troubleshooting)
12. [What data goes where](#what-data-goes-where)
13. [Project structure](#project-structure)
14. [Design notes](#design-notes)
15. [Known limitations](#known-limitations)
16. [Security](#security)
17. [References](#references)

---

## How it works

```mermaid
sequenceDiagram
    actor User
    participant Browser
    participant App as Next.js server (127.0.0.1:3000)
    participant Spotify
    participant DY as Dynamic Yield Shopping Muse

    User->>Browser: Connect Spotify
    Browser->>App: /api/spotify/login
    App->>Spotify: Authorize (PKCE, scope user-top-read)
    Spotify-->>App: /api/spotify/callback?code=…
    App->>Spotify: Exchange code for token (server-side)
    App->>Spotify: GET /v1/me/top/tracks (top 10, ~6 months)
    App-->>Browser: Tracks shown in hero carousel

    User->>Browser: Shop my artists
    loop Up to 3 artists, in parallel
        Browser->>App: /api/muse (artist outfit prompt)
        App->>DY: POST /v2/serve/user/agent
        DY-->>App: Collections (tees, trousers, boots, jackets…)
    end
    App-->>Browser: "Dress like …" outfit per artist
```

1. You connect Spotify. The server fetches your **top 10 tracks** from roughly
   the last six months.
2. You click **Shop my artists**. For each of up to three artists, the browser
   sends a prompt like this to Shopping Muse:
   > Men's gig outfit inspired by Oasis's style: tees, trousers, trainers or
   > boots, a jacket. Clothing only, no merch. One line on the inspiration.
   > Return products now. No questions; assume missing details.
3. Muse returns collections grouped by garment type. The app assembles a
   head-to-toe outfit: up to **2 jackets, 2 tops, 2 bottoms, 2 shoes**. It shows
   Muse's one-line explanation and keeps every other suggestion under
   **More options**.

You can also skip Spotify and write your own prompt ("Or write your own prompt").

---

## Prerequisites

| Requirement | Notes |
|---|---|
| **Node.js 24 LTS** | Tested with v24.4. The scripts use `--use-system-ca` and `--experimental-strip-types`, which older versions may not support. Check with `node --version`. |
| **npm** | Comes with Node. Tested with npm 11. |
| **Git** | To clone the repository. |
| **Spotify account with Premium** | Spotify requires Premium to use the Web API with a developer app. |
| **Spotify developer app** | Free, created at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard). Covered in Step 2. |
| **Dynamic Yield Experience OS site** with **Shopping Muse enabled** | Needs an active product feed (ideally clothing), a published Shopping Muse campaign and a **server-side API key**. This repository cannot provision DY access; ask your DY administrator. |
| A modern browser | Chrome, Edge, Safari or Firefox. |

> You can test the Muse half without Spotify (custom prompts), but you need DY
> access to see any products.

---

## Quick start

For those already holding all the credentials:

```sh
git clone https://github.com/morphey-slavbard/shoppingandmusic.git
cd shoppingandmusic
npm install
cp .env.example .env.local      # then fill in the values (see Step 4)
npm run dev
```

Open **http://127.0.0.1:3000** (not `localhost`), click **Connect Spotify**,
choose Menswear, Womenswear or Any, and click **Shop my artists**.

---

## Step 1: Install

```sh
git clone https://github.com/morphey-slavbard/shoppingandmusic.git
cd shoppingandmusic
npm install
```

`npm install` may print peer-dependency warnings from the ESLint plugins; they
are harmless.

---

## Step 2: Set up Spotify

### 2.1 Create (or reuse) a developer app

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
   and log in.
2. Click **Create app** and fill in:
   - **App name:** for example `Sound and Style (local)`. Don't start it with
     "Spot" (Spotify branding rules).
   - **App description:** for example `Local prototype: artist-inspired outfit
     recommendations`.
   - **Redirect URI:** `http://127.0.0.1:3000/api/spotify/callback`
   - **Which API/SDKs:** tick **Web API**.
3. Accept the Developer Terms and click **Save**.

You can reuse an existing app instead; just add the redirect URI below.

### 2.2 Register the redirect URI exactly

In your app go to **Settings → Edit → Redirect URIs** and make sure this exact
value is listed:

```
http://127.0.0.1:3000/api/spotify/callback
```

- Use `127.0.0.1`. Spotify does **not** accept `localhost`.
- The port (`3000`) and path must match exactly, with no trailing slash.

### 2.3 Allow your test users

New apps are in Spotify's **Personal / development** tier, and only allowlisted
accounts can log in (up to 5).

1. In your app, open **User Management**.
2. Add each tester's **name** and the **email address of their Spotify
   account**.

If you skip this, login fails with an access error for anyone not listed.

### 2.4 Copy your credentials

From the app's **Basic Information** page, copy:

- **Client ID**
- **Client secret** (click **View client secret**)

You'll paste both into `.env.local` in Step 4. **Never commit the client secret
or paste it into chat, tickets or screenshots.**

---

## Step 3: Set up Dynamic Yield Shopping Muse

You need an Experience OS site where Shopping Muse is enabled. Work through
this with your DY administrator if you don't have admin rights.

### 3.1 Check the product feed

- The site needs an **active product feed**. For outfits, it should include
  clothing and shoes.
- The outfit builder works best when products include these feed fields:

  | Field | Used for |
  |---|---|
  | `name` | Product title and classification fallback |
  | `image_url` | Product image (must be HTTPS) |
  | `price`, `oldPrice`, `dy_display_price` | Price and "Reduced" badge |
  | `brand` | Shown above the product name |
  | `product_type` | Classifies pieces as jacket, top, bottoms or shoes (e.g. `T-Shirts`, `Pants`, `Boots`) |
  | `categories` | Classification, plus `Men` / `Women` gender filtering |
  | `url` | Product link (only absolute HTTPS URLs are linked) |

### 3.2 Check the Shopping Muse campaign

1. In Experience OS, find the **Shopping Muse** campaign and make sure it is
   **active/published**.
2. Check its **targeting**. The app sends `DY_PAGE_URL` as the page location,
   so the campaign must accept that URL. The simplest option for local testing
   is a campaign with **no URL/domain restriction**, with `DY_PAGE_URL` set to
   `http://127.0.0.1:3000/`.

### 3.3 Create a server-side API key

1. Go to **Settings → API Keys → New Key** (needs Admin + code-editing
   permissions).
2. Name it, for example `sound-and-style-local`.
3. Set **Source** to **Server-side**.
4. Under **ACL**, grant the permissions needed to serve experiences / Shopping
   Muse.
5. **Save** and copy the key.

### 3.4 Find your data centre

Your site is in either the **US** (`dy-api.com`) or **EU** (`dy-api.eu`) data
centre. Your administrator can confirm which. A wrong region typically shows
up as an authorisation error.

---

## Step 4: Configure `.env.local`

Copy the template and edit it:

```sh
cp .env.example .env.local
```

If `.env.local` already exists, edit it instead; `cp` would overwrite it.

| Variable | Required | Example | Description |
|---|---|---|---|
| `SPOTIFY_CLIENT_ID` | Yes | `3f2a…` | From your Spotify app's Basic Information. |
| `SPOTIFY_CLIENT_SECRET` | Yes | `9c1b…` | From **View client secret**. Keep private. |
| `SPOTIFY_REDIRECT_URI` | Yes | `http://127.0.0.1:3000/api/spotify/callback` | Must exactly match the Dashboard. The app only accepts `http://127.0.0.1:<port>/api/spotify/callback`. |
| `DY_API_KEY` | Yes | `abc123…` | Server-side DY key. Keep private. |
| `DY_REGION` | Yes | `US` or `EU` | Your site's data centre. |
| `DY_PAGE_URL` | Yes | `http://127.0.0.1:3000/` | Page location sent to DY; must satisfy the campaign's targeting. |

Example (placeholder values):

```dotenv
DY_API_KEY=your-server-side-dy-key
DY_REGION=US
DY_PAGE_URL=http://127.0.0.1:3000/

SPOTIFY_CLIENT_ID=your-spotify-client-id
SPOTIFY_CLIENT_SECRET=your-spotify-client-secret
SPOTIFY_REDIRECT_URI=http://127.0.0.1:3000/api/spotify/callback
```

`.env.local` is listed in `.gitignore`. **Restart the server after any change**;
Next.js only reads environment variables at startup.

---

## Step 5: Run the app

### Development (recommended for testing)

```sh
npm run dev
```

Then open **http://127.0.0.1:3000**.

- The dev server binds to `127.0.0.1` only, so it isn't reachable from other
  machines.
- It uses Node's `--use-system-ca`, so HTTPS calls to Spotify and DY trust
  certificates installed in your operating system. This matters on corporate
  networks that inspect TLS traffic. TLS verification stays on.

### Production build (optional)

```sh
npm run build
npm start -- --hostname 127.0.0.1
```

Without `--hostname 127.0.0.1`, `npm start` listens on all network interfaces.

### Using a different port

If port 3000 is taken, change **all three** together:

1. Run `npm run dev -- --port 3001`.
2. Set `SPOTIFY_REDIRECT_URI=http://127.0.0.1:3001/api/spotify/callback` (and
   `DY_PAGE_URL` if you use it for targeting).
3. Add the new redirect URI in the Spotify Dashboard.

---

## Step 6: Test it end to end

Work through these in order. Each has an expected result.

### A. Page loads (no credentials needed)

1. Open http://127.0.0.1:3000.
2. **Expect:** the dark "Dress like your *playlist*." hero, a **Connect
   Spotify** button and a three-step "how it works" section.

### B. Spotify login

1. Click **Connect Spotify**, log in if asked, and click **Agree** on Spotify's
   consent screen (the app only requests read access to your top items).
2. **Expect:** you return to the app. The headline changes to "Dress like your
   *band*." and your top tracks scroll across the hero, each with artwork,
   rank, title and artist.
3. Hover the carousel. **Expect:** it pauses.
4. Click a track. **Expect:** it opens in Spotify in a new tab.

### C. Artist outfits (the main flow)

1. Choose **Menswear**, **Womenswear** or **Any**.
2. Click **Shop my artists**.
3. **Expect:**
   - The page scrolls down and shows placeholder cards for up to three looks
     while Muse works (typically 10–20 seconds; the looks load in parallel).
   - Each look reads **"Dress like [artist]"**, with **The inspiration** (one
     line from Muse) and an outfit of up to 8 pieces tagged **Jacket**,
     **Top**, **Bottoms** or **Shoes**.
   - With Menswear or Womenswear selected, outfit pieces come from that
     department only.
   - **More options for this look** lists every product Muse suggested.
   - **How we asked** shows the exact prompt sent.
4. Click **Start over**. **Expect:** results clear.

### D. Custom prompt and refine (optional)

1. Click **Or write your own prompt** and enter, for example,
   `Relaxed 90s Britpop: track tops, straight denim and trainers`.
2. Click **Find clothing**. **Expect:** Muse's collections appear below.
3. Click **Refine**, enter `Only trainers`, and submit. **Expect:** results
   update within the same conversation.

### E. Consent checkbox (optional)

- **Unchecked (default):** requests are sent with DY visitor personalisation
  turned off, and no DY identifier cookies are stored.
- **Checked:** DY visitor/session identifiers are stored in HTTP-only cookies
  for this site and reused across requests. Changing the box clears results.

### F. Disconnect

1. Click **Disconnect Spotify** in the top navigation.
2. **Expect:** the carousel disappears and **Connect Spotify** returns. The
   server forgets the access token. To revoke Spotify's grant completely,
   remove the app at [spotify.com/account/apps](https://www.spotify.com/account/apps/).

### Testing with other people

The app only runs on `127.0.0.1`, so each tester runs it on their own machine:

1. Add the tester's Spotify email under **User Management** (Step 2.3).
2. Share the repository link (it contains no secrets).
3. Share credentials through a secure channel such as a password manager or
   your organisation's secrets tool, never email, chat or Git. Better still,
   give each tester their own Spotify app and DY key.
4. They follow Steps 1–6.

---

## Automated checks

```sh
npm test           # unit tests (Node test runner, mocked HTTP; no credentials needed)
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm run build      # production build
```

The tests cover Muse request and response handling, prompt length limits,
outfit assembly and gender filtering, and the Spotify OAuth state/PKCE flow.
They don't test recommendation quality, which depends on your live catalogue.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "Add SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and SPOTIFY_REDIRECT_URI…" | Missing values in `.env.local` | Fill them in and restart `npm run dev`. |
| "For this local demo, use http://127.0.0.1:3000/api/spotify/callback…" | Redirect URI isn't a `127.0.0.1` loopback URL with a port | Use the exact value from Step 2.2. |
| Spotify page says **INVALID_CLIENT: Invalid redirect URI** | Dashboard and `.env.local` don't match exactly | Compare character by character: scheme, `127.0.0.1`, port, path, no trailing slash. |
| "Open the app at http://127.0.0.1:3000 before connecting Spotify." | You opened `localhost:3000` | Use `http://127.0.0.1:3000`. |
| "Spotify login could not be verified or expired." | Login took over 10 minutes, or the host changed mid-login | Start again from `http://127.0.0.1:3000`. |
| "Spotify denied access. Check Premium eligibility, your app's user allowlist…" | Account not allowlisted, no Premium, or scope not granted | Add the account under User Management (Step 2.3); check Premium. |
| "Spotify rejected the app credentials." | Wrong client ID or secret | Re-copy from the Dashboard; rotate the secret if unsure. |
| "Node could not verify Spotify's certificate chain…" or "…certificate chain" in the hero | Corporate TLS inspection, server not started via npm scripts | Start with `npm run dev` (uses system certificates). **Never** set `NODE_TLS_REJECT_UNAUTHORIZED=0`. |
| "Your local Spotify session expired or the server restarted." | Tokens are in memory and last about an hour | Click **Connect Spotify** again. |
| Connected, but "Spotify didn't return any top tracks yet" | Not enough listening history | Listen for a while, then **Refresh tracks**. |
| "Shopping Muse is not configured…" | Missing `DY_*` values | Fill in Step 4 and restart. |
| "Shopping Muse returned HTTP 401/403… Check your server-side API key" | Wrong key, client-side key, missing ACL or wrong region | Use a **server-side** key with the right ACL; check `DY_REGION`. |
| "Shopping Muse returned HTTP 422… DY: …" | DY rejected the request; its reason is shown after "DY:" | Act on the DY message; usually configuration or targeting. |
| "No Shopping Muse variation returned. Check campaign targeting and activation." | Campaign inactive, or targeting excludes `DY_PAGE_URL` | Publish the campaign; relax targeting or change `DY_PAGE_URL`. |
| …with "W004: internal error was encountered in campaign" | Campaign or feed problem on the DY side, or an invalid API key | Check the key, then campaign/feed readiness; contact DY support if it persists. |
| "W042 … UserActiveConsent …" warning | Informational: consent box unchecked | Expected. Tick the box if you want visitor personalisation. |
| "Shopping Muse timed out." | Muse took more than 45 seconds | Retry; avoid many rapid requests. |
| "…HTTP 429… Rate limit reached" | Too many requests (limit about 1,000/min per section) | Wait and retry. |
| "We couldn't assemble a full outfit…" | Fewer than three pieces could be classified, e.g. the feed lacks `product_type`/`categories` | All Muse suggestions are still shown; improve feed attributes for better outfits. |
| Prices show as plain numbers | The feed has no currency or display price | Add `dy_display_price` or `currency` to the feed. |
| Product cards aren't clickable | The feed's `url` values are relative paths | Provide absolute HTTPS product URLs in the feed. |
| `EADDRINUSE` on port 3000 | Another process is using the port | Stop it, or follow "Using a different port" in Step 5. |

To restart cleanly: stop the server with `Ctrl+C`, run `npm run dev` again,
then refresh the browser.

---

## What data goes where

| Data | Stays where | Sent to |
|---|---|---|
| Spotify client secret, DY API key | `.env.local` on your machine (server only) | Spotify / DY APIs only. Never sent to the browser. |
| Spotify access token | Server memory; deleted on disconnect or restart | Spotify API only. The browser holds only an opaque, HTTP-only session ID. |
| Top tracks (titles, artwork, artists) | Your browser, for display | Not stored, and not sent to DY. |
| **Artist names** (up to 3) | n/a | **Sent to DY** as part of the prompt, only when you click **Shop my artists**. |
| Custom prompt text | n/a | Sent to DY when you submit. |
| DY visitor/session IDs | HTTP-only cookies, only if the consent box is ticked | DY. |

There is no database. Refresh tokens are not stored.

---

## Project structure

```
src/
├── app/
│   ├── api/
│   │   ├── muse/route.ts               # Proxies prompts to Shopping Muse (server-side key)
│   │   └── spotify/
│   │       ├── login/route.ts          # Starts OAuth (state + PKCE cookies)
│   │       ├── callback/route.ts       # Verifies state, exchanges code, creates session
│   │       ├── tracks/route.ts         # Returns the top 10 tracks for the session
│   │       └── disconnect/route.ts     # Deletes the session
│   ├── globals.css                     # Site styles
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── muse-demo.tsx                   # Page: hero, outfits, custom prompt, results
│   ├── track-carousel.tsx              # Top-tracks carousel
│   ├── product-card.tsx                # Product tile
│   └── use-spotify.ts                  # Spotify connection state hook
└── lib/
    ├── muse.ts                         # DY request builder and response parser
    ├── shopping-brief.ts               # Prompts, outfit classification and assembly
    ├── spotify.ts                      # OAuth, sessions, top-tracks fetch
    ├── muse.test.ts
    └── spotify.test.ts
```

---

## Design notes

- **Prompt budget.** Muse accepts 250 characters. Every prompt ends with
  "Return products now. No questions; assume missing details." The rest is
  available for the brief, and longer briefs are rejected rather than
  truncated.
- **One conversation per artist.** Asking Muse for all artists in one prompt
  mixed styles and produced artist-named collections. One request per artist
  gives consistent garment-type collections. Muse refuses follow-up requests
  to explain earlier results, so the explanation request is part of the
  original prompt.
- **Outfit assembly** happens in the browser
  (`src/lib/shopping-brief.ts`). Products are classified by `product_type`,
  then `categories`, then name. They're picked round-robin across collections
  so you get variety (e.g. trainers *and* boots). Accessories are dropped.
- **Gender** is included in the prompt and also enforced with the feed's
  `Men` / `Women` category tokens.
- **Muse's text** is cleaned: trailing follow-up questions and markdown product
  tables are removed.
- **Errors are never hidden** behind made-up products. DY validation messages
  and campaign warnings are displayed.
- **Branding.** The palette is deliberately distinct from Spotify's. Tracks
  link back to Spotify and the footer credits Spotify, per their attribution
  rules.

---

## Known limitations

- **Local only.** Sessions live in memory, so this doesn't work on serverless
  or multi-instance hosting.
- **Muse behaviour is prompt-driven,** not guaranteed. Muse may still ask a
  question, vary its collection names or return fewer garment types.
- **Repeats** can appear across looks, because each look searches the same
  catalogue.
- **Refine** works for custom prompts only; artist looks each use their own
  conversation.
- **No cart, checkout or DY click reporting.** Don't use this to measure
  campaign performance.
- **Prices** are shown exactly as the feed provides them.
- **Spotify terms.** Spotify's Developer Policy restricts some uses of Spotify
  data, including profiling for marketing and AI ingestion. Review the
  [Developer Policy](https://developer.spotify.com/policy) before any public or
  commercial use; personal or local use is not an automatic exemption.

---

## Security

- All credentials live only in `.env.local`, which is git-ignored (`.env*`
  except `.env.example`). The repository contains no keys, secrets, tokens or
  account identifiers.
- Check `git status` and `git diff --cached` before committing, and never
  force-add `.env.local`.
- Push only your branch (`git push -u origin main`). Avoid `--all` / `--mirror`,
  which can include editor or tooling refs.
- **If a secret is ever exposed, rotate it immediately:** Spotify Dashboard →
  **Rotate client secret**, or DY **Settings → API Keys**. Rewriting Git
  history isn't enough once something has been pushed.
- Enable GitHub **secret scanning** and **push protection** on the repository.
- Spotify login uses Authorization Code with **PKCE** plus a random `state`.
  Only the `user-top-read` scope is requested. Cookies are HTTP-only, and
  state-changing endpoints reject cross-origin requests.
- **Before hosting anywhere:** add persistent session storage, HTTPS with
  `secure` cookies, rate limiting on `/api/muse`, a hosted Spotify redirect URI
  and a review of Spotify's terms.

---

## References

- [Shopping Muse guide](https://dy.dev/docs/muse) ·
  [API reference](https://dy.dev/reference/shoppingmuse) ·
  [API keys](https://dy.dev/docs/api-keys)
- [Spotify: create an app](https://developer.spotify.com/personal/documentation/web-api/concepts/apps) ·
  [Redirect URIs](https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri) ·
  [Authorization Code flow](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-flow)
- [Spotify: Get user's top items](https://developer.spotify.com/business/documentation/web-api/reference/get-users-top-artists-and-tracks)
- [Spotify Developer Policy](https://developer.spotify.com/policy)

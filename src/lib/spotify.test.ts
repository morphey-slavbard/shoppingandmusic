import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createAuthorization, createSession, deleteSession, exchangeCode, getSession, spotifyConfig, topTracks, validState } from "./spotify.ts";

function configure() {
  process.env.SPOTIFY_CLIENT_ID = "test-client";
  process.env.SPOTIFY_CLIENT_SECRET = "test-secret";
  process.env.SPOTIFY_REDIRECT_URI = "http://127.0.0.1:3000/api/spotify/callback";
}

test("requires credentials and an exact loopback callback", () => {
  const original = { ...process.env };
  try {
    configure();
    assert.equal(spotifyConfig().clientId, "test-client");
    process.env.SPOTIFY_REDIRECT_URI = "http://localhost:3000/api/spotify/callback";
    assert.throws(spotifyConfig, /127.0.0.1/);
    delete process.env.SPOTIFY_CLIENT_SECRET;
    assert.throws(spotifyConfig, /Never paste/);
  } finally {
    process.env = original;
  }
});

test("authorisation requests only top-read and uses fresh state and PKCE", () => {
  const original = { ...process.env };
  try {
    configure();
    const first = createAuthorization();
    assert.equal(first.url.origin, "https://accounts.spotify.com");
    assert.equal(first.url.searchParams.get("scope"), "user-top-read");
    assert.equal(first.url.searchParams.get("redirect_uri"), process.env.SPOTIFY_REDIRECT_URI);
    assert.equal(first.url.searchParams.get("code_challenge"), createHash("sha256").update(first.verifier).digest("base64url"));
    assert.notEqual(first.state, createAuthorization().state);
    assert.equal(validState(first.state, first.state), true);
    assert.equal(validState("wrong", first.state), false);
    assert.equal(validState(null, first.state), false);
    assert.equal(validState(first.state, undefined), false);
  } finally {
    process.env = original;
  }
});

test("server-side sessions expire and disconnect removes access", () => {
  const id = createSession("private-token", 60);
  assert.notEqual(id, "private-token");
  assert.equal(getSession(id)?.accessToken, "private-token");
  deleteSession(id);
  assert.equal(getSession(id), undefined);
  assert.equal(getSession("unknown"), undefined);
  const expired = createSession("expired-token", 0);
  assert.equal(getSession(expired), undefined);
});

test("exchanges code securely and fetches only top ten medium-term tracks", async () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;
  try {
    configure();
    globalThis.fetch = async (url, options) => {
      if (url === "https://accounts.spotify.com/api/token") {
        assert.equal(options?.method, "POST");
        assert.equal(new Headers(options.headers).get("Authorization"), `Basic ${Buffer.from("test-client:test-secret").toString("base64")}`);
        const body = new URLSearchParams(String(options.body));
        assert.equal(body.get("redirect_uri"), process.env.SPOTIFY_REDIRECT_URI);
        assert.equal(body.get("code_verifier"), "verifier");
        assert.equal(body.get("code"), "code");
        return Response.json({ access_token: "token", token_type: "Bearer", expires_in: 3600, scope: "user-top-read", refresh_token: "not-retained" });
      }
      assert.equal(url, "https://api.spotify.com/v1/me/top/tracks?time_range=medium_term&limit=10");
      assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer token");
      return Response.json({ items: [{
        id: "track-1", name: "Test track", artists: [{ name: "Test artist" }],
        album: { name: "Test album", images: [] },
        external_urls: { spotify: "https://open.spotify.com/track/track-1" },
      }] });
    };
    const token = await exchangeCode("code", "verifier");
    assert.equal("refresh_token" in token, false);
    const tracks = await topTracks(token.access_token);
    assert.deepEqual(tracks[0].artists, ["Test artist"]);
    assert.equal(tracks[0].image, undefined);
    assert.equal("access_token" in tracks[0], false);
    globalThis.fetch = async () => Response.json({ items: [] });
    assert.deepEqual(await topTracks("token"), []);
    globalThis.fetch = async () => Response.json({ items: [{ id: "broken" }] });
    await assert.rejects(topTracks("token"), /unexpected top-tracks/);
    globalThis.fetch = async () => new Response("", { status: 401 });
    await assert.rejects(topTracks("token"), /Reconnect/);
    globalThis.fetch = async () => new Response("", { status: 403 });
    await assert.rejects(topTracks("token"), /allowlist/);
    globalThis.fetch = async () => new Response("", { status: 429 });
    await assert.rejects(topTracks("token"), /rate limit/);
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed", { cause: { code: "SELF_SIGNED_CERT_IN_CHAIN" } });
    };
    await assert.rejects(exchangeCode("code", "verifier"), (error: unknown) =>
      error instanceof Error && "code" in error && error.code === "certificate" &&
      error.message.includes("do not disable TLS verification"));
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  }
});

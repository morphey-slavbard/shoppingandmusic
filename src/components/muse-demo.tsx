"use client";

import { useRef, useState, type FormEvent } from "react";
import type { MuseResult } from "@/lib/muse";
import {
  buildOutfit, buildOutfitBriefs, buildProductBrief, GENDER_LABELS, MAX_BRIEF_LENGTH, ROLE_LABELS, withoutQuestions,
  type Gender,
} from "@/lib/shopping-brief";
import { ProductCard, ProductSkeleton } from "./product-card";
import { CarouselSkeleton, TrackCarousel } from "./track-carousel";
import { useSpotify } from "./use-spotify";

type Look = { artist: string; prompt: string; status: "loading" | "done" | "error"; result?: MuseResult; error?: string };

async function askMuse(text: string, consent: boolean, chatId?: string): Promise<MuseResult> {
  const response = await fetch("/api/muse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, consent, ...(chatId ? { chatId } : {}) }),
  });
  if (!response.ok) {
    const failure: { error?: string } = await response.json().catch(() => ({}));
    throw new Error(failure.error ?? "Request failed. Check the local server logs.");
  }
  return response.json();
}

function Skeletons({ count }: { count: number }) {
  return <div className="product-grid">{Array.from({ length: count }, (_, index) => <ProductSkeleton key={index} />)}</div>;
}

function LookSection({ look, index, gender }: { look: Look; index: number; gender: Gender }) {
  const collections = look.result?.widgets.filter((widget) => widget.slots.length > 0) ?? [];
  const outfit = look.result ? buildOutfit(collections, gender) : [];
  const inspiration = look.result ? withoutQuestions(look.result.messages.join(" ")) : "";
  const extras = collections.reduce((total, widget) => total + widget.slots.length, 0);

  return <section className="look" aria-busy={look.status === "loading"}>
    <div className="look-head">
      <div>
        <span className="kicker dark">Look {index + 1} · Gig outfit</span>
        <h3>Dress like {look.artist}</h3>
      </div>
      {look.status === "done" && outfit.length > 0 && <span>{outfit.length} pieces</span>}
    </div>

    {look.status === "loading" && <><p className="look-why muted-line">Styling {look.artist}…</p><Skeletons count={6} /></>}
    {look.status === "error" && <div className="notice notice-error" role="alert">{look.error}</div>}

    {look.status === "done" && <>
      {inspiration && <p className="look-why"><strong>The inspiration</strong> {inspiration}</p>}
      {outfit.length >= 3
        ? <div className="product-grid">{outfit.map(({ role, slot }) => <ProductCard key={slot.slotId} slot={slot} label={ROLE_LABELS[role]} />)}</div>
        : <>
          <p className="notice">We couldn&apos;t assemble a full outfit from these results, so here is everything Muse suggested.</p>
          {collections.map((widget) => <div key={widget.title} className="look-collection"><h4>{widget.title}</h4>
            <div className="product-grid">{widget.slots.map((slot) => <ProductCard key={slot.slotId} slot={slot} />)}</div></div>)}
        </>}
      {outfit.length >= 3 && extras > outfit.length && <details className="more-options">
        <summary>More options for this look · {extras} products</summary>
        {collections.map((widget) => <div key={widget.title} className="look-collection"><h4>{widget.title}</h4>
          <div className="product-grid">{widget.slots.map((slot) => <ProductCard key={slot.slotId} slot={slot} />)}</div></div>)}
      </details>}
      <details className="how-asked"><summary>How we asked</summary><blockquote>{look.prompt}</blockquote></details>
    </>}
  </section>;
}

export function MuseDemo() {
  const spotify = useSpotify();
  const [text, setText] = useState("");
  const [result, setResult] = useState<MuseResult | null>(null);
  const [looks, setLooks] = useState<Look[]>([]);
  const [lookGender, setLookGender] = useState<Gender>("any");
  const [brief, setBrief] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [consent, setConsent] = useState(false);
  const [gender, setGender] = useState<Gender>("any");
  const [editing, setEditing] = useState(false);
  const resultsRef = useRef<HTMLElement>(null);

  const looksLoading = looks.some((look) => look.status === "loading");
  const busy = pending || looksLoading;

  function scrollToResults() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }));
  }

  function reset() {
    setResult(null);
    setLooks([]);
    setBrief("");
    setError("");
  }

  async function shopArtists() {
    let briefs: ReturnType<typeof buildOutfitBriefs>;
    try {
      briefs = buildOutfitBriefs(spotify.tracks, gender);
    } catch (error) {
      reset();
      setError(error instanceof Error ? error.message : "Could not create artist outfits.");
      scrollToResults();
      return;
    }
    reset();
    setEditing(false);
    setLookGender(gender);
    setLooks(briefs.map(({ artist, text }) => ({ artist, prompt: buildProductBrief(text), status: "loading" })));
    scrollToResults();
    await Promise.all(briefs.map(async ({ text }, index) => {
      const update = (patch: Partial<Look>) => setLooks((current) => current.map((look, position) => position === index ? { ...look, ...patch } : look));
      try {
        update({ status: "done", result: await askMuse(text, consent) });
      } catch (error) {
        update({ status: "error", error: error instanceof Error ? error.message : "Muse request failed." });
      }
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chatId = result?.chatId;
    setPending(true);
    setError("");
    setLooks([]);
    if (!chatId) setResult(null);
    scrollToResults();
    try {
      setResult(await askMuse(text, consent, chatId));
      setBrief(buildProductBrief(text));
      setEditing(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setPending(false);
    }
  }

  function toggleEditing() {
    if (!editing && result) setText("");
    setEditing(!editing);
  }

  const connected = spotify.status === "connected";
  const productCount = result?.widgets.reduce((total, widget) => total + widget.slots.length, 0) ?? 0;
  const hasOutput = looks.length > 0 || result || pending || error;

  const editor = editing && <form id="brief-editor" className="editor" onSubmit={submit}>
    <label htmlFor="brief">{result ? "Refine these picks" : "Describe the style you're after"}</label>
    <div className="editor-row">
      <textarea id="brief" value={text} maxLength={MAX_BRIEF_LENGTH} required disabled={busy} rows={2}
        placeholder={result ? "e.g. Only trainers, under 200" : "e.g. Relaxed 90s Britpop: track tops, straight denim and trainers"}
        onChange={(event) => setText(event.target.value)} />
      <button className="btn btn-dark" disabled={busy || !text.trim()}>{result ? "Refine" : "Find clothing"}</button>
    </div>
    <p className="editor-hint">{text.length}/{MAX_BRIEF_LENGTH} · We also ask Muse to return products without follow-up questions.</p>
  </form>;

  return (
    <>
      <nav className="nav">
        <a href="#top" className="logo">Sound<span>&amp;</span>Style</a>
        <div className="nav-links">
          {connected && <>
            <button className="link-button" onClick={spotify.refresh}>Refresh tracks</button>
            <button className="link-button" onClick={() => void spotify.disconnect()}>Disconnect Spotify</button>
          </>}
          {spotify.status === "disconnected" && <a className="link-button" href="/api/spotify/login">Connect Spotify</a>}
        </div>
      </nav>

      <header id="top" className={`hero ${connected ? "hero-connected" : ""}`}>
        <div className="hero-glow" aria-hidden />
        <div className="hero-copy">
          <span className="kicker">{connected ? "Your top tracks · last 6 months" : "Music-inspired style discovery"}</span>
          <h1>{connected ? <>Dress like your <em>band.</em></> : <>Dress like your <em>playlist.</em></>}</h1>
          <p>{connected
            ? "A head-to-toe gig outfit for each of the artists you play most: tees, trousers, shoes and a jacket."
            : "Connect Spotify and we'll style a gig-ready outfit inspired by each of the artists you play most."}</p>
        </div>

        {spotify.status === "loading" && <CarouselSkeleton />}

        {connected && spotify.tracks.length > 0 && <div className="hero-stage">
          <TrackCarousel tracks={spotify.tracks} />
          <div className="stage-center">
            <button className="btn btn-primary btn-xl" disabled={busy} onClick={() => void shopArtists()}>
              {looksLoading ? "Styling your looks…" : "Shop my artists"}
            </button>
          </div>
        </div>}

        {connected && spotify.tracks.length === 0 && <p className="hero-note">Spotify didn&apos;t return any top tracks yet. Listen a little more, then refresh.</p>}

        {spotify.status === "disconnected" && <div className="hero-cta">
          <a className="btn btn-primary btn-xl" href="/api/spotify/login">Connect Spotify</a>
          <p className="hero-note">We only request read access to your top tracks.</p>
        </div>}

        <div className="hero-secondary">
          <div className="segmented" role="radiogroup" aria-label="Shop for">
            {(Object.keys(GENDER_LABELS) as Gender[]).map((option) => <label key={option} className={gender === option ? "active" : ""}>
              <input type="radio" name="gender" value={option} checked={gender === option} disabled={busy} onChange={() => setGender(option)} />
              {GENDER_LABELS[option]}
            </label>)}
          </div>
          <button className="link-button" aria-expanded={editing && !result} aria-controls="brief-editor" onClick={toggleEditing} disabled={busy}>
            {editing && !result ? "Hide custom prompt" : "Or write your own prompt"}
          </button>
          <label className="consent">
            <input type="checkbox" checked={consent} disabled={busy} onChange={(event) => { setConsent(event.target.checked); reset(); }} />
            Allow Dynamic Yield personalisation cookies
          </label>
        </div>
        {!result && editor}
        {spotify.error && <p className="hero-alert" role="alert">{spotify.error}</p>}
      </header>

      <main ref={resultsRef} className="results" aria-live="polite" aria-busy={busy}>
        {hasOutput && <div className="results-head">
          <div>
            <span className="kicker dark">{looks.length > 0 ? `Gig outfits · ${GENDER_LABELS[lookGender]}` : "Your edit"}</span>
            <h2>{looks.length > 0 ? looks.map((look) => look.artist).join(" · ") : pending ? "Curating your edit" : "Curated for you"}</h2>
          </div>
          {(result || looks.length > 0) && <div className="results-actions">
            {result && <button className="btn btn-outline" aria-expanded={editing} aria-controls="brief-editor" disabled={busy} onClick={toggleEditing}>{editing ? "Close" : "Refine"}</button>}
            <button className="btn btn-ghost" disabled={busy} onClick={reset}>Start over</button>
          </div>}
        </div>}

        {result && editor}
        {error && <div className="notice notice-error" role="alert">{error}</div>}

        {looks.map((look, index) => <LookSection key={look.artist} look={look} index={index} gender={lookGender} />)}

        {result && !pending && <div className="muse-note">
          <p>{withoutQuestions(result.messages.join(" "))}</p>
          <details>
            <summary>How we asked · {productCount} products</summary>
            <blockquote>{brief}</blockquote>
          </details>
          {result.support && <p className="notice">Muse suggested contacting customer support.</p>}
          {result.warnings.map((warning, index) => <p className="notice" key={index}>{warning}</p>)}
        </div>}

        {pending && <section className="collection"><Skeletons count={8} /></section>}

        {result && !pending && productCount === 0 && <div className="notice">No products matched. Try refining with a specific item, colour or budget.</div>}

        {result && !pending && result.widgets.filter((widget) => widget.slots.length > 0).map((widget, index) => <section className="collection" key={index}>
          <div className="collection-head">
            <h3>{widget.title}</h3>
            <span>{widget.slots.length} {widget.slots.length === 1 ? "piece" : "pieces"}</span>
          </div>
          <div className="product-grid">{widget.slots.map((slot) => <ProductCard key={slot.slotId} slot={slot} />)}</div>
        </section>)}

        {!hasOutput && <section className="how">
          <div><span>01</span><h3>Connect</h3><p>Sign in with Spotify so we can read your top tracks.</p></div>
          <div><span>02</span><h3>Shop your artists</h3><p>We send up to three artist names—never track titles or tokens.</p></div>
          <div><span>03</span><h3>Get the look</h3><p>A gig-ready outfit per artist: tees, trousers, shoes and a jacket.</p></div>
        </section>}
      </main>

      <footer className="footer">
        <div>
          <a href="#top" className="logo">Sound<span>&amp;</span>Style</a>
          <p>A local technical experiment. Artist associations are creative inspiration, not a prediction of personal style.</p>
        </div>
        <div>
          <p>Track data and artwork from <a href="https://open.spotify.com/" target="_blank" rel="noreferrer">Spotify</a>. Recommendations by Dynamic Yield Shopping Muse.</p>
          <p>Spotify tokens stay in server memory and are deleted on disconnect. <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noreferrer">Revoke app access</a>.</p>
        </div>
      </footer>
    </>
  );
}

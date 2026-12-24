// OnO Intelligence: talks to the server (server/onoin.js) and formats what comes back. Real creators only.
// A value the server does not have is null and is shown as "Not available": never fill it in here.
import { useEffect, useState } from 'react';
import { apiUrl, media, regionHeaders } from '../api.js';
import { SCORE_PARTS } from '../onoin-tax.js';
export { CATEGORIES, LANGUAGES, TIER1, TIER2, CITY_ALIASES, SCORE_PARTS } from '../onoin-tax.js';

export async function call(path, { body, signal, method } = {}) {
  let r;
  const go = (sig) => fetch(apiUrl(`/oi${path}`), { method: method || (body ? 'POST' : 'GET'), headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...regionHeaders() }, body: body ? JSON.stringify(body) : undefined, signal: sig });
  try {
    // a read that gets no answer in 7 seconds is asked once more; anything that sends data is never repeated
    if (body) r = await go(signal);
    else {
      const late = new AbortController(), t = setTimeout(() => late.abort(), 7000), stop = () => late.abort();
      signal?.addEventListener('abort', stop);
      try { r = await go(late.signal); } catch (e) { if (signal?.aborted || !late.signal.aborted) throw e; r = await go(signal); } finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
    }
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error('Could not connect. Check your internet and try again.');
  }
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) { const e = new Error(d?.error || 'The creator list did not open. Please try again.'); e.status = r.status; throw e; }
  return d;
}
// Loads a path and keeps { data, error, loading }. The old data stays on screen while the next page loads.
export function useLoad(path, keep = false) {
  const [s, set] = useState({ data: null, error: null, loading: true }), [n, again] = useState(0);
  useEffect(() => {
    if (!path) return set({ data: null, error: null, loading: false });
    const c = new AbortController();
    set((o) => ({ data: keep ? o.data : null, error: null, loading: true }));
    call(path, { signal: c.signal }).then((data) => set({ data, error: null, loading: false })).catch((e) => { if (e.name !== 'AbortError') set({ data: null, error: e, loading: false }); });
    return () => c.abort();
  }, [path, n]);
  return { ...s, retry: () => again((x) => x + 1) };
}
export const photo = (c) => media(c.photo);
export const partsOf = (c) => SCORE_PARTS.map((p) => ({ ...p, value: c.parts?.find((x) => x.key === p.key)?.value ?? null }));

// Same keys as the page address and the server.
// Where the creator site lives: discovery.onocreators.com serves it at its root (/, /search, /admin); everywhere else at /ono-in
// (both addresses show the same folder on the server, so one build serves both)
export const OI = /(^|\.)onocreators\.com$/.test(window.location.hostname) ? '' : '/ono-in';
// a path in the creator site: oi('/search') -> '/ono-in/search' or '/search'; oi('') -> the home page
export const oi = (p = '') => `${OI}${p}` || '/';
export const EMPTY = { q: '', platform: '', category: '', sub: '', gender: '', language: '', city: '', tier: '', fmin: '', fmax: '', views: '', er: '', auth: '', women: '', age: '', growth: '', cpv: '', cpe: '', brand: '', rate: '', count: '', sort: 'score' };
export const activeKeys = (f) => Object.keys(EMPTY).filter((k) => !['count', 'sort'].includes(k) && f[k]);

const NA = 'Not available';
export const fmt = (v) => (v == null ? NA : v >= 1e7 ? `${+(v / 1e7).toFixed(1)} Cr` : v >= 1e5 ? `${+(v / 1e5).toFixed(1)} L` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : String(v));
export const inr = (v) => (v == null ? NA : `₹${fmt(v)}`);
export const pct = (v) => (v == null ? NA : `${+v.toFixed(v < 1 ? 2 : 1)}%`);
export const date = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const PLATFORM = { instagram: 'Instagram', youtube: 'YouTube' };
export const chipText = (k, v) => ({
  q: `"${v}"`, platform: PLATFORM[v], category: v, sub: v, gender: v === 'm' ? 'Male creators' : 'Female creators', language: v, city: v, tier: `Tier ${v} city`, fmin: `${fmt(+v)}+ followers`, fmax: `Up to ${fmt(+v)} followers`,
  views: `${fmt(+v)}+ views`, er: `${v}%+ engagement`, auth: `Real followers ${v}+`, women: `${v}%+ women`, age: `Main age ${v}`, growth: `Growing ${v}%+ a month`, cpv: `Up to ₹${v} a view`, cpe: `Up to ₹${v} a like or comment`, brand: `Worked with ${v}`, rate: `Up to ${inr(+v)} a post`, count: `Best ${v}`,
}[k]);
export const looksLikeHandle = (s) => /^@[\w.]{2,30}$|(instagram|youtube)\.com\/|^[a-z0-9]+[._][a-z0-9._]*$/i.test(String(s || '').trim());

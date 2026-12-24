// Listening, new ways to show it (v0.77): the AI briefing, an India map, busy days with their reason, a story map,
// how a story spread, leader against leader, and a TV mode for the office wall. All numbers come from the server; nothing here is made up.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { portalRoot } from '../portal.js';
import { api, mode } from '../api.js';
import { n0, short, day, share, From, stat, Wait, useData, PERIOD } from './OnoListen.jsx';
import { PEOPLE_COLORS, PLATS, PostRow, Trend, summaryLines } from './OnoListenDash.jsx';

const textOf = (p) => p.english || [p.title, p.body].filter(Boolean).join(' ');
const cut = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
const clock = (t) => new Date(t * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/* ---------- 1. AI briefing: the few things that matter in this period ---------- */
export function useBrief(base, wid, days) {
  const [b, setB] = useState(null), [writing, setWriting] = useState(false), [err, setErr] = useState(''), [gave, setGave] = useState(false), tries = useRef(0);
  const ok = ['1', '7', '30', '90'].includes(String(days));
  const load = () => api(`${base}/listen/watch/${wid}/brief?days=${days}`).then((x) => { setB(x.brief); setWriting(x.writing); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { setB(null); tries.current = 0; if (ok) load(); }, [wid, days]);
  // while the AI writes, ask again every 8 seconds, for two minutes at most
  useEffect(() => { if (!writing) return undefined; if (tries.current > 15) { setGave(true); return undefined; } const t = setTimeout(() => { tries.current++; load(); }, 8000); return () => clearTimeout(t); }, [writing, b, tries.current]);
  const again = async () => { setErr(''); try { await api(`${base}/listen/watch/${wid}/brief`, { method: 'POST', body: { days: Number(days) } }); tries.current = 0; setGave(false); setWriting(true); } catch (e) { setErr(e.message); } };
  return { b: ok ? b : null, writing: ok && writing && !gave, busy: ok && gave && !b?.headline, err, again, ok };
}
const lines = (b) => [b.headline, ...(b.points || []), b.watch && `Watch: ${b.watch}`, ...(b.ideas || []).map((x) => `Idea: ${x}`)].filter(Boolean);

export function Brief({ base, w, d, days }) {
  const { b, writing, busy, err, again, ok } = useBrief(base, w.id, days), [msg, setMsg] = useState('');
  const has = b && b.headline;
  const text = has ? `*${w.name}: ${PERIOD[days] || ''}*\n\n${lines(b).map((l, i) => (i ? `• ${l}` : l)).join('\n')}\n\nOnO Intelligence. Read by AI from public posts.` : '';
  const copy = async () => { try { await navigator.clipboard.writeText(text); setMsg('Copied. Paste it in WhatsApp or mail.'); } catch { setMsg('Could not copy here. Select the text and copy it.'); } };
  const send = async () => { setMsg(''); try { const r = await api(`${base}/listen/watch/${w.id}/brief`, { method: 'POST', body: { days: Number(days), send: true } }); setMsg(r.sent?.length ? r.sent.join('. ') : 'No WhatsApp numbers or mail are set. Add them in Settings, under Who gets alerts.'); } catch (e) { setMsg(e.message); } };
  return <section className="ld-card vz-brief" aria-live="polite">
    <div className="vz-brief-head"><span className="vz-tag">AI briefing</span><span className="small muted">{has ? `Written ${clock(b.at)} from ${n0(b.posts)} posts` : !ok ? 'For chosen dates the AI briefing is not written. These lines are counted.' : writing ? 'The AI is reading the posts. This takes about a minute. Meanwhile, these lines are counted.' : busy ? 'The AI is busy right now. These lines are counted.' : ''}</span></div>
    {has ? <>
      <p className="vz-headline">{b.headline}</p>
      <ul className="vz-points">{b.points.map((l) => <li key={l}>{l}</li>)}</ul>
      {b.watch && <p className="vz-watch"><b>Keep an eye on:</b> {b.watch}</p>}
      {b.ideas?.length > 0 && <div className="vz-ideas"><b>Suggestions for the team</b><ol>{b.ideas.map((x) => <li key={x}>{x}</li>)}</ol></div>}
    </> : b?.empty ? <p className="muted">No posts read by AI in this period yet.</p> : <ul className="vz-points">{summaryLines(d, days).map((l) => <li key={l}>{l}</li>)}</ul>}
    {err && <div className="alert error">{err}</div>}{msg && <div className="alert info" role="status">{msg}</div>}
    {ok && <div className="vz-acts">
      {has && <><button type="button" className="btn btn-sm" onClick={copy}>Copy for WhatsApp</button>
        <a className="btn btn-sm" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Open in WhatsApp</a>
        {!mode.readOnly && <button type="button" className="btn btn-sm" onClick={send}>Send to team now</button>}
        <button type="button" className="btn btn-sm" onClick={() => saveImage(w, d, b, days)}>Save as image</button></>}
      {!mode.readOnly && <button type="button" className="btn btn-sm" disabled={writing} onClick={again}>{writing ? 'Writing' : 'Write again'}</button>}
    </div>}
    <p className="small muted vz-fine">The AI only uses the posts and numbers on this page. It may be wrong: open the posts before you act.</p>
  </section>;
}

// The briefing as a picture to share on WhatsApp: drawn on a canvas, nothing leaves the browser
function saveImage(w, d, b, days) {
  const W = 1080, c = document.createElement('canvas'), x = c.getContext('2d'), pad = 72, wrap = (t, max) => { const out = []; let l = ''; for (const word of t.split(' ')) { const tryL = l ? `${l} ${word}` : word; if (x.measureText(tryL).width > max && l) { out.push(l); l = word; } else l = tryL; } if (l) out.push(l); return out; };
  c.width = W; c.height = 1350;
  x.fillStyle = '#0f1f1a'; x.fillRect(0, 0, W, 1350);
  x.fillStyle = '#7fd1ae'; x.font = '600 30px system-ui, sans-serif'; x.fillText('OnO Intelligence · AI briefing', pad, 100);
  x.fillStyle = '#ffffff'; x.font = '700 56px system-ui, sans-serif'; let y = 190;
  for (const l of wrap(w.name, W - pad * 2)) { x.fillText(l, pad, y); y += 66; }
  x.fillStyle = '#a9bcb4'; x.font = '400 30px system-ui, sans-serif'; x.fillText(`${PERIOD[days] || ''}, ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`, pad, y); y += 70;
  const kp = [['Posts', n0(d.n)], ['Positive', `${share(d.pos, d.read)}%`], ['Negative', `${share(d.neg, d.read)}%`], ['Big voices', n0(d.big?.n)]], kw = (W - pad * 2 - 36) / 4;
  kp.forEach(([k, v], i) => { const kx = pad + i * (kw + 12); x.fillStyle = 'rgba(255,255,255,0.08)'; x.beginPath(); x.roundRect(kx, y, kw, 130, 18); x.fill(); x.fillStyle = '#a9bcb4'; x.font = '400 26px system-ui, sans-serif'; x.fillText(k, kx + 22, y + 44); x.fillStyle = i === 1 ? '#7fd1ae' : i === 2 ? '#ff9b85' : '#ffffff'; x.font = '700 48px system-ui, sans-serif'; x.fillText(v, kx + 22, y + 104); });
  y += 190; x.fillStyle = '#ffffff'; x.font = '700 40px system-ui, sans-serif';
  for (const l of wrap(b.headline, W - pad * 2)) { x.fillText(l, pad, y); y += 52; }
  y += 20; x.font = '400 32px system-ui, sans-serif';
  for (const p of [...b.points, ...(b.watch ? [`Keep an eye on: ${b.watch}`] : [])]) { const ls = wrap(p, W - pad * 2 - 40); if (y + ls.length * 44 > 1240) break; x.fillStyle = '#7fd1ae'; x.fillText('•', pad, y); x.fillStyle = '#e6eeea'; ls.forEach((l) => { x.fillText(l, pad + 40, y); y += 44; }); y += 14; }
  x.fillStyle = '#6f857c'; x.font = '400 24px system-ui, sans-serif'; x.fillText('Public posts from news, YouTube, X, Facebook and Instagram. Read by AI.', pad, 1300);
  const a = document.createElement('a'); a.download = `${w.name.replace(/[^\w ]+/g, '').trim() || 'briefing'} briefing.png`; a.href = c.toDataURL('image/png'); a.click();
}

/* ---------- 2. India map: one tile for each state, no borders drawn ---------- */
// [code, name, column, row]: a tile grid keeps every state the same size, so small states like Delhi and Goa stay visible
const TILES = [['JK', 'Jammu and Kashmir', 3, 0], ['LA', 'Ladakh', 4, 0], ['PB', 'Punjab', 3, 1], ['HP', 'Himachal Pradesh', 4, 1], ['UK', 'Uttarakhand', 5, 1],
  ['RJ', 'Rajasthan', 2, 2], ['HR', 'Haryana', 3, 2], ['DL', 'Delhi', 4, 2], ['UP', 'Uttar Pradesh', 5, 2], ['BR', 'Bihar', 6, 2], ['SK', 'Sikkim', 7, 2], ['AR', 'Arunachal Pradesh', 9, 2],
  ['GJ', 'Gujarat', 2, 3], ['MP', 'Madhya Pradesh', 3, 3], ['CG', 'Chhattisgarh', 4, 3], ['JH', 'Jharkhand', 5, 3], ['WB', 'West Bengal', 6, 3], ['ML', 'Meghalaya', 7, 3], ['AS', 'Assam', 8, 3], ['NL', 'Nagaland', 9, 3],
  ['MH', 'Maharashtra', 2, 4], ['TG', 'Telangana', 3, 4], ['OD', 'Odisha', 4, 4], ['TR', 'Tripura', 7, 4], ['MZ', 'Mizoram', 8, 4], ['MN', 'Manipur', 9, 4],
  ['GA', 'Goa', 1, 5], ['KA', 'Karnataka', 2, 5], ['AP', 'Andhra Pradesh', 3, 5], ['KL', 'Kerala', 2, 6], ['TN', 'Tamil Nadu', 3, 6], ['PY', 'Puducherry', 4, 6]];
// one hue, light to dark, for how many posts; red light to dark for the share that is negative
const TEAL = ['#e3f1ec', '#b9ddd0', '#86c2ae', '#4fa287', '#1f7f64', '#0b5c47'], RED = ['#f9e5e0', '#f1bfb2', '#e48f7a', '#d0624a', '#b03d26', '#86280f'];
const step = (ramp, f) => ramp[Math.min(ramp.length - 1, Math.floor(f * ramp.length))];

export function IndiaMap({ rows, pick, dark, compact }) {
  const [by, setBy] = useState('n'), [hover, setHover] = useState(null);
  const m = new Map(rows.map((r) => [r.k, { n: Number(r.n), neg: Number(r.neg), pos: Number(r.pos) }])), top = Math.max(1, ...rows.map((r) => Number(r.n)));
  const S = 58, G = 4, W = 9 * (S + G) - G, H = 7 * (S + G) - G;
  const fill = (v) => (!v ? (dark ? 'rgba(255,255,255,0.07)' : '#f0f2f1') : by === 'n' ? step(TEAL, Math.sqrt(v.n / top) - 0.0001) : v.n < 3 ? (dark ? 'rgba(255,255,255,0.18)' : '#dfe3e1') : step(RED, v.neg / v.n - 0.0001));
  const ink = (v) => { if (!v) return dark ? '#7d9189' : '#8a958f'; const c = fill(v); return [TEAL[3], TEAL[4], TEAL[5], RED[3], RED[4], RED[5]].includes(c) ? '#ffffff' : '#17231e'; };
  const hv = hover && { t: TILES.find((t) => t[0] === hover), v: m.get(TILES.find((t) => t[0] === hover)[1]) };
  const ranked = [...rows].sort((a, b) => b.n - a.n).slice(0, 6);
  return <div className={`vz-map${dark ? ' dark' : ''}${compact ? ' compact' : ''}`}>
    <div className="vz-map-side">
      <div className="vz-seg" role="group" aria-label="Colour the map by"><button type="button" className={by === 'n' ? 'on' : ''} onClick={() => setBy('n')}>How much talk</button><button type="button" className={by === 'neg' ? 'on' : ''} onClick={() => setBy('neg')}>How negative</button></div>
      <p className="vz-hover" aria-live="polite">{hv ? <><b>{hv.t[1]}</b>: {hv.v ? `${n0(hv.v.n)} posts, ${share(hv.v.pos, hv.v.n)}% positive, ${share(hv.v.neg, hv.v.n)}% negative` : 'no posts name this state'}</> : <span className="muted">Point at a state for its numbers{pick ? ', click to read its posts' : ''}.</span>}</p>
      {!compact && <ol className="vz-rank">{ranked.map((r) => <li key={r.k}><button type="button" disabled={!pick} onClick={() => pick?.(r.k)}><span>{r.k}</span><b>{n0(r.n)}</b><small className={share(r.neg, r.n) >= 40 ? 'ld-down' : 'muted'}>{share(r.neg, r.n)}% negative</small></button></li>)}</ol>}
      <div className="vz-key"><span>{by === 'n' ? 'Fewer posts' : '0% negative'}</span>{(by === 'n' ? TEAL : RED).map((c) => <i key={c} style={{ background: c }} />)}<span>{by === 'n' ? 'More posts' : 'All negative'}</span></div>
      {by === 'neg' && <p className="small muted">States with fewer than 3 posts stay grey: too few to judge.</p>}
    </div>
    <svg viewBox={`${S + G - 2} -2 ${W + 4} ${H + 4}`} role="img" aria-label="Map of India: posts naming each state" onPointerLeave={() => setHover(null)}>
      {TILES.map(([code, name, c, r]) => { const v = m.get(name); return <g key={code} className={`vz-tile${v && pick ? ' on' : ''}${hover === code ? ' hov' : ''}`} transform={`translate(${c * (S + G)},${r * (S + G)})`} onPointerEnter={() => setHover(code)} onClick={() => v && pick?.(name)} tabIndex={v && pick ? 0 : -1} role={v && pick ? 'button' : undefined} aria-label={`${name}: ${v ? `${v.n} posts` : 'no posts'}`} onKeyDown={(e) => e.key === 'Enter' && v && pick?.(name)} onFocus={() => setHover(code)}>
        <rect width={S} height={S} rx="8" fill={fill(v)} /><text x={S / 2} y={S / 2 - 2} textAnchor="middle" className="vz-code" fill={ink(v)}>{code}</text>{v && <text x={S / 2} y={S / 2 + 15} textAnchor="middle" className="vz-n" fill={ink(v)}>{short(v.n)}</text>}</g>; })}
    </svg>
  </div>;
}

/* ---------- 3. Busy days, with the reason ---------- */
export function BusyDays({ d, ai, open }) {
  if (!d.spikes?.length) return null;
  const why = (s) => ai?.find((x) => x.day === s.day)?.why;
  return <div className="vz-busy">{d.spikes.map((s, i) => <button key={s.day} type="button" className="vz-busy-one" onClick={() => open({ filter: {}, period: `from=${s.day}&to=${s.day}`, title: `Posts on ${day(s.day)}`, about: `${s.n} posts, ${s.times} times a usual day. Big voices first.` })}>
    <span className="vz-pin">{i + 1}</span>
    <span className="vz-busy-text"><b>{day(s.day)}: {s.n} posts, {s.times}× a usual day</b><span>{why(s) || s.why}</span>{why(s) && <small className="muted">Reason read by AI from that day's posts</small>}</span>
  </button>)}</div>;
}

/* ---------- 4. Story map: one bubble for each story, size is posts, colour is the feeling ---------- */
const mix = (a, b, t) => { const p = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)), A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
// green through grey to red by (positive - negative) share; grey in the middle
export const feelColor = (pos, neg, n) => { const s = n ? (pos - neg) / n : 0; return s >= 0 ? mix('#b9c4bd', '#0a7a4b', Math.min(1, s * 1.6)) : mix('#b9c4bd', '#c8452b', Math.min(1, -s * 1.6)); };
function pack(items, W, H) {
  const placed = [];
  for (const it of items) {
    let best = null;
    for (let a = 0, r = 0; r < Math.max(W, H); a += 0.35, r = a * 2.2) {
      const x = W / 2 + r * Math.cos(a) * (W / H), y = H / 2 + r * Math.sin(a);
      if (x - it.r < 2 || x + it.r > W - 2 || y - it.r < 2 || y + it.r > H - 2) continue;
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + it.r + 3)) { best = { x, y }; break; }
    }
    if (best) placed.push({ ...it, ...best });
  }
  return placed;
}
export function StoryMap({ stories, pick, dark, W = 860, H = 380 }) {
  const [hov, setHov] = useState(null);
  const bubbles = useMemo(() => { const top = Math.max(1, ...stories.map((s) => s.n)), area = W * H * 0.5, sum = stories.reduce((a, s) => a + s.n, 0) || 1; return pack(stories.map((s) => ({ ...s, r: Math.max(16, Math.min(Math.sqrt((s.n / sum) * area / Math.PI), H / 2.6)) })).sort((a, b) => b.r - a.r), W, H); }, [stories, W, H]);
  if (!stories.length) return <p className="muted">No stories yet: the AI groups posts after it reads them.</p>;
  const h = bubbles.find((b) => b.k === hov);
  return <div className={`vz-bubbles${dark ? ' dark' : ''}`}>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Story map: bigger bubble, more posts" onPointerLeave={() => setHov(null)}>
      {bubbles.map((b) => { const lab = b.r >= 30, fs = Math.max(11, Math.min(16, b.r / 4.8)), max = Math.max(6, Math.floor((b.r * 1.7) / (fs * 0.56))), strong = b.n ? (Math.abs(Number(b.pos) - Number(b.neg)) / b.n) * 1.6 : 0, ink = strong >= 0.5 ? '#ffffff' : '#17231e';
        const ls = []; for (const word of b.k.split(' ')) { const l = ls[ls.length - 1]; if (l != null && (l + ' ' + word).length <= max) ls[ls.length - 1] = `${l} ${word}`; else ls.push(word); }
        const show = ls.slice(0, b.r >= 50 ? 3 : 2); if (ls.length > show.length) show[show.length - 1] = cut(`${show[show.length - 1]} ${ls[show.length]}`, max - 1);
        return <g key={b.k} className="vz-bub" transform={`translate(${b.x},${b.y})`} onPointerEnter={() => setHov(b.k)} onFocus={() => setHov(b.k)} onClick={() => pick?.(b)} tabIndex={0} role="button" aria-label={`${b.k}: ${b.n} posts`} onKeyDown={(e) => e.key === 'Enter' && pick?.(b)}>
          <circle r={b.r} fill={feelColor(Number(b.pos), Number(b.neg), b.n)} stroke={dark ? '#0f1f1a' : '#ffffff'} strokeWidth="2" />
          {lab && <text textAnchor="middle" className={`vz-bub-t${ink === '#ffffff' ? '' : ' dk'}`} fill={ink} style={{ fontSize: fs }}>{show.map((l, k) => <tspan key={k} x="0" dy={k ? fs * 1.12 : -fs * (show.length * 0.56 - 0.35)}>{cut(l, max)}</tspan>)}<tspan x="0" dy={fs * 1.25} className="vz-bub-n">{b.n} posts</tspan></text>}
        </g>; })}
    </svg>
    <p className="vz-hover" aria-live="polite">{h ? <><b>{h.k}</b>: {h.n} posts, {share(h.pos, h.n)}% positive, {share(h.neg, h.n)}% negative{h.was ? `, ${h.n >= h.was ? 'up' : 'down'} from ${h.was} the period before` : ', new in this period'}. Click to see how it spread.</> : <span className="muted">Bigger bubble: more posts. Green: mostly positive. Red: mostly negative. Grey: plain news or mixed.</span>}</p>
  </div>;
}

/* ---------- 5. How a story spread ---------- */
const LANES = ['news', 'x', 'facebook', 'instagram', 'youtube', 'comment', 'reddit', 'telegram', 'pasted'];
export function Spread({ base, wid, period, story, close, open }) {
  const { d, err } = useData(`${base}/listen/watch/${wid}/spread?${period}&story=${encodeURIComponent(story)}`);
  useEffect(() => { const k = (e) => e.key === 'Escape' && close(); window.addEventListener('keydown', k); document.body.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; }; }, []);
  const who = (p) => (!p ? '' : p.small ? `a small account on ${PLATS[p.source]?.label || p.sourceName}` : `${p.author || 'an account'} on ${PLATS[p.source]?.label || p.sourceName}`);
  const steps = d ? [
    d.first && ['First post we found', d.first.at, who(d.first), d.first],
    d.firstBig && d.firstBig.id !== d.first?.id && ['First big voice', d.firstBig.at, who(d.firstBig), d.firstBig],
    d.firstNews && d.firstNews.id !== d.firstBig?.id && ['First news report', d.firstNews.at, who(d.firstNews), d.firstNews],
    d.peak && ['Busiest day', Date.parse(`${d.peak.day}T12:00:00+05:30`) / 1000, `${d.peak.n} posts, ${d.peak.big} from big voices`, null],
  ].filter(Boolean).sort((a, b) => a[1] - b[1]) : [];
  return createPortal(<div className="pm-over" onMouseDown={(e) => e.target === e.currentTarget && close()}>
    <div className="pm vz-spread" role="dialog" aria-modal="true" aria-label={`How "${story}" spread`}>
      <header className="pm-head"><div><span className="vz-tag">How it spread</span><h3>{story}</h3></div><button type="button" className="btn btn-sm" onClick={close}>Close</button></header>
      <div className="pm-body">{!d ? <Wait err={err} /> : !d.n ? <p className="muted">No posts in this period.</p> : <>
        <div className="vz-sp-kpis">{[['Posts', n0(d.n)], ['Accounts', n0(d.accounts)], ['Positive', `${share(d.pos, d.n)}%`], ['Negative', `${share(d.neg, d.n)}%`], ['Platforms', d.platforms.length]].map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
        <ol className="vz-steps">{steps.map(([t, at, w2, p]) => <li key={t}><span className="vz-step-dot" /><div><b>{t}</b><span className="small muted">{clock(at)}</span><p>{w2}{p && textOf(p) ? `: "${cut(textOf(p), 160)}"` : ''}</p>{p?.url && !p.small && <a className="small" href={p.url} target="_blank" rel="noreferrer">Open the post</a>}</div></li>)}</ol>
        <SpreadDots d={d} />
        <p className="small muted">Each dot is a post, placed by time, one row for each platform. Bigger dot: more followers or views. Filled ring: a big voice. Small accounts are counted here, not named.</p>
        <div className="ld-row"><b>Big voices in this story</b><button type="button" className="btn btn-sm" onClick={() => open({ filter: { story }, title: story, about: 'All posts the AI put in this story, big voices first.' })}>See all {n0(d.n)} posts</button></div>
        {d.posts.length ? d.posts.slice(0, 12).map((p) => <PostRow key={p.id} p={p} />) : <p className="muted small">No big voice has posted about it yet.</p>}
        <p className="small muted">"First post we found" is the earliest we collected, not always the real start.</p></>}</div>
    </div></div>, portalRoot());
}
function SpreadDots({ d }) {
  const lanes = LANES.filter((k) => d.platforms.some((p) => p.k === k)), W = 760, L = 120, R = 16, lh = 34, H = lanes.length * lh + 28;
  const t0 = d.dots[0]?.at || 0, t1 = Math.max(t0 + 3600, d.dots[d.dots.length - 1]?.at || 0), X = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const top = Math.max(1, ...d.dots.map((x) => x.size)), rad = (s) => 3 + Math.sqrt(s / top) * 9;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => t0 + f * (t1 - t0));
  return <figure className="vz-dots"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Posts over time, one row for each platform">
    {lanes.map((k, i) => <g key={k}><line x1={L} x2={W - R} y1={i * lh + lh / 2} y2={i * lh + lh / 2} className="ld-grid" /><text x={L - 10} y={i * lh + lh / 2 + 4} textAnchor="end" className="ld-axis">{PLATS[k]?.label || k}</text></g>)}
    {d.dots.map((x, i) => { const y = lanes.indexOf(x.source) * lh + lh / 2, c = x.sentiment === 'positive' ? '#0a7a4b' : x.sentiment === 'negative' ? '#c8452b' : '#9aa69f'; return <circle key={i} cx={X(x.at)} cy={y} r={rad(x.size)} fill={c} fillOpacity={x.big ? 0.9 : 0.35} stroke={x.big ? '#17231e' : 'none'} strokeWidth="1.5" />; })}
    {ticks.map((t) => <text key={t} x={X(t)} y={H - 6} textAnchor="middle" className="ld-axis">{new Date(t * 1000).toLocaleString('en-IN', t1 - t0 > 3 * 86400 ? { day: 'numeric', month: 'short' } : { day: 'numeric', hour: 'numeric' })}</text>)}
  </svg><p className="ld-legend"><span><i style={{ background: '#0a7a4b' }} />Positive</span><span><i style={{ background: '#c8452b' }} />Negative</span><span><i style={{ background: '#9aa69f' }} />Neutral</span></p></figure>;
}

/* ---------- 6. Leader against leader ---------- */
function Mirror({ label, a, b, fmt = (v) => v, max, hint, low }) {
  const top = max || Math.max(1, Math.abs(a || 0), Math.abs(b || 0)), win = a === b || a == null || b == null ? 0 : (a > b) !== !!low ? -1 : 1;
  return <div className="vz-mir"><span className={`vz-mir-v${win === -1 ? ' win' : ''}`}>{a == null ? '-' : fmt(a)}</span>
    <span className="vz-mir-bar l"><i style={{ width: `${(Math.abs(a || 0) / top) * 100}%` }} /></span><span className="vz-mir-k">{label}{hint && <small>{hint}</small>}</span><span className="vz-mir-bar r"><i style={{ width: `${(Math.abs(b || 0) / top) * 100}%` }} /></span>
    <span className={`vz-mir-v${win === 1 ? ' win' : ''}`}>{b == null ? '-' : fmt(b)}</span></div>;
}
export function FaceOff({ d, w, base, period, open }) {
  const ppl = [...d.people].sort((a, b) => b.n - a.n), [A, setA] = useState(ppl[0]?.name), [B, setB] = useState(ppl[1]?.name);
  const ia = d.people.findIndex((x) => x.name === A), ib = d.people.findIndex((x) => x.name === B), pa = d.people[ia], pb = d.people[ib];
  const { d: xa } = useData(A ? `${base}/listen/watch/${w.id}/person?${period}&name=${encodeURIComponent(A)}` : null), { d: xb } = useData(B ? `${base}/listen/watch/${w.id}/person?${period}&name=${encodeURIComponent(B)}` : null);
  if (ppl.length < 2) return <section className="ld-card ld-pad"><p className="muted">Add at least two people or parties to compare in Change words and alerts.</p></section>;
  const ca = PEOPLE_COLORS[ia % PEOPLE_COLORS.length], cb = PEOPLE_COLORS[ib % PEOPLE_COLORS.length] === ca ? '#7c3aed' : PEOPLE_COLORS[ib % PEOPLE_COLORS.length];
  const pc = (v) => `${v}%`, chg = (p) => (p.wasN >= 10 ? Math.round((p.n / p.wasN - 1) * 100) : null);
  const sel = (v, set, other) => <select value={v} onChange={(e) => set(e.target.value)} aria-label="Choose who to compare">{ppl.map((p) => <option key={p.name} value={p.name} disabled={p.name === other}>{p.name}</option>)}</select>;
  const days = xa && xb ? [...new Set([...xa.days, ...xb.days].map((x) => x.day))].sort() : [];
  const fake = { days: days.map((dd) => ({ day: dd, n: Number(xa.days.find((x) => x.day === dd)?.n || 0) + Number(xb.days.find((x) => x.day === dd)?.n || 0) })), personDays: [...(xa?.days || []).map((x) => ({ ...x, k: A })), ...(xb?.days || []).map((x) => ({ ...x, k: B }))] };
  const bigLine = pa.bigN >= 3 && pb.bigN >= 3 ? (() => { const a2 = share(pa.bigPos, pa.bigN), b2 = share(pb.bigPos, pb.bigN); return a2 === b2 ? `Big voices are as positive about ${A} as about ${B} (${a2}%).` : `Big voices are more positive about ${a2 > b2 ? A : B} (${Math.max(a2, b2)}% of their posts) than about ${a2 > b2 ? B : A} (${Math.min(a2, b2)}%).`; })() : 'Too few big-voice posts about one of them to compare.';
  return <div className="ld-stack">
    <section className="ld-card vz-vs" style={{ '--a': ca, '--b': cb }}>
      <div className="vz-vs-head"><div className="vz-vs-name a">{sel(A, setA, B)}<b>{n0(pa.n)}</b><span>posts</span></div><span className="vz-vs-x">vs</span><div className="vz-vs-name b">{sel(B, setB, A)}<b>{n0(pb.n)}</b><span>posts</span></div></div>
      <div className="vz-mirs">
        <Mirror label="Share of talk" a={pa.share} b={pb.share} fmt={pc} max={100} />
        <Mirror label="Positive" hint="% of their posts" a={share(pa.pos, pa.n)} b={share(pb.pos, pb.n)} fmt={pc} max={100} />
        <Mirror low label="Negative" hint="% of their posts" a={share(pa.neg, pa.n)} b={share(pb.neg, pb.n)} fmt={pc} max={100} />
        <Mirror label="Big voices positive" hint="% of big-voice posts" a={pa.bigN ? share(pa.bigPos, pa.bigN) : null} b={pb.bigN ? share(pb.bigPos, pb.bigN) : null} fmt={pc} max={100} />
        <Mirror low label="Big voices negative" a={pa.bigN ? share(pa.bigNeg, pa.bigN) : null} b={pb.bigN ? share(pb.bigNeg, pb.bigN) : null} fmt={pc} max={100} />
        <Mirror label="Views seen" a={pa.reach} b={pb.reach} fmt={short} />
        <Mirror label="Talk, change" hint="against the period before" a={chg(pa)} b={chg(pb)} fmt={(v) => `${v > 0 ? '+' : ''}${v}%`} max={Math.max(1, Math.abs(chg(pa) || 0), Math.abs(chg(pb) || 0))} />
      </div>
      <p className="vz-vs-line">{bigLine} The better number in each row is marked; for negative, lower is better.</p>
    </section>
    {xa && xb ? <>
      <section className="ld-card ld-pad"><b>Posts a day</b><Trend d={fake} people={[{ name: A, n: 1 }, { name: B, n: 1 }]} colors={[ca, cb]} /></section>
      <div className="ld-two">{[[A, xa, ca], [B, xb, cb]].map(([name, x, c]) => <section key={name} className="ld-card ld-pad vz-side" style={{ '--c': c }}><b className="vz-side-name">{name}</b>
        <span className="small muted">Where</span><div className="vz-chips">{x.platforms.map((p) => <span key={p.k} className="vz-chip">{PLATS[p.k]?.label || p.k} <b>{p.n}</b></span>)}</div>
        <span className="small muted">States named</span><div className="vz-chips">{x.states.slice(0, 6).map((s) => <span key={s.k} className="vz-chip">{s.k} <b>{s.n}</b></span>)}{!x.states.length && <span className="small muted">None</span>}</div>
        <b className="ld-up">Most seen positive</b>{x.best[0] ? <PostRow p={x.best[0]} /> : <p className="small muted">None</p>}
        <b className="ld-down">Most seen negative</b>{x.worst[0] ? <PostRow p={x.worst[0]} /> : <p className="small muted">None</p>}
        <button type="button" className="btn btn-sm" onClick={() => open({ filter: { person: name }, title: `Posts about ${name}`, about: 'Posts that name them, big voices first.' })}>All posts about {name}</button>
      </section>)}</div>
    </> : <Wait />}
  </div>;
}

/* ---------- 7. TV mode: the office wall. Turns by itself every 20 seconds; the data comes in every minute. ---------- */
export function TvMode({ d, w, days, base, close }) {
  const { b } = useBrief(base, w.id, days), [i, setI] = useState(0), [stop, setStop] = useState(false), [now, setNow] = useState(Date.now()), ref = useRef(null);
  const ppl = [...d.people].filter((p) => p.n > 0).sort((a, c) => c.n - a.n), feed = [...(d.top || []), ...(d.news || [])].sort((a, c) => Number(c.at) - Number(a.at)).slice(0, 6), risk = [...(d.riskPosts || []), ...(d.hotNegative || [])].slice(0, 4);
  const views = [
    ['Right now', <div className="tv-now"><div className="tv-kpis">{[['Posts', n0(d.n)], ['Positive', `${share(d.pos, d.read)}%`, 'g'], ['Negative', `${share(d.neg, d.read)}%`, 'r'], ['Big voices', n0(d.big?.n)], ['Needs a look', n0(d.risks)]].map(([k, v, c]) => <div key={k}><span>{k}</span><b className={c || ''}>{v}</b></div>)}</div>
      {b?.headline ? <><p className="tv-head">{b.headline}</p><ul className="tv-lines">{b.points.slice(0, 3).map((l) => <li key={l}>{l}</li>)}</ul></> : <ul className="tv-lines">{summaryLines(d, days).slice(0, 4).map((l) => <li key={l}>{l}</li>)}</ul>}</div>],
    ppl.length >= 2 && ['Who people talk about', <div className="tv-board">{ppl.slice(0, 6).map((p) => { const c = PEOPLE_COLORS[d.people.indexOf(p) % PEOPLE_COLORS.length]; return <div key={p.name} className="tv-person"><b>{p.name}</b><span className="tv-bar"><i style={{ width: `${p.share}%`, background: c }} /></span><span className="tv-share">{p.share}%</span><span className="tv-pn"><span className="g">{share(p.pos, p.n)}%</span> / <span className="r">{share(p.neg, p.n)}%</span></span></div>; })}<p className="tv-note">Bar: share of talk. Green: positive. Red: negative.</p></div>],
    d.states.length > 0 && ['Where in India', <IndiaMap rows={d.states} dark />],
    d.stories.length > 0 && ['Stories people tell', <StoryMap stories={d.stories.slice(0, 14)} dark W={1000} H={420} />],
    feed.length > 0 && ['Latest from big voices', <div className="tv-feed">{feed.map((p) => <div key={p.id}><From p={p} /><p>{cut(textOf(p), 180)}</p><small>{clock(Number(p.at))}{stat(p) ? `, ${stat(p)}` : ''}</small></div>)}</div>],
    risk.length > 0 && ['Needs a look', <div className="tv-feed bad">{risk.map((p) => <div key={p.id}><From p={p} /><p>{cut(textOf(p), 180)}</p><small>{p.risk ? `Possible ${p.risk}` : 'Negative, from a big voice'}</small></div>)}</div>],
    d.spikes?.length > 0 && ['Busy days', <div className="tv-feed">{d.spikes.map((s) => <div key={s.day}><b>{day(s.day)}: {s.n} posts, {s.times}× a usual day</b><p>{b?.spikes?.find((x) => x.day === s.day)?.why || s.why}</p></div>)}</div>],
  ].filter(Boolean), cur = views[i % views.length];
  useEffect(() => { const t = setInterval(() => { setNow(Date.now()); }, 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (stop) return undefined; const t = setTimeout(() => setI((x) => (x + 1) % views.length), 20000); return () => clearTimeout(t); }, [i, stop, views.length]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') close(); if (e.key === ' ') { e.preventDefault(); setStop((s) => !s); } if (e.key === 'ArrowRight') setI((x) => (x + 1) % views.length); if (e.key === 'ArrowLeft') setI((x) => (x - 1 + views.length) % views.length); };
    window.addEventListener('keydown', k); document.body.classList.add('ps-on');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('ps-on'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, [views.length]);
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : ref.current?.requestFullscreen?.())?.catch?.(() => {});
  return createPortal(<div className="tv" ref={ref} role="dialog" aria-modal="true" aria-label={`TV mode: ${w.name}`}>
    <header className="tv-top"><span className="tv-live"><i />Live</span><b>{w.name}</b><span className="tv-dim">{PERIOD[days] || 'chosen dates'}</span><span className="tv-clock">{new Date(now).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
      <span className="tv-acts"><button type="button" onClick={() => setStop(!stop)}>{stop ? 'Play' : 'Pause'}</button><button type="button" onClick={full}>Full screen</button><button type="button" onClick={close}>Close</button></span></header>
    <section key={cur[0]} className="tv-view"><h2>{cur[0]}</h2>{cur[1]}</section>
    <footer className="tv-foot"><div className="tv-dots">{views.map(([t], k) => <button key={t} type="button" className={k === i % views.length ? 'on' : ''} onClick={() => setI(k)}>{t}</button>)}</div>
      {!stop && <span className="tv-prog" key={i}><i /></span>}<span className="tv-dim">Public posts. Feelings read by AI. New data every minute.</span></footer>
  </div>, portalRoot());
}

// OnO Intelligence: parts and logic that both looks use (Discovery logic, filters pieces, live lookup, charts, profile panels).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { media } from '../api.js';
import { EMPTY, activeKeys, call, chipText, fmt, inr, looksLikeHandle, partsOf, pct, useLoad, OI } from './data.js';
import { CompareButton, Icon, SaveText, Trouble, Who, fansOf, lastBrief, toQuery, useOi } from './ui.jsx';

export const Pick = ({ label, value, onChange, any, options }) => <label className="oi-field"><span>{label}</span><select value={value} onChange={(e) => onChange(e.target.value)}><option value="">{any}</option>{options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>))}</select></label>;
// A value that came from a typed brief (e.g. 65%) may not be in the list: add it so the box shows the truth.
export const withValue = (opts, v, text) => (v && !opts.some((o) => o[0] === v) ? [...opts, [v, text(v)]].sort((a, b) => a[0] - b[0]) : opts);
export const steps = (arr, text) => arr.map((v) => [String(v), text(v)]);
// Filters from the client's list that need data which grows over time: age and growth appear once we have readings.
export function ExtraFilters({ f, set }) {
  const { home } = useOi(), h = home.data || {}, [brand, setBrand] = useState(f.brand);
  useEffect(() => setBrand(f.brand), [f.brand]);
  const view = (v) => `Up to ₹${v}`, up = (v) => `${v}% or more a month`, save = () => brand.trim() !== f.brand && set({ brand: brand.trim() });
  return <>
    {(h.ages?.length > 0 || f.age) && <Pick label="Main age group" any="Any age" value={f.age} onChange={(v) => set({ age: v })} options={[...new Set([...(h.ages || []), ...(f.age ? [f.age] : [])])]} />}
    {(h.growth || f.growth) && <Pick label="Follower growth" any="Any" value={f.growth} onChange={(v) => set({ growth: v })} options={withValue(steps([1, 3, 5, 10], up), f.growth, up)} />}
    <Pick label="Cost for one view" any="Any" value={f.cpv} onChange={(v) => set({ cpv: v })} options={withValue(steps([0.3, 0.5, 0.75, 1], view), f.cpv, view)} />
    <Pick label="Cost for a like or comment" any="Any" value={f.cpe} onChange={(v) => set({ cpe: v })} options={withValue(steps([5, 10, 20, 50], view), f.cpe, view)} />
    <label className="oi-field"><span>Worked with a brand</span><input value={brand} onChange={(e) => setBrand(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} placeholder="Brand name" maxLength="60" /></label>
  </>;
}
// Search by name: as the visitor types, matching creators from our list show under the box (click opens their page,
// or their own Instagram/YouTube profile when we have not read them yet), then a way to look on Instagram itself.
const fans = (n) => (n == null ? '' : `${fmt(n)} followers`);
function NameFace({ c }) {
  const [bad, setBad] = useState(false), ini = [...String(c.name || c.username || '?').replace(/[^\p{L}\p{N} ._]/gu, '').trim().split(/[\s._]+/).filter(Boolean).slice(0, 2)].map((w) => [...w][0]).join('').toUpperCase() || '?';
  const T = [['#d9f99d', '#285c14'], ['#a7f3d0', '#0b5a42'], ['#bfdbfe', '#1f3f94'], ['#fde68a', '#7a4a06'], ['#ddd6fe', '#4a2f9c'], ['#fecdd3', '#8f2540']][c.id % 6];
  return c.photo && !bad ? <img className="oi-sg-pic" src={media(c.photo)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <span className="oi-sg-pic" style={{ background: T[0], color: T[1] }} aria-hidden="true">{ini}</span>;
}
export function NameSearch({ q, find }) {
  const [v, setV] = useState(q), [d, setD] = useState(null), [open, setOpen] = useState(false), [hi, setHi] = useState(-1), go = useNavigate(), box = useRef(null);
  const word = v.trim().replace(/^@/, ''), handle = /^[\w.]{2,30}$/.test(word);
  useEffect(() => {
    if (word.length < 2) { setD(null); return undefined; }
    const ac = new AbortController(), t = setTimeout(() => call(`/names?q=${encodeURIComponent(word)}`, { signal: ac.signal }).then((x) => setD(x)).catch(() => {}), 200);
    return () => { clearTimeout(t); ac.abort(); };
  }, [word]);
  useEffect(() => { const out = (e) => box.current && !box.current.contains(e.target) && setOpen(false); document.addEventListener('pointerdown', out); return () => document.removeEventListener('pointerdown', out); }, []);
  const names = d && d.q === word ? d.names : [];
  const ig = [handle && { k: 'look', label: `Look up @${word} on Instagram`, note: 'We read it live and add it if it is a creator' }, { k: 'ig', label: `Search "${word}" on Instagram`, note: 'Opens Instagram in a new tab' }].filter(Boolean);
  const rows = word.length >= 2 ? [...names.map((c) => ({ k: `c${c.id}`, c })), ...ig] : [];
  const pick = (r) => {
    setOpen(false);
    if (r.c) { if (r.c.live) go(`${OI}/creator/${r.c.id}`, { state: { from: 'search' } }); else window.open(r.c.profile, '_blank', 'noopener'); }
    else if (r.k === 'look') find(`@${word}`);
    else window.open(`https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(word)}`, '_blank', 'noopener');
  };
  const key = (e) => {
    if (!open || !rows.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((hi + 1) % rows.length); } else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(hi <= 0 ? rows.length - 1 : hi - 1); } else if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); pick(rows[hi]); }
  };
  return <form ref={box} className="oi-name oi-sg-wrap" role="search" onSubmit={(e) => { e.preventDefault(); setOpen(false); find(v.trim()); }}>
    <input type="search" value={v} onChange={(e) => { setV(e.target.value); setOpen(true); setHi(-1); if (!e.target.value && q) find(''); }} onFocus={() => setOpen(true)} onKeyDown={key} placeholder="Name, @handle or a word in their bio" aria-label="Search by name, handle or bio" autoComplete="off" role="combobox" aria-expanded={open && rows.length > 0} aria-controls="oi-sg" />
    <button className="oi-btn small"><Icon name="search" size={17} />Search</button>
    {open && rows.length > 0 && <div className="oi-sg" id="oi-sg" role="listbox">
      <p className="oi-sg-h">{!d || d.q !== word ? 'Looking in our list…' : d.total ? `In our list: ${d.total.toLocaleString('en-IN')} match${d.total === 1 ? '' : 'es'}${d.total > names.length ? `, top ${names.length} shown` : ''}` : 'Not in our list'}</p>
      {rows.map((r, i) => r.c ? <button type="button" key={r.k} role="option" aria-selected={i === hi} className={`oi-sg-row${i === hi ? ' on' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => pick(r)}>
        <NameFace c={r.c} /><span className="oi-sg-txt"><b>{r.c.name}{r.c.verified && <span className="oi-sg-tick" title="Verified">✓</span>}</b><span>@{r.c.username} · {r.c.platform === 'youtube' ? 'YouTube' : 'Instagram'}{r.c.followers != null && ` · ${fans(r.c.followers)}`}</span></span>
        <span className={`oi-sg-go${r.c.live ? '' : ' out'}`}>{r.c.live ? 'Open page' : 'Open profile'}</span></button>
        : <button type="button" key={r.k} role="option" aria-selected={i === hi} className={`oi-sg-row oi-sg-ig${i === hi ? ' on' : ''}${r.k === 'look' ? ' first' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => pick(r)}>
          {i === names.length && <span className="oi-sg-h2">From Instagram</span>}
          <span className="oi-sg-pic ig" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="2.2" /><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2.2" /><circle cx="17.2" cy="6.8" r="1.3" fill="currentColor" /></svg></span>
          <span className="oi-sg-txt"><b>{r.label}</b><span>{r.note}</span></span></button>)}
      {d?.total > names.length && <button type="submit" className="oi-sg-all">See all {d.total.toLocaleString('en-IN')} on the list</button>}
    </div>}
  </form>;
}
export function Table({ list }) {
  return <div className="oi-scroll"><table className="oi-table"><thead><tr><th>Creator</th><th className="n">Followers</th><th className="n">Typical views</th><th className="n">Engagement</th><th className="n">Est. rate</th><th className="n">OnO Score</th><th><span className="oi-sr">Actions</span></th></tr></thead>
    <tbody>{list.map((c) => <tr key={c.id}><td><Who c={c} /></td><td className="n">{fmt(c.followers)}</td><td className="n">{fmt(c.medianViews)}</td><td className="n">{c.engagement == null ? 'Hidden' : pct(c.engagement)}</td><td className="n">{c.noPaid ? 'Not for paid promotion' : c.rate ? inr(c.rate) : 'On request'}</td><td className="n"><b>{c.score ?? 'No score'}</b></td><td className="act"><SaveText c={c} /><CompareButton c={c} /></td></tr>)}</tbody></table></div>;
}
// Everything Discovery needs, without the drawing: both looks use it.
export function useDiscovery() {
  const [view, setView] = useState(() => { try { return localStorage.getItem('onoin_view') === 'table' ? 'table' : 'cards'; } catch { return 'cards'; } });
  const show = (v) => { setView(v); try { localStorage.setItem('onoin_view', v); } catch {} };
  const [sp, setSp] = useSearchParams();
  const { yt, home } = useOi(), noYt = !yt && home.data && sp.get('platform') === 'youtube';
  const f = useMemo(() => { const o = { ...EMPTY }; for (const k of Object.keys(EMPTY)) if (sp.get(k)) o[k] = sp.get(k); if (!yt) o.platform = ''; return o; }, [sp, yt]);
  const brief = sp.get('brief') || '';
  const said = brief || activeKeys(f).map((k) => chipText(k, f[k])).join(', ');
  useEffect(() => { if (said) lastBrief(said); }, [said]);
  const [open, setOpen] = useState(false), [more, setMore] = useState([]), [busy, setBusy] = useState(false), [moreErr, setMoreErr] = useState('');
  const want = Number(f.count) || 0, base = `/search?${toQuery({ ...f, count: '' })}${f.sort !== 'score' ? '' : '&sort=score'}`;
  const { data, error, loading, retry } = useLoad(`${base}&limit=${want ? Math.min(24, want) : 24}`, true);
  useEffect(() => { setMore([]); setMoreErr(''); }, [base, want]);
  const set = (patch) => { const q = new URLSearchParams(toQuery({ ...f, ...patch })); if (brief) q.set('brief', brief); setSp(q, { replace: true }); };
  const total = data?.total ?? 0, max = want ? Math.min(want, total) : total, list = data ? [...data.creators, ...more].slice(0, max) : [];
  const now = useRef(base); now.current = base;
  const showMore = async () => {
    setBusy(true); setMoreErr('');
    try { const d = await call(`${base}&offset=${list.length}&limit=${Math.min(24, max - list.length)}`); if (now.current === base) setMore((m) => { const have = new Set([...data.creators, ...m].map((c) => c.id)); return [...m, ...d.creators.filter((c) => !have.has(c.id))]; }); } catch (e) { setMoreErr(e.message); }
    setBusy(false);
  };
  const keys = activeKeys(f), loose = f.q && looksLikeHandle(f.q) ? [] : data?.loosen || [], plural = (n) => `${n.toLocaleString('en-IN')} creator${n === 1 ? '' : 's'}`;
  return { yt, f, set, setSp, keys, loose, plural, data, error, loading, retry, want, total, max, list, showMore, busy, moreErr, open, setOpen, view, show, noYt };
}
export const Chips = ({ f, set, keys }) => (keys.length > 0 || f.count) && (<div className="oi-chips">{[...keys, ...(f.count ? ['count'] : [])].map((k) => <button type="button" key={k} onClick={() => set({ [k]: '', ...(k === 'category' ? { sub: '' } : {}) })} aria-label={`Remove ${chipText(k, f[k])}`}>{chipText(k, f[k])}<Icon name="close" size={13} /></button>)}</div>);
export function Notes({ yt, f, set, setSp, loose, plural, data, error, retry, total, noYt }) {
  return <>
          {loose.length > 0 && <div className="oi-loose"><p>{total ? 'Want more to choose from?' : 'No creator meets every condition.'} Remove one:</p>{loose.map((x) => <button type="button" key={x.key} onClick={() => set({ [x.key]: '' })}>{chipText(x.key, f[x.key])}<b>gives {x.total}</b></button>)}</div>}
          {error && <Trouble error={error} retry={retry} />}
          {noYt && <p className="oi-note">Only Instagram creators are listed right now, so these are from Instagram.</p>}
          {data?.noAudience > 0 && <p className="oi-note">{plural(data.noAudience)} left out because {yt ? 'Instagram or YouTube' : 'Instagram'} does not share their audience. <button type="button" className="oi-text" onClick={() => set({ women: '', age: '' })}>Include them</button></p>}
          {data && !total && f.q && looksLikeHandle(f.q) && <LiveLook handle={f.q} />}
          {data && !total && !loose.length && !(f.q && looksLikeHandle(f.q)) && <div className="oi-loose"><p>No creator found. Try the exact @handle, or clear the filters and start with a category.</p><button type="button" onClick={() => setSp({})}>Clear filters</button></div>}
  </>;
}

// A brand typed one exact account we do not list yet: the server reads it live, which takes a minute or two.
function LiveLook({ handle }) {
  const go = useNavigate();
  const [st, setSt] = useState(''), [err, setErr] = useState(''), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const look = async () => {
    setErr(''); setSt('wait');
    try {
      const d = await call('/find', { body: { handle } });
      for (let i = 0; alive.current && i < 20; i++) {
        const ok = d.ready || (await call(`/creator/${d.id}`).then((x) => x.creator.posts.length > 0).catch(() => false));
        if (ok) return alive.current && go(`${OI}/creator/${d.id}`, { state: { from: 'search' } });
        await new Promise((r) => setTimeout(r, 12000));
      }
      if (alive.current) { setSt(''); setErr('This account could not be listed yet. OnO lists people who create content, not brands or pages. If it is a creator, try again in 10 minutes.'); }
    } catch (e) { if (alive.current) { setSt(''); setErr(e.message); } }
  };
  return <div className="oi-loose"><p>{st ? `Reading ${handle}. This takes about 2 minutes, keep this page open.` : `${handle} is not in the list yet.`}</p>{!st && <button type="button" onClick={look}>Look it up now</button>}{err && <p className="oi-err" role="alert">{err}</p>}</div>;
}

/* ---------- charts ---------- */
const short = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export function GrowthChart({ c }) {
  const [hi, setHi] = useState(null);
  const g = c.growth;
  if (g.length < 2) return <p>{g.length ? <>We started counting on {short(g[0].day)} with <b>{fmt(g[0].followers)}</b>. The chart appears after the next reading.</> : 'No reading yet.'}</p>;
  const W = 640, H = 220, L = 66, B = 32, d = g.map((x) => x.followers), t = g.map((x) => Date.parse(x.day)), t0 = t[0], t1 = t.at(-1);
  const lo = Math.min(...d), mx = Math.max(...d), pad = (mx - lo) * 0.12 || mx * 0.01 || 1, y0 = Math.max(0, lo - pad), y1 = mx + pad;
  const X = (i) => L + ((t[i] - t0) / (t1 - t0)) * (W - L - 26), Y = (v) => 10 + (1 - (v - y0) / (y1 - y0)) * (H - B - 10);
  const move = (e) => { const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W; setHi(d.reduce((b, _, i) => (Math.abs(X(i) - x) < Math.abs(X(b) - x) ? i : b), 0)); };
  const i = hi != null && hi < d.length ? hi : d.length - 1, diff = d[i] - d[0], ticks = mx > lo ? [lo, (lo + mx) / 2, mx] : [mx];
  return (
    <figure className="oi-chart">
      <figcaption><b>{d[i].toLocaleString('en-IN')}</b> on {short(g[i].day)}{i > 0 && `, ${diff >= 0 ? 'up' : 'down'} ${Math.abs(diff).toLocaleString('en-IN')} since ${short(g[0].day)}`}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} onPointerMove={move} onPointerLeave={() => setHi(null)} role="img" aria-label={`From ${d[0]} on ${g[0].day} to ${d.at(-1)} on ${g.at(-1).day}`}>
        {ticks.map((v) => <g key={v}><line x1={L} x2={W - 26} y1={Y(v)} y2={Y(v)} className="grid" /><text x={L - 8} y={Y(v) + 4} textAnchor="end">{fmt(Math.round(v))}</text></g>)}
        <text x={L} y={H - 6}>{short(g[0].day)}</text><text x={W - 26} y={H - 6} textAnchor="end">{short(g.at(-1).day)}</text>
        <line x1={X(i)} x2={X(i)} y1={10} y2={H - B} className="cross" />
        <polyline points={d.map((v, k) => `${X(k)},${Y(v)}`).join(' ')} className="line" /><circle cx={X(i)} cy={Y(d[i])} r="6" className="dot" />
      </svg>
    </figure>
  );
}
const ago = (t) => { const n = Math.max(0, Math.floor((Date.now() / 1000 - t) / 86400)); return n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
export function PostsChart({ c }) {
  const posts = [...c.posts].reverse(), [hi, setHi] = useState(null);
  const at = hi != null && hi < posts.length ? hi : posts.length - 1, p = posts[at], mx = Math.max(1, ...posts.map((x) => x.v));
  return (
    <figure className="oi-chart">
      <figcaption><b>{fmt(p.v)} views</b>, {p.l ? `${fmt(p.l)} likes` : 'likes hidden'}, {fmt(p.c)} comments, {p.p ? 'paid post' : 'own post'}, {ago(p.t)}. <a className="oi-link" href={p.u} target="_blank" rel="noreferrer">Open post</a></figcaption>
      <div className="oi-bars">{posts.map((x, k) => <button type="button" key={x.u} className={`${x.p ? 'paid' : ''} ${k === at ? 'on' : ''}`} onPointerEnter={() => setHi(k)} onFocus={() => setHi(k)} onClick={() => setHi(k)} aria-label={`${fmt(x.v)} views, ${x.p ? 'paid post' : 'own post'}, ${ago(x.t)}`}><i style={{ height: `${Math.max(1, (x.v / mx) * 100)}%` }} /></button>)}</div>
      <div className="oi-legend"><span><i />Own posts</span><span><i className="paid" />Paid posts</span></div>
    </figure>
  );
}
export const Meter = ({ rows }) => { const mx = Math.max(...rows.map((r) => r[1])); return <ul className="oi-meter">{rows.map(([k, v]) => <li key={k}><span>{k}</span><i><em style={{ width: `${(v / mx) * 100}%` }} /></i><b>{v}%</b></li>)}</ul>; };

/* ---------- creator profile ---------- */
const avg = (a) => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null);
const NOUN = { video: 'video', short: 'Short', reel: 'reel' };
export const nounOf = (c) => NOUN[c.formats?.main] || 'post';
export const ScoreList = ({ c }) => (<ul>{partsOf(c).map((p) => <li key={p.key} className={p.value == null ? 'none' : ''}><span><b>{p.label}</b>{p.about}</span><i><em style={{ width: `${p.value ?? 0}%` }} /></i><strong>{p.value == null ? 'Not counted' : p.value}</strong></li>)}</ul>);
// Where each number comes from, how old it is and how far it can be trusted.
function Sure({ c }) {
  const from = c.platform === 'youtube' ? 'YouTube' : 'Instagram', n = c.posts.length, day = (t) => (t ? new Date(t * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const rows = [['Followers and views', `Read from ${from}${c.updatedAt ? ` on ${day(c.updatedAt)}` : ''}`, 'High'], ['Typical views', `Middle value of ${n} recent posts`, n >= 10 ? 'High' : 'Medium'], ['Engagement', c.engagement == null ? 'Likes are hidden' : 'Likes and comments on those posts', c.engagement == null ? 'Not available' : n >= 10 ? 'High' : 'Medium'],
    ['Audience check', 'Our estimate from public numbers', c.quality == null ? 'Not available' : 'Medium'], ['Women, age and cities', c.audience ? `Shared by Instagram${c.audienceAt ? ` on ${day(c.audienceAt)}` : ''}` : 'Not shared', c.audience ? 'High' : 'Not available'], ['Rate', 'Our estimate. OnO confirms it with the creator', c.rate ? 'Low until confirmed' : 'Not available'], ['Category, city and language', 'Read by AI from the bio and captions', 'Medium']];
  return <section className="full"><h2>How sure are these numbers</h2><div className="oi-scroll flat"><table className="oi-table"><thead><tr><th>Number</th><th>Where it comes from</th><th>How sure</th></tr></thead><tbody>{rows.map(([a, b, d]) => <tr key={a}><td>{a}</td><td>{b}</td><td><b>{d}</b></td></tr>)}</tbody></table></div></section>;
}
export function ProfilePanels({ c }) {
  const [posts, setPosts] = useState(2);
  const range = c.rateRange, rate = c.rate, a = c.audience, one = nounOf(c);
  const own = avg(c.posts.filter((p) => !p.p && p.v).map((p) => p.v)), paid = avg(c.posts.filter((p) => p.p && p.v).map((p) => p.v));
  const level = c.quality == null ? null : c.quality >= 80 ? ['good', 'check', 'Looks healthy'] : c.quality >= 65 ? ['mid', 'alert', 'Check before you book'] : ['bad', 'alert', 'Needs a closer look'];
  return (
      <div className="oi-panels">
        <section className="wide"><h2>{fansOf(c)} day by day</h2><GrowthChart c={c} /></section>
        <section><h2>Is the audience real?</h2>{level ? <><p className={`oi-level ${level[0]}`}><Icon name={level[1]} size={18} />{level[2]}</p><p className="oi-big">{c.quality}<small> / 100</small></p>
          <ul className="oi-checks">{(c.checks || []).map(([ok, text]) => <li key={text} className={ok ? '' : 'warn'}><Icon name={ok ? 'check' : 'alert'} size={16} />{text}</li>)}</ul></> : <p>Not enough posts with visible likes to check this audience.</p>}
          <p className="oi-note">An estimate from public numbers. It cannot prove that any follower is fake.</p></section>
        {c.posts.length > 0 && <section className="wide"><h2>Last {c.posts.length} {one}s</h2><PostsChart c={c} /><p className="oi-compare">{paid ? <>Own posts average <b>{fmt(own)}</b> views and paid posts <b>{fmt(paid)}</b>.</> : <>No post marked as paid. Own posts average <b>{fmt(own)}</b> views.</>}</p></section>}
        <section><h2>Plan a budget</h2>{c.noPaid ? <p className="oi-nopaid">Public figure, not for paid promotion. Leaders, parties, the armed forces and the President's office are listed so you can see their reach; they are not booked for brand posts.</p> : range ? <><label className="oi-field"><span>How many {one}s</span><input type="number" min="1" max="20" value={posts} onChange={(e) => setPosts(e.target.value)} onBlur={() => setPosts(Math.max(1, Math.min(20, Number(posts) || 1)))} /></label>
          {(() => { const n = Math.max(1, Math.min(20, Math.round(Number(posts)) || 1)); return <dl className="oi-plan"><div><dt>{c.rateOwn ? 'Cost' : 'Estimated cost'}</dt><dd>{range[0] === range[1] ? inr(range[0] * n) : <>{inr(range[0] * n)} to {inr(range[1] * n)}</>}</dd></div><div><dt>Expected views</dt><dd>{fmt(c.medianViews * n)}</dd></div>{c.medianInteractions > 0 && <div><dt>Cost per like or comment</dt><dd>₹{(rate / c.medianInteractions).toFixed(1)}</dd></div>}</dl>; })()}
          <p className="oi-note">{c.rateOwn ? 'Rate a post from OnO\'s own records. OnO confirms it with the creator for your dates.' : <>Estimate at ₹{c.cpv} a view for {c.category}. OnO confirms the final rate with the creator.</>}</p></> : <p>OnO will ask the creator for a rate.</p>}</section>
        {a ? <>
          {a.women != null && <section><h2>Women and men</h2><div className="oi-split" role="img" aria-label={`${a.women}% women, ${100 - a.women}% men`}><i style={{ flexGrow: a.women }} /><i className="m" style={{ flexGrow: 100 - a.women }} /></div><div className="oi-legend spread"><span><i />Women <b>{a.women}%</b></span><span><i className="m" />Men <b>{100 - a.women}%</b></span></div><p className="oi-note">People who liked, commented, shared or saved in the last 14 days. Source: Instagram.</p></section>}
          {a.ages && <section><h2>Age</h2><Meter rows={a.ages} /></section>}
          {a.cities && <section><h2>Top cities</h2><Meter rows={a.cities} /></section>}
        </> : <section><h2>Who is watching</h2><p>{c.platform === 'youtube' ? 'YouTube shows age, gender and city only to the channel owner. OnO can ask the creator for it.' : 'Instagram does not share this for the creator yet. OnO can ask the creator for it.'}</p></section>}
        <section className="full"><h2>Brands they worked with</h2>{c.brands.length ? <p className="oi-tags">{c.brands.map((b) => <Link key={b.name} to={`${OI}/brands?brand=${encodeURIComponent(b.name)}`}>{b.name}</Link>)}</p> : <p>No marked brand work found in recent posts.</p>}<p className="oi-note">From posts marked as an ad or paid partnership. Unmarked brand work does not appear here.</p></section>
        <Sure c={c} />
      </div>
  );
}

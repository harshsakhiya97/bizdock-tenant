// Creator Rates: the team's own rate of a creator wins over the estimate.
import { useEffect, useState } from 'react';
import { api, media } from '../api.js';

const inr = (v) => (v == null ? '-' : `₹${Math.round(v).toLocaleString('en-IN')}`);
export const short = (v) => (v == null ? '-' : v >= 1e7 ? `${+(v / 1e7).toFixed(1)} Cr` : v >= 1e5 ? `${+(v / 1e5).toFixed(1)} L` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : v);

/* ---------- creator rates ---------- */
// The creator's photo; if there is none yet (or it does not load): their initials on a soft colour, never someone else's face
const TINT = [['#d9f99d', '#285c14'], ['#a7f3d0', '#0b5a42'], ['#bfdbfe', '#1f3f94'], ['#fde68a', '#7a4a06'], ['#ddd6fe', '#4a2f9c'], ['#fecdd3', '#8f2540']];
const initials = (c) => [...String(c.name || c.username || '?').replace(/[^\p{L}\p{N} ._]/gu, '').trim().split(/[\s._]+/).filter(Boolean).slice(0, 2)].map((w) => [...w][0]).join('').toUpperCase() || '?';
export function Face({ c }) {
  const [bad, setBad] = useState(false), [bg, ink] = TINT[c.id % TINT.length], yt = c.platform === 'youtube';
  useEffect(() => setBad(false), [c.photo]);
  return <span className="ot-pic">
    {c.photo && !bad ? <img src={media(c.photo)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <span className="ot-ini" style={{ background: bg, color: ink }} aria-hidden="true">{initials(c)}</span>}
    <span className={`ot-mark ${yt ? 'yt' : 'ig'}`} title={yt ? 'YouTube' : 'Instagram'}>{yt
      ? <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15V9l5.2 3Z" /></svg>
      : <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="2.2" /><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2.2" /><circle cx="17.2" cy="6.8" r="1.3" fill="currentColor" /></svg>}</span>
  </span>;
}
export const profileUrl = (c) => (c.platform === 'youtube' ? (c.username ? `https://www.youtube.com/@${c.username}` : null) : `https://www.instagram.com/${c.username}/`);
const ago = (t) => (t ? new Date(t * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Never');
export const siteUrl = (c) => `/ono-in/creator/${c.id}`;
function RateRow({ c, adm, canEdit, done }) {
  const [v, setV] = useState(c.rateOwn ?? ''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const save = async (rate) => { setBusy(true); setMsg(''); try { await api(`${adm}/rates/${c.id}`, { method: 'PUT', body: { rate } }); setMsg(rate === null ? 'Back to estimate' : 'Saved'); done(); } catch (e) { setMsg(e.message); } setBusy(false); };
  const changed = String(v) !== String(c.rateOwn ?? '');
  return <tr>
    <td><div className="ot-who"><Face c={c} /><div className="ot-name"><a className="ot-title" href={siteUrl(c)} target="_blank" rel="noreferrer" title="Open on the site">{c.name}</a>
      <div className="small muted">{profileUrl(c) ? <a href={profileUrl(c)} target="_blank" rel="noreferrer">@{c.username}</a> : `@${c.username}`} on {c.platform === 'youtube' ? 'YouTube' : 'Instagram'}</div>
      {!c.done && <div className="ot-wait">Not read yet: photo and views come soon</div>}</div></div></td>
    <td>{c.category ? <span className="ot-cat">{c.category}</span> : '-'}</td><td className="n"><b>{short(c.followers)}</b></td><td className="n">{c.medianViews == null ? <span className="muted">-</span> : short(c.medianViews)}</td>
    <td className="n">{c.estimate ? inr(c.estimate) : 'No estimate'}<div className="small muted">{c.cpv && c.medianViews ? `${short(c.medianViews)} views × ₹${c.cpv}` : ''}</div></td>
    <td>{canEdit ? <form className="ot-rate" onSubmit={(e) => { e.preventDefault(); if (changed) save(v === '' ? null : v); }}>
      <input inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))} placeholder="Actual rate" aria-label={`Actual rate a post for ${c.name}`} />
      <button className="btn btn-primary btn-sm" disabled={busy || !changed}>Save</button>
      {c.rateOwn != null && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => { setV(''); save(null); }}>Use estimate</button>}
    </form> : <b>{c.rateOwn != null ? inr(c.rateOwn) : '-'}</b>}
      <div className="small muted">{msg || (c.rateOwn != null ? `Actual rate, by ${c.by || 'team'}, ${ago(c.at)}` : 'Site shows the estimate')}</div></td>
  </tr>;
}
export function Rates({ adm, canEdit = true }) {
  const [q, setQ] = useState(''), [f, setF] = useState({ category: '', platform: '', only: '', read: '' }), [page, setPage] = useState(0), [d, setD] = useState(null), [err, setErr] = useState('');
  const load = () => api(`${adm}/rates?${new URLSearchParams({ q, ...f, page })}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [q, f, page]);
  const set = (k) => (e) => { setPage(0); setF({ ...f, [k]: e.target.value }); };
  return <>
    <section className="card"><h3>Rate a post for each creator</h3>
      <p className="muted">Search a creator and type the rate OnO really pays for one reel or video. The site then shows that rate. Creators without a rate keep the estimate: typical views × the category's rupees a view (set in Category rates).</p>
      <div className="ot-bar"><input type="search" value={q} onChange={(e) => { setPage(0); setQ(e.target.value); }} placeholder="Search by name or @username" aria-label="Search creators" autoFocus />
        <select value={f.category} onChange={set('category')} aria-label="Category"><option value="">All categories</option>{d?.categories.map((k) => <option key={k}>{k}</option>)}</select>
        <select value={f.platform} onChange={set('platform')} aria-label="Platform"><option value="">Instagram and YouTube</option><option value="ig">Instagram</option><option value="yt">YouTube</option></select>
        <select value={f.only} onChange={set('only')} aria-label="Show"><option value="">All creators</option><option value="own">With actual rate</option><option value="estimate">Only estimate</option></select>
        <select value={f.read} onChange={set('read')} aria-label="Read or not"><option value="">Read and not read</option><option value="yes">Read{d ? ` (${d.read.toLocaleString('en-IN')})` : ''}</option><option value="no">Not read yet{d ? ` (${d.waiting.toLocaleString('en-IN')})` : ''}</option></select></div>
      {d && <p className="small muted">{d.total.toLocaleString('en-IN')} creators found. {d.own} {d.own === 1 ? 'has' : 'have'} an actual rate.</p>}
      {d && <div className="ot-readbar" aria-label="How many are read"><div><b>{d.read.toLocaleString('en-IN')}</b> read<span className="small muted"> (views and photo in)</span></div><div><b>{d.waiting.toLocaleString('en-IN')}</b> not read yet<span className="small muted"> (being read in the background)</span></div>
        <span className="ot-readline"><i style={{ width: `${d.read + d.waiting ? Math.round((d.read / (d.read + d.waiting)) * 100) : 0}%` }} /></span><span className="small muted">{d.read + d.waiting ? Math.round((d.read / (d.read + d.waiting)) * 100) : 0}% read</span></div>}</section>
    {err && <div className="alert error">{err}</div>}
    {!d ? !err && <div className="spinner" /> : !d.creators.length ? <section className="card"><p>No creator matches. Try fewer letters or another category.</p></section> : <section className="card ot-table">
      <table className="table"><thead><tr><th>Creator</th><th>Category</th><th className="n">Followers</th><th className="n">Typical views</th><th className="n">Estimate</th><th>Actual rate a post</th></tr></thead>
        <tbody>{d.creators.map((c) => <RateRow key={`${c.id}-${c.rateOwn}`} c={c} adm={adm} canEdit={canEdit} done={load} />)}</tbody></table>
      <div className="ot-pages"><button className="btn btn-sm" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button><span className="small muted">Page {page + 1} of {Math.max(1, Math.ceil(d.total / 50))}</span><button className="btn btn-sm" disabled={(page + 1) * 50 >= d.total} onClick={() => setPage(page + 1)}>Next</button></div></section>}
  </>;
}

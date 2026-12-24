// Influencers.club in OnO "Creators and data": credits left, find India creators, read one creator's audience.
// Every action spends their credits, so each button says what it costs before it is pressed.
import { useEffect, useState } from 'react';
import { api } from '../api.js';

const CATS = ['', 'Finance', 'Trading', 'Education', 'Real estate', 'Business', 'FMCG', 'Beauty', 'Fashion', 'Food', 'Fitness', 'Health', 'Tech', 'Travel', 'Parenting', 'Automobile', 'Comedy', 'Entertainment', 'Sports', 'Gaming', 'Lifestyle'];
const n0 = (v) => (v == null ? '-' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
const nameOf = (x) => (typeof x === 'string' ? x : x?.name || x?.value || x?.label || x?.niche || x?.code || JSON.stringify(x));

export default function Iclub({ adm }) {
  const [d, setD] = useState(null), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [niches, setNiches] = useState([]);
  const [f, setF] = useState({ niche: '', category: '', min: 10000, max: '', pages: 1 }), [h, setH] = useState({ handle: '', mode: 'analytics' }), [read, setRead] = useState(null);
  const load = () => api(`${adm}/iclub`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (d?.ready && !niches.length) api(`${adm}/iclub/dict/niches`).then((x) => setNiches(x.items.map(nameOf))).catch(() => {}); }, [d?.ready]);
  if (!d) return err ? <section className="card"><h3>Influencers.club</h3><div className="alert error">{err}</div></section> : null;
  if (!d.ready) return <section className="card"><h3>Influencers.club</h3><p className="muted">Not connected. Add OnO's key in System Connections → Creator site (dashboard.influencers.club &gt; API &gt; Your API key). The key stays on the server.</p></section>;
  const find = async (e) => {
    e.preventDefault(); setBusy('find'); setMsg(''); setErr('');
    try { const r = await api(`${adm}/iclub/discover`, { method: 'POST', body: { ...f, min: Number(f.min) || 10000, max: Number(f.max) || null, pages: Number(f.pages) || 1 } });
      setMsg(`Found ${n0(r.found)} creators${r.total ? ` of ${n0(r.total)} that match` : ''}: ${r.added} new added, ${r.known} already here. About ${r.credits} credits used.${r.nextPage != null ? ' Press again for the next page.' : ''} New ones show on the site after their Instagram numbers are read.`);
      if (r.nextPage != null) setF({ ...f, page: r.nextPage }); load();
    } catch (e2) { setErr(e2.message); } setBusy('');
  };
  const enrich = async (e) => {
    e.preventDefault(); setBusy('read'); setRead(null); setErr('');
    try { setRead(await api(`${adm}/iclub/enrich`, { method: 'POST', body: h })); load(); } catch (e2) { setErr(e2.message); } setBusy('');
  };
  const cost = Math.round((Number(f.pages) || 1) * 200 * 0.01 * 100) / 100;
  return <section className="card">
    <div className="page-head"><div><h3>Influencers.club</h3><p className="muted">A paid creator database. Each action below spends their credits.</p></div>
      <div className="stat-label" style={{ textAlign: 'right' }}>{d.credits ? <>Credits left <b style={{ fontSize: 22, display: 'block' }}>{n0(d.credits.available)}</b><span className="small muted">{n0(d.credits.used)} used</span></> : <span className="small">{d.error}</span>}</div></div>
    {err && <div className="alert error">{err}</div>}{msg && <div className="alert info" role="status">{msg}</div>}

    <h4>Find India creators</h4>
    <form className="form grid-2" onSubmit={find}>
      <label>Niche (their list)<select value={f.niche} onChange={(e) => setF({ ...f, niche: e.target.value, page: 0 })}><option value="">Any niche</option>{niches.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
      <label>Our category for them<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((x) => <option key={x} value={x}>{x || 'Let our AI decide'}</option>)}</select></label>
      <label>Followers from<input type="number" min="1000" step="1000" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value, page: 0 })} /></label>
      <label>Followers up to (optional)<input type="number" min="0" step="1000" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value, page: 0 })} /></label>
      <label>Pages of 200<input type="number" min="1" max="10" value={f.pages} onChange={(e) => setF({ ...f, pages: e.target.value })} /></label>
      <div style={{ alignSelf: 'end' }}><button className="btn btn-primary" disabled={!!busy}>{busy === 'find' ? 'Finding' : `Find and add (up to ${n0(cost)} credits)`}</button></div>
    </form>
    <p className="small muted">0.01 credit for each creator returned. Only Instagram creators in India. They are added like a list: our steps then read their reels from Instagram.</p>

    <h4>Read one creator in depth</h4>
    <form className="form grid-2" onSubmit={enrich}>
      <label>Instagram username<input value={h.handle} onChange={(e) => setH({ ...h, handle: e.target.value })} placeholder="ankurwarikoo" /></label>
      <label>What to read<select value={h.mode} onChange={(e) => setH({ ...h, mode: e.target.value })}><option value="analytics">Audience and engagement (0.8 credit)</option><option value="profile">Contact and links (0.2 credit)</option><option value="full">Everything (1 credit)</option></select></label>
      <div><button className="btn btn-primary" disabled={!!busy || !h.handle.trim()}>{busy === 'read' ? 'Reading' : 'Read'}</button></div>
    </form>
    {read && <div className="alert info">
      <b>@{read.handle}</b> ({read.mode}){read.credits != null ? `, ${read.credits} credits` : ''}. {read.summary.followers ? `${n0(read.summary.followers)} followers. ` : ''}{read.summary.engagement ? `Engagement ${read.summary.engagement}%. ` : ''}{read.summary.location ? `Location: ${read.summary.location}. ` : ''}Email: {read.summary.email}.
      {read.audience ? <> Audience: {read.audience.women != null ? `${read.audience.women}% women` : ''}{read.audience.cities ? `, top cities ${read.audience.cities.map((c) => `${c[0]} ${c[1]}%`).join(', ')}` : ''}. {read.onCard ? 'Saved on their card on the site.' : read.inList ? '' : 'Not in our list yet: add them first to show it on the site.'}</> : ' No audience in this reply.'}
    </div>}
    <p className="small muted">{d.enriched} creators read in depth so far; {n0(d.added)} creators added from Influencers.club. Contact emails stay in the admin data and are never shown on the public site.</p>
    {d.last && <details><summary className="small">Last reply from Influencers.club ({d.last.what})</summary><pre className="small" style={{ whiteSpace: 'pre-wrap', maxHeight: 240, overflow: 'auto' }}>{d.last.reply}</pre></details>}
  </section>;
}

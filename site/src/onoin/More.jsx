// OnO Intelligence: Brand research (/ono-in/brands) and the creators' own page (/ono-in/creators).
// Both looks use these pages. Brand numbers come only from posts that are marked as paid.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { call, date, fmt, inr, useLoad, OI } from './data.js';
import { Icon, SaveText, ScoreRing, Trouble, Who, useOi } from './ui.jsx';

const plural = (n, w) => `${n.toLocaleString('en-IN')} ${w}${n === 1 ? '' : 's'}`;
const month = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

/* ---------- brand research ---------- */
const kind = (u) => (/youtube\.com\/shorts/.test(u) ? 'Short' : /youtu/.test(u) ? 'Video' : /\/reel/.test(u) ? 'Reel' : 'Post');
// the reels one creator made for the brand, each opens on Instagram or YouTube
function Reels({ c }) {
  const [all, setAll] = useState(false), rows = c.reels || c.posts;
  if (!rows.length) return <span className="oi-reel-no">Not known yet</span>;
  return <ul className="oi-reels">{(all ? rows : rows.slice(0, 3)).map((p) => <li key={p.u}><a className="oi-link" href={p.u} target="_blank" rel="noreferrer">{kind(p.u)}, {date(p.t * 1000)}</a><span>{fmt(p.v)} views{p.paid === false ? ', not marked as paid' : ''}</span></li>)}
    {rows.length > 3 && <li><button type="button" className="oi-text" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show ${rows.length - 3} more`}</button></li>}</ul>;
}
function Brand({ name, back }) {
  const { data: b, error, retry } = useLoad(`/brand?name=${encodeURIComponent(name)}`);
  if (error) return error.status === 404 ? <div className="oi-loose"><p>{error.message}</p><button type="button" onClick={back}>See all brands</button></div> : <Trouble error={error} retry={retry} />;
  if (!b) return <p>Opening the brand</p>;
  const top = Math.max(1, ...b.months.map((m) => m[1]));
  return <>
    <button type="button" className="oi-text oi-back" onClick={back}><Icon name="back" size={16} />All brands</button>
    <h2 className="oi-brand-name">{b.name}</h2>
    <dl className="oi-totals"><div><dt>Creators we have seen</dt><dd>{b.creators}</dd></div><div><dt>Paid posts found</dt><dd>{b.posts || 'None in recent posts'}</dd></div><div><dt>Views on those posts</dt><dd>{b.posts ? fmt(b.views) : 'Not available'}</dd></div><div><dt>Estimated spend on them</dt><dd>{b.spend ? `${inr(b.spend[0])} to ${inr(b.spend[1])}` : 'Not available'}</dd></div></dl>
    <p className="oi-note">Only posts marked as paid, from the recent posts of creators listed here. The real number of campaigns can be higher. Spend is views multiplied by OnO's rate for one view, it is not a figure from the brand. "Past partner, from Instagram" means Instagram's own list names this brand but does not say which reel; the reel shows here once we find a post of the creator that tags or names the brand.</p>
    {(b.months.length > 1 || b.byCategory.length > 1) && <div className="oi-brand-two">
      {b.months.length > 1 && <section><h3>Paid posts by month</h3><ul className="oi-meter">{b.months.map(([m, n]) => <li key={m}><span>{month(m)}</span><i><em style={{ width: `${(n / top) * 100}%` }} /></i><b>{n}</b></li>)}</ul></section>}
      {b.byCategory.length > 1 && <section><h3>Kinds of creators they pick</h3><ul className="oi-meter">{b.byCategory.map(([m, n]) => <li key={m}><span>{m}</span><i><em style={{ width: `${(n / b.byCategory[0][1]) * 100}%` }} /></i><b>{n}</b></li>)}</ul></section>}
    </div>}
    <h3 className="oi-brand-h">Creators who worked with {b.name}</h3>
    <div className="oi-scroll"><table className="oi-table"><thead><tr><th>Creator</th><th className="n">Followers</th><th className="n">Paid posts</th><th className="n">Views on them</th><th className="n">Usual views</th><th>Reels for this brand</th><th><span className="oi-sr">Actions</span></th></tr></thead>
      <tbody>{b.list.map((c) => { const v = c.posts.reduce((n, p) => n + p.v, 0); return <tr key={c.id}><td><Who c={c} /></td><td className="n">{fmt(c.followers)}</td><td className="n">{c.posts.length || c.seen}</td><td className="n">{c.posts.length ? fmt(Math.round(v / c.posts.length)) : '-'}</td><td className="n">{fmt(c.medianViews)}</td><td><Reels c={c} /></td><td className="act"><SaveText c={c} /></td></tr>; })}</tbody></table></div>
    {b.creators > b.list.length && <p className="oi-note">Showing {b.list.length} of {b.creators}.</p>}
  </>;
}
export function Brands() {
  const [sp, setSp] = useSearchParams(), name = sp.get('brand') || '', q = sp.get('q') || '', [v, setV] = useState(q);
  const { data, error, loading, retry } = useLoad(name ? null : `/brands?q=${encodeURIComponent(q)}`, true);
  return (
    <main className="oi-wrap oi-page">
      <div className="oi-head"><div><h1>Brand research</h1><p>See which creators a brand has paid, how those posts did and what they may have cost.</p></div>
        <form className="oi-name" role="search" onSubmit={(e) => { e.preventDefault(); setSp(v.trim() ? { q: v.trim() } : {}); }}><input type="search" value={v} onChange={(e) => { setV(e.target.value); if (!e.target.value) setSp({}); }} placeholder="Brand name, for example Groww" aria-label="Search a brand" /><button className="oi-btn small"><Icon name="search" size={17} />Search</button></form></div>
      {name ? <Brand key={name} name={name} back={() => setSp(q ? { q } : {})} /> : error ? <Trouble error={error} retry={retry} /> : !data ? <p>Opening brands</p> : !data.total ? <div className="oi-loose"><p>{q ? `No paid post for "${q}" in the creators listed here yet.` : 'Brands appear here as soon as paid posts are found.'}</p>{q && <button type="button" onClick={() => { setV(''); setSp({}); }}>See all brands</button>}</div> : <div className={loading ? 'oi-wait' : ''}>
        <h2>{plural(data.total, 'brand')} found in paid posts</h2>
        <div className="oi-scroll"><table className="oi-table"><thead><tr><th>Brand</th><th>Kinds of creators</th><th className="n">Creators</th><th className="n">Paid posts</th><th className="n">Views</th><th className="n">Est. spend</th></tr></thead>
          <tbody>{data.brands.map((b) => <tr key={b.name}><td><Link className="oi-link" to={`${OI}/brands?${new URLSearchParams({ ...(q ? { q } : {}), brand: b.name })}`}><b>{b.name}</b></Link></td><td>{b.categories.join(', ')}</td><td className="n">{b.creators}</td><td className="n">{b.posts || '-'}</td><td className="n">{b.posts ? fmt(b.views) : '-'}</td><td className="n">{b.spend ? `${inr(b.spend[0])} to ${inr(b.spend[1])}` : '-'}</td></tr>)}</tbody></table></div>
        {data.total > data.brands.length && <p className="oi-note">Showing the first {data.brands.length}. Search to find another brand.</p>}</div>}
    </main>
  );
}

/* ---------- the creator's own page ---------- */
const KEY = 'onoin_claim';
const kept = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
export function ForCreators() {
  const [sp, setSp] = useSearchParams(), [token, setToken] = useState(() => sp.get('t') || kept()), [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [sent, setSent] = useState(false);
  const keep = (t) => { setToken(t); try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch {} };
  const load = (t = token) => call(`/claim/${t}`).then(setD).catch((e) => { if (e.status === 404) keep(''); setErr(e.message); });
  useEffect(() => { if (sp.get('t')) { keep(sp.get('t')); setSp({}, { replace: true }); } if (token) load(); }, []);
  const act = async (fn) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };
  const start = (e) => { e.preventDefault(); const handle = new FormData(e.currentTarget).get('handle'); act(async () => { const x = await call('/claim', { body: { handle } }); keep(x.token); setD({ ...x, verified: false }); }); };
  const check = () => act(async () => { await call(`/claim/${token}/check`, { body: {} }); await load(); });
  const send = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget)), rates = Object.fromEntries(d.formats.map((f) => [f, v[`r_${f}`]])); act(async () => { await call(`/claim/${token}`, { method: 'PUT', body: { ...v, rates, consent: v.consent === 'on' } }); setSent(true); window.scrollTo(0, 0); }); };
  const r = d?.report, s = d?.sent || {};
  return (
    <main className="oi-wrap oi-page oi-mine">
      <div className="oi-head"><div><h1>For creators</h1><p>Get a free growth report for your Instagram, and tell OnO your rates and contact so brand work can reach you. Your phone and rates are never shown on this site.</p></div></div>
      {err && <p className="oi-err" role="alert">{err}</p>}
      {!token || !d ? token && !err ? <p>Opening your page</p> : <form className="oi-mine-start" onSubmit={start}><label className="oi-field"><span>Your Instagram @handle</span><input name="handle" required maxLength="80" placeholder="@yourname" autoCapitalize="none" /></label><button className="oi-btn" disabled={busy}>{busy ? 'Starting' : 'Continue'}</button></form>
        : !d.verified ? <section className="oi-mine-code"><h2>Show that @{d.handle} is yours</h2><ol><li>Copy this code and add it to your Instagram bio.<b className="oi-code">{d.code}</b></li><li>Save the bio and wait one minute.</li><li>Press the button. You can remove the code after that.</li></ol><button type="button" className="oi-btn" onClick={check} disabled={busy}>{busy ? 'Checking your bio' : 'Check my bio'}</button> <button type="button" className="oi-text" onClick={() => { keep(''); setD(null); }}>Use another account</button><p className="oi-note">The account must be a Creator or Business account.</p></section>
          : <>
            {sent && <div className="oi-loose" role="status"><p>Your details are with the OnO team. They check them before saving.</p></div>}
            {r ? <section className="oi-report"><header><ScoreRing c={r} size={120} light /><div><h2>Growth report for @{d.handle}</h2><p>{fmt(r.followers)} followers, {fmt(r.medianViews)} typical views{r.perWeek != null && `, about ${r.perWeek} reels a week`}.</p>{r.peers ? <p>{r.peers.n} similar {r.category} creators usually get {fmt(r.peers.views)} views{r.peers.er != null && ` and ${r.peers.er}% engagement. You have ${r.engagement == null ? 'hidden likes' : `${r.engagement}%`}`}.</p> : <p>There are not enough similar creators yet to compare you fairly.</p>}</div></header>
              <h3>What to do next</h3><ul className="oi-checks">{r.tips.map((t) => <li key={t}><Icon name="check" size={16} />{t}</li>)}</ul>
              {r.best.length > 0 && <><h3>Your best recent reels</h3><ul className="oi-best">{r.best.map((p) => <li key={p.u}><a className="oi-link" href={p.u} target="_blank" rel="noreferrer">{p.x || 'Open the reel'}</a><b>{fmt(p.v)} views</b></li>)}</ul></>}</section>
              : <div className="oi-loose"><p>Your account is confirmed. Your report appears here when OnO has read your last reels, usually within a day.</p><button type="button" onClick={() => load()}>Check again</button></div>}
            <form className="oi-mine-form" onSubmit={send}><h2>Contact and rates</h2><p className="oi-note">Only the OnO team sees this. All rates are in rupees, for one post.</p>
              <div className="oi-mine-grid"><label className="oi-field"><span>Phone or WhatsApp</span><input name="phone" type="tel" required defaultValue={s.phone} /></label><label className="oi-field"><span>Email</span><input name="email" type="email" defaultValue={s.email} /></label><label className="oi-field"><span>Manager, if you have one</span><input name="manager" maxLength="160" defaultValue={s.manager} placeholder="Name and phone" /></label>
                {d.formats.map((f) => <label key={f} className="oi-field"><span>{f}</span><input name={`r_${f}`} inputMode="numeric" defaultValue={s.rates?.[f]} placeholder="₹" /></label>)}<label className="oi-field"><span>Rates valid till</span><input name="valid_till" type="date" defaultValue={s.valid_till} /></label></div>
              <label className="oi-field"><span>Anything a brand should know</span><textarea name="terms" rows="3" maxLength="1000" defaultValue={s.terms} placeholder="Usage rights, products you do not promote, advance payment" /></label>
              <label className="oi-check"><input name="consent" type="checkbox" required />OnO may keep these details and contact me about brand work</label>
              <button className="oi-btn" disabled={busy}>{busy ? 'Sending' : 'Send to OnO'}</button></form>
          </>}
    </main>
  );
}

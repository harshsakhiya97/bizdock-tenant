// Operations > Public Brands: every brand shown on the public site's Brand research, with its creators and their reels.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Face, profileUrl, short, siteUrl } from './OnoRates.jsx';

const n0 = (v) => Number(v || 0).toLocaleString('en-IN');
const money = (s) => (s ? `₹${short(s[0])} to ₹${short(s[1])}` : '-');
const day = (t) => new Date(t * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const kind = (u) => (/youtube\.com\/shorts/.test(u) ? 'Short' : /youtu/.test(u) ? 'Video' : /\/reel/.test(u) ? 'Reel' : 'Post');

function Reels({ rows }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <span className="small muted">Not known yet</span>;
  return <ul className="ob-reels">{(all ? rows : rows.slice(0, 3)).map((p) => <li key={p.u}><a href={p.u} target="_blank" rel="noreferrer">{kind(p.u)}, {day(p.t)} ↗</a> <span className="small muted">{short(p.v)} views{p.paid ? '' : ', not marked as paid'}</span></li>)}
    {rows.length > 3 && <li><button type="button" className="btn btn-sm" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show ${rows.length - 3} more`}</button></li>}</ul>;
}

function One({ adm, name, back }) {
  const [b, setB] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api(`${adm}/brand?name=${encodeURIComponent(name)}`).then(setB).catch((e) => setErr(e.message)); }, [adm, name]);
  return <>
    <p><button type="button" className="btn btn-sm" onClick={back}>‹ All brands</button></p>
    {err && <div className="alert error">{err}</div>}
    {!b ? !err && <div className="spinner" /> : <>
      <section className="card"><div className="ob-head"><h3>{b.name}</h3><a className="btn btn-sm" href={`/ono-in/brands?brand=${encodeURIComponent(b.name)}`} target="_blank" rel="noreferrer">Open on the site ↗</a></div>
        <div className="ob-nums"><div><b>{n0(b.creators)}</b><span className="small muted">creators</span></div><div><b>{n0(b.reels)}</b><span className="small muted">reels found</span></div><div><b>{n0(b.posts)}</b><span className="small muted">marked as paid</span></div><div><b>{b.posts ? short(b.views) : '-'}</b><span className="small muted">views on paid posts</span></div><div><b>{money(b.spend)}</b><span className="small muted">estimated spend</span></div></div>
        <p className="small muted">"Instagram's partner list" means Instagram names this brand for the creator but does not say which reel. The reel shows once a post that tags or names the brand is found.</p></section>
      <section className="card ot-table"><table className="table"><thead><tr><th>Creator</th><th>Category</th><th className="n">Followers</th><th className="n">Typical views</th><th>Known from</th><th>Reels for this brand</th></tr></thead>
        <tbody>{b.list.map((c) => <tr key={c.id}>
          <td><div className="ot-who"><Face c={c} /><div className="ot-name"><a className="ot-title" href={siteUrl(c)} target="_blank" rel="noreferrer" title="Open on the site">{c.name}</a><div className="small muted">{profileUrl(c) ? <a href={profileUrl(c)} target="_blank" rel="noreferrer">@{c.username}</a> : `@${c.username}`}</div></div></div></td>
          <td>{c.category ? <span className="ot-cat">{c.category}</span> : '-'}</td><td className="n"><b>{short(c.followers)}</b></td><td className="n">{short(c.medianViews)}</td>
          <td>{c.seen === 'Paid post' ? 'Paid post' : "Instagram's partner list"}</td><td><Reels rows={c.reels} /></td></tr>)}</tbody></table></section></>}
  </>;
}

export function PublicBrands({ adm }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(0), [d, setD] = useState(null), [err, setErr] = useState(''), [open, setOpen] = useState('');
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => api(`${adm}/brands?${new URLSearchParams({ q, page })}`).then((x) => { if (on) { setD(x); setErr(''); } }).catch((e) => on && setErr(e.message)), q ? 350 : 0);
    return () => { on = false; clearTimeout(t); };
  }, [adm, q, page]);
  if (open) return <One adm={adm} name={open} back={() => setOpen('')} />;
  const pages = d ? Math.max(1, Math.ceil(d.total / 50)) : 1;
  return <>
    <section className="card"><h3>Brands on the public site</h3>
      <p className="muted">The same brands as Brand research on the site. Click a brand to see its creators and their reels.</p>
      <div className="ot-bar"><input type="search" value={q} onChange={(e) => { setPage(0); setQ(e.target.value); }} placeholder="Search a brand" aria-label="Search a brand" /></div>
      {d && <p className="small muted">{n0(d.total)} brand{d.total === 1 ? '' : 's'}, {n0(d.reels)} reel{d.reels === 1 ? '' : 's'} found.</p>}</section>
    {err && <div className="alert error">{err}</div>}
    {!d ? !err && <div className="spinner" /> : !d.brands.length ? <section className="card"><p>No brand matches. Try fewer letters.</p></section> : <section className="card ot-table">
      <table className="table"><thead><tr><th>Brand</th><th>Kinds of creators</th><th className="n">Creators</th><th className="n">Reels found</th><th className="n">Paid posts</th><th className="n">Views</th><th className="n">Est. spend</th></tr></thead>
        <tbody>{d.brands.map((b) => <tr key={b.name}><td><button type="button" className="ob-link" onClick={() => setOpen(b.name)}>{b.name}</button></td><td>{b.categories.filter(Boolean).join(', ')}</td><td className="n"><b>{n0(b.creators)}</b></td><td className="n">{b.reels || '-'}</td><td className="n">{b.posts || '-'}</td><td className="n">{b.posts ? short(b.views) : '-'}</td><td className="n">{money(b.spend)}</td></tr>)}</tbody></table>
      <div className="ot-pages"><button type="button" className="btn btn-sm" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button><span className="small muted">Page {page + 1} of {pages}</span><button type="button" className="btn btn-sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button></div></section>}
  </>;
}

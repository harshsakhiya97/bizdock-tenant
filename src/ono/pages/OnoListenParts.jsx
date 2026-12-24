// Listening: one post as a card, the list of posts behind a number (opens in a pop-up), and the Stories and topics page.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { portalRoot } from '../portal.js';
import { api, mode } from '../api.js';
import { n0, short, day, share, Feel, From, OpenAt, useData, Wait, PLAT, linkOf } from './OnoListen.jsx';
import { StoryMap } from './OnoListenViz.jsx';

// the same rule as the server's big voice: news, or an account or post that many people see
export const isBig = (p) => p.source === 'news' || Number(p.followers) >= 10000 || Number(p.reach) >= 5000 || Number(p.likes) >= 100 || Number(p.comments) >= 20;
const stats = (p) => [p.followers != null && `${short(Number(p.followers))} followers`, p.reach != null && `${short(Number(p.reach))} views`, p.likes != null && `${short(Number(p.likes))} likes`, p.comments != null && `${short(Number(p.comments))} comments`].filter(Boolean);

export function PostCard({ p, base, reload, compact }) {
  const [open, setOpen] = useState(false), [note, setNote] = useState(p.review_note || ''), [err, setErr] = useState('');
  const put = async (body) => { setErr(''); try { await api(`${base}/listen/posts/${p.id}`, { method: 'PUT', body: { ...body, note } }); setOpen(false); reload?.(); } catch (e) { setErr(e.message); } };
  const text = [p.title, p.body].filter(Boolean).join(' '), big = isBig(p);
  return <article className={`pc${big ? ' big' : ''}`}>
    <header className="pc-top"><From p={p} /><span className={`pc-size ${big ? 'big' : ''}`}>{big ? 'Big voice' : 'Small account'}</span><span className="small muted">{day(Number(p.at))}</span></header>
    <p className="pc-text">{p.english || (compact && text.length > 260 ? `${text.slice(0, 260)}…` : text)}</p>
    {p.english && <p className="pc-orig small muted">Original: {compact && text.length > 160 ? `${text.slice(0, 160)}…` : text}</p>}
    {p.parent && <p className="small muted">Comment on: {p.parent}</p>}
    {p.risk && <p className="ol-risk"><b>Possible {p.risk}</b>{p.risk_note && `: ${p.risk_note}`}</p>}
    <div className="pc-tags">{p.level === 1 ? <><Feel p={p} />{p.stance !== 'neutral' && p.stance && <span className="badge">{p.stance}s</span>}{[p.topic, p.state, p.lang].filter(Boolean).map((x) => <span key={x} className="badge">{x}</span>)}</> : <span className="badge">{p.level === 0 ? 'Waiting to be read by AI' : 'Could not be read'}</span>}{p.review && <span className="badge blue">{p.review}, {p.review_by}</span>}</div>
    <footer className="pc-foot"><span className="small muted">{stats(p).join(', ') || 'No numbers shared'}</span><span className="pc-acts"><OpenAt p={p} />{base && !mode.readOnly && <button type="button" className="btn btn-sm" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Check or correct'}</button>}</span></footer>
    {open && <div className="ol-check"><label>Feeling <select defaultValue={p.sentiment || 'neutral'} onChange={(e) => put({ sentiment: e.target.value })}>{['positive', 'neutral', 'negative'].map((x) => <option key={x}>{x}</option>)}</select></label><label>Side <select defaultValue={p.stance || 'neutral'} onChange={(e) => put({ stance: e.target.value })}>{['support', 'oppose', 'neutral'].map((x) => <option key={x}>{x}</option>)}</select></label><label>Note <input value={note} onChange={(e) => setNote(e.target.value)} /></label><div>{['Real risk', 'Not a risk', 'Answered'].map((x) => <button type="button" key={x} className="btn btn-sm" onClick={() => put({ review: x })}>{x}</button>)}</div>{err && <p className="alert error">{err}</p>}</div>}
  </article>;
}

/* ---------- Download the posts behind a number (Excel CSV or PDF) ---------- */
const COLS = ['Date', 'Platform', 'Account', 'Big voice', 'Followers', 'Views', 'Likes', 'Comments', 'Feeling', 'Side', 'Topic', 'Story', 'State', 'Language', 'Positive for', 'Negative for', 'Neutral for', 'Risk', 'Risk note', 'Text (English)', 'Original text', 'Link', 'Checked by a person'];
const platName = (p) => (p.source === 'comment' ? 'YouTube comment' : p.source === 'news' ? 'News' : p.source === 'pasted' ? 'Added by hand' : PLAT[p.source] || p.source);
const ppl = (p, f) => { try { return Object.entries(JSON.parse(p.people || '{}')).filter(([, v]) => v === f).map(([k]) => k).join(', '); } catch { return ''; } };
const rowOf = (p) => {
  const text = [p.title, p.body].filter(Boolean).join(' ');
  return [day(Number(p.at)), platName(p), p.hidden ? 'name hidden (small account)' : p.author || '', isBig(p) ? 'Yes' : 'No', p.followers ?? '', p.reach ?? '', p.likes ?? '', p.comments ?? '',
    p.level === 1 ? p.sentiment || '' : p.level === 0 ? 'not read by AI yet' : 'could not be read', p.level === 1 ? p.stance || '' : '', p.topic || '', p.story || '', p.state || '', p.lang || '',
    ppl(p, 'positive'), ppl(p, 'negative'), ppl(p, 'neutral'), p.risk || '', p.risk_note || '', p.english || '', text, p.url ? linkOf(p.url, p) : '', p.review ? `${p.review}${p.review_by ? `, ${p.review_by}` : ''}${p.review_note ? `: ${p.review_note}` : ''}` : ''];
};
const fileName = (t) => `${String(t || 'posts').replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'posts'} ${new Date().toISOString().slice(0, 10)}`;
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
async function allPosts(url, total) {
  const out = [];
  for (let off = 0; off < Math.min(total, 5040); off += 40) out.push(...(await api(`${url}&offset=${off}`)).posts);
  return out;
}
function saveCsv(posts, title) {
  const cell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '\ufeff' + [COLS, ...posts.map(rowOf)].map((r) => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `${fileName(title)}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function writePdf(w, posts, title, about) {
  const pos = posts.filter((p) => p.sentiment === 'positive' && p.level === 1).length, neg = posts.filter((p) => p.sentiment === 'negative' && p.level === 1).length;
  const rows = posts.map((p) => { const r = rowOf(p); return `<tr><td>${esc(r[0])}<br><b>${esc(r[1])}</b><br>${esc(r[2])}${r[3] === 'Yes' ? '<br><i>Big voice</i>' : ''}</td><td>${esc(r[19] || r[20])}${r[19] && r[20] ? `<div class="o">${esc(r[20])}</div>` : ''}${r[17] ? `<div class="k">Possible ${esc(r[17])}${r[18] ? `: ${esc(r[18])}` : ''}</div>` : ''}</td><td class="${esc(p.sentiment)}">${esc(r[8])}${r[9] && r[9] !== 'neutral' ? `<br>${esc(r[9])}s` : ''}</td><td>${r[14] ? `<b>Good for:</b> ${esc(r[14])}<br>` : ''}${r[15] ? `<b>Bad for:</b> ${esc(r[15])}<br>` : ''}${esc([r[10], r[11], r[12], r[13]].filter(Boolean).join(', '))}</td><td>${esc([r[4] !== '' && `${short(Number(r[4]))} followers`, r[5] !== '' && `${short(Number(r[5]))} views`, r[6] !== '' && `${short(Number(r[6]))} likes`, r[7] !== '' && `${short(Number(r[7]))} comments`].filter(Boolean).join(', '))}${r[21] ? `<br><a href="${esc(r[21])}">Open</a>` : ''}</td></tr>`; }).join('');
  w.document.open();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(fileName(title))}</title><style>
  body{font:12px/1.45 system-ui,-apple-system,"Segoe UI","Noto Sans","Noto Sans Gurmukhi","Noto Sans Devanagari",sans-serif;color:#1d2a24;margin:24px}
  h1{font-size:20px;margin:0 0 4px} p.m{color:#5c6b63;margin:0 0 14px} table{width:100%;border-collapse:collapse} th,td{border-bottom:1px solid #dfe5e1;padding:7px 6px;vertical-align:top;text-align:left}
  th{background:#eef3f0;font-size:11px} td:nth-child(2){width:44%} .o{color:#6b7a72;font-size:11px;margin-top:4px} .k{color:#a33a20;margin-top:4px} .positive{color:#1f7a4d} .negative{color:#b03a22} a{color:#04503c}
  @page{size:A4 landscape;margin:12mm} @media print{.np{display:none} tr{break-inside:avoid}}
  </style></head><body><p class="np"><button onclick="print()">Save as PDF</button></p><h1>${esc(title)}</h1><p class="m">${esc(about || '')} ${posts.length} posts, ${pos} positive, ${neg} negative. Made ${esc(new Date().toLocaleString('en-IN'))}. Small accounts are not named (privacy).</p>
  <table><thead><tr><th>When, where, who</th><th>What it says</th><th>Feeling</th><th>About</th><th>Numbers, link</th></tr></thead><tbody>${rows}</tbody></table>
  <script>setTimeout(function(){print()},400)<\/script></body></html>`);
  w.document.close();
}
function Download({ url, total, title, about }) {
  const [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const go = async (kind) => {
    setErr(''); setBusy(kind);
    const w = kind === 'pdf' ? window.open('', '_blank') : null; // open now, or the browser blocks it
    if (w) w.document.write('<p style="font:14px system-ui;margin:24px">Getting the posts…</p>');
    try { const posts = await allPosts(url, total); if (kind === 'csv') saveCsv(posts, title); else writePdf(w, posts, title, about); }
    catch (e) { setErr(e.message); w?.close(); }
    setBusy('');
  };
  return <span className="pm-dl"><button type="button" className="btn btn-sm" disabled={!!busy || !total} onClick={() => go('csv')}>{busy === 'csv' ? 'Getting…' : 'Excel (CSV)'}</button><button type="button" className="btn btn-sm" disabled={!!busy || !total} onClick={() => go('pdf')}>{busy === 'pdf' ? 'Getting…' : 'PDF'}</button>{err && <span className="small" style={{ color: 'var(--red, #b03a22)' }}>{err}</span>}</span>;
}

// The posts behind a number, in a pop-up: what the number means, then the posts, big voices first
export function PostsModal({ base, wid, period, list, close }) {
  const [off, setOff] = useState(0);
  const q = new URLSearchParams(Object.entries({ ...list.filter, offset: off || '' }).filter(([, v]) => v));
  const q0 = new URLSearchParams(Object.entries(list.filter).filter(([, v]) => v));
  const { d, err, load } = useData(`${base}/listen/watch/${wid}/posts?${list.period || period}&${q}`);
  useEffect(() => { const k = (e) => e.key === 'Escape' && close(); window.addEventListener('keydown', k); document.body.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; }; }, []);
  return createPortal(<div className="pm-over" onMouseDown={(e) => e.target === e.currentTarget && close()}>
    <div className="pm" role="dialog" aria-modal="true" aria-label={list.title}>
      <header className="pm-head"><div><h3>{list.title}</h3>{list.about && <p className="muted small">{list.about}</p>}</div><span className="pm-acts">{d?.total > 0 && <Download url={`${base}/listen/watch/${wid}/posts?${list.period || period}&${q0}`} total={d.total} title={list.title} about={list.about} />}<button type="button" className="btn btn-sm" onClick={close}>Close</button></span></header>
      <div className="pm-body">{!d ? <Wait err={err} /> : !d.total ? <p className="muted">No posts.</p> : <>
        <p className="small muted">{n0(d.total)} post{d.total === 1 ? '' : 's'}{list.filter.sort === 'reach' ? ', most seen first' : ', big voices first'}</p>
        {d.posts.map((p) => <PostCard key={p.id} p={p} base={base} reload={load} compact />)}
        {d.total > 40 && <p className="pm-pages"><button type="button" className="btn btn-sm" disabled={!off} onClick={() => setOff(off - 40)}>Previous</button><span className="small muted">{off + 1} to {Math.min(off + 40, d.total)} of {n0(d.total)}</span><button type="button" className="btn btn-sm" disabled={off + 40 >= d.total} onClick={() => setOff(off + 40)}>Next</button></p>}</>}</div>
    </div></div>, portalRoot());
}

/* ---------- Stories and topics ---------- */
const change = (x) => (x.was ? Math.round((x.n / x.was - 1) * 100) : null);
function Chg({ x }) { const c = change(x); return c == null ? <span className="st-new">New</span> : <span className={c >= 0 ? 'ld-up' : 'ld-down'}>{c >= 0 ? '▲' : '▼'} {Math.abs(c)}%</span>; }
export function Stories({ d, open, spread }) {
  const top = Math.max(1, ...d.topics.map((t) => t.n));
  return <div className="ld-stack">
    <section className="ld-card ld-pad"><div className="ld-row"><b>Story map</b><span className="muted small">Each bubble is a story. Click one to see how it spread.</span></div><StoryMap stories={d.stories} pick={(b) => spread(b.k)} /></section>
    <section className="ld-card ld-pad"><div className="ld-row"><b>Stories people tell</b><span className="muted small">Posts grouped by the wider story they belong to. Click a story to see how it spread and read its posts.</span></div>
      {!d.stories.length ? <p className="muted">No stories yet: the AI groups posts after it reads them.</p> : <div className="st-grid">{d.stories.slice(0, 12).map((s, i) => <button key={s.k} type="button" className="st-card" onClick={() => spread(s.k)}>
        <span className="st-rank">#{i + 1}</span><b className="st-title">{s.k}</b>
        <span className="st-nums"><span><b>{s.n}</b> posts</span><Chg x={s} /></span>
        <span className="ld-mood"><i className="pos" style={{ flexGrow: Number(s.pos) }} /><i className="neu" style={{ flexGrow: Math.max(0, s.n - s.pos - s.neg) }} /><i className="neg" style={{ flexGrow: Number(s.neg) }} /></span>
        <span className="small"><span className="ld-up">{share(s.pos, s.n)}% positive</span>, <span className="ld-down">{share(s.neg, s.n)}% negative</span></span>
        {s.start && <span className="small muted st-start">Started with {s.start.author || 'a post'} on {day(Number(s.start.at))}</span>}
      </button>)}</div>}
      <p className="small muted">"Started with" is the earliest post we found, not always the real origin.</p></section>
    <section className="ld-card ld-pad"><div className="ld-row"><b>Topics</b><span className="muted small">What posts talk about. Size shows how many; the change is against the period before.</span></div>
      <div className="tp-grid">{d.topics.map((t) => <button key={t.k} type="button" className="tp" style={{ '--w': `${Math.max(8, (t.n / top) * 100)}%` }} onClick={() => open({ filter: { topic: t.k }, title: `Topic: ${t.k}`, about: 'Posts the AI put under this topic.' })}><span className="tp-bar" /><b>{t.k}</b><span className="small">{t.n} posts</span><Chg x={t} /></button>)}</div></section>
    <div className="ld-two">
      <section className="ld-card ld-pad"><b>Same words from many accounts</b><p className="muted small">3 or more accounts posted nearly the same text. A sign to look at, not proof of a planned campaign.</p>
        {d.copies.length ? d.copies.map((c) => <div key={c.sample} className="cp"><p>"{c.sample}"</p><span className="small muted">{c.accounts} accounts, {c.n} posts within {c.hours} hours{c.who ? `: ${c.who}` : ''}{c.small ? `${c.who ? ', and' : ':'} ${c.small} small account${c.small === 1 ? '' : 's'} (names hidden)` : ''}</span></div>) : <p className="muted small">None found in this period.</p>}</section>
      <section className="ld-card ld-pad"><b>Accounts that post together</b><p className="muted small">Pairs that posted the same text at least twice within a day. A sign, not a proof. Only big public accounts are named.</p>
        {d.links?.length ? <div className="ld-table"><table className="table"><thead><tr><th>Account</th><th>Account</th><th className="n">Same texts</th></tr></thead><tbody>{d.links.map((l, i) => <tr key={i}><td>{l.one || <span className="muted">A small account</span>}</td><td>{l.two || <span className="muted">A small account</span>}</td><td className="n">{l.n}</td></tr>)}</tbody></table></div> : <p className="muted small">None found in this period.</p>}</section>
    </div>
  </div>;
}

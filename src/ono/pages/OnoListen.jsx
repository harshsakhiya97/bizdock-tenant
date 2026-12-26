// OnO Listening: what people say in public about a programme, brand or topic (server/onoin-listen.js).
// Opens as a tab in /admin/ono-in (admin) and /ono-leads (OnO team). Sentiment, stance and risk are AI readings: the page says so.
import CeoReport from './OnoListenCeo.jsx';
import { useEffect, useRef, useState } from 'react';
import Dash, { PersonPage, Present } from './OnoListenDash.jsx';
import { PostCard, PostsModal, Stories } from './OnoListenParts.jsx';
import { FaceOff, Spread, TvMode } from './OnoListenViz.jsx';
import { Checks, CheckTag, ReportCheck } from './OnoListenCheck.jsx';
import { api, mode } from '../api.js';

export const n0 = (v) => Number(v || 0).toLocaleString('en-IN');
export const short = (v) => (v == null ? '-' : v >= 1e7 ? `${+(v / 1e7).toFixed(1)} Cr` : v >= 1e5 ? `${+(v / 1e5).toFixed(1)} L` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : String(v));
export const day = (t) => new Date(typeof t === 'number' ? t * 1000 : `${String(t).replace(' ', 'T')}${String(t).length > 10 ? 'Z' : ''}`).toLocaleString('en-IN', { day: 'numeric', month: 'short', ...(String(t).length === 10 && typeof t === 'string' ? {} : { hour: 'numeric', minute: '2-digit' }) });
export const share = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const TONE = { positive: 'green', negative: 'hot', neutral: '' }, LEVEL = { high: 'hot', medium: 'amber' };
export const COLOR = { pos: '#0a7a4b', neu: '#b9c4bd', neg: '#c8452b' };

export function useData(path, every) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const load = () => (!path ? Promise.resolve() : api(path).then((x) => { setD(x); setErr(''); }).catch((e) => setErr(e.message)));
  useEffect(() => { setD(null); load(); if (!every) return; const t = setInterval(load, every); return () => clearInterval(t); }, [path]);
  return { d, err, load };
}
export const parse = (v) => { try { return v ? JSON.parse(v) : {}; } catch { return {}; } };
// Who the feeling is about: "negative for AAP". With no compared name in the post, it is the feeling towards the watchlist topic.
export function Feel({ p, topic }) {
  if (p.level !== 1) return null;
  const ppl = Object.entries(parse(p.people));
  if (ppl.length) return <>{ppl.map(([k, v]) => <span key={k} className={`badge ${TONE[v]}`}>{v} for {k}</span>)}</>;
  return <span className={`badge ${TONE[p.sentiment]}`} title="Feeling towards the watchlist topic">{p.sentiment}{topic ? ` about ${topic}` : ' about the topic'}</span>;
}
export const Wait = ({ err }) => (err ? <div className="alert error">{err}</div> : <div className="spinner" />);
export const Bars = ({ rows, pick, note }) => { const top = Math.max(1, ...rows.map((r) => r.n)); return rows.length ? <ul className="ol-bars">{rows.map((r) => <li key={r.k}><button type="button" onClick={() => pick?.(r.k)} disabled={!pick} title={pick ? 'See the posts' : undefined}>{r.k}</button><i><em style={{ width: `${(r.n / top) * 100}%` }} /></i><b>{r.n}</b>{note && <small>{note(r)}</small>}</li>)}</ul> : <p className="muted">Nothing yet.</p>; };
// posts for each day, split by feeling; hover or tap a day for its numbers
export function Days({ days }) {
  const [at, setAt] = useState(null), top = Math.max(1, ...days.map((d) => d.n)), d = days[at ?? days.length - 1];
  if (!d) return <p className="muted">No posts in this period.</p>;
  return <figure className="ol-days"><figcaption><b>{day(d.day)}</b>: {d.n} posts, {d.pos} positive, {d.neg} negative</figcaption>
    <div>{days.map((x, i) => <button type="button" key={x.day} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} aria-label={`${day(x.day)}: ${x.n} posts, ${x.pos} positive, ${x.neg} negative`}><i style={{ height: `${(x.n / top) * 100}%` }}><em style={{ flexGrow: x.pos, background: COLOR.pos }} /><em style={{ flexGrow: x.n - x.pos - x.neg, background: COLOR.neu }} /><em style={{ flexGrow: x.neg, background: COLOR.neg }} /></i></button>)}</div>
    <p className="small muted"><i style={{ background: COLOR.pos }} />Positive <i style={{ background: COLOR.neu }} />Neutral or not read <i style={{ background: COLOR.neg }} />Negative</p></figure>;
}
const Split = ({ rows }) => { const all = rows.reduce((s, r) => s + r[1], 0); return <div className="ol-split"><div>{rows.map(([k, v, c]) => v > 0 && <i key={k} style={{ flexGrow: v, background: c }} />)}</div><p>{rows.map(([k, v, c]) => <span key={k}><i style={{ background: c }} />{k} <b>{share(v, all)}%</b></span>)}</p></div>; };

/* ---------- one post ---------- */
const SRC_NAMES = [['news', 'News'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['x', 'X'], ['youtube', 'YouTube'], ['comment', 'YouTube comments'], ['telegram', 'Telegram'], ['pasted', 'Added by hand']];
function Posts({ id, base, period, first }) {
  const [f, setF] = useState({ q: '', sentiment: '', risk: '', sort: '', source: '', voice: '', ...first }), [text, setText] = useState(first.q || ''), [off, setOff] = useState(0);
  const q = new URLSearchParams(Object.entries({ ...f, offset: off || '' }).filter(([, v]) => v)), { d, err, load } = useData(`${base}/listen/watch/${id}/posts?${period}&${q}`);
  const set = (x) => { setOff(0); setF({ ...f, ...x }); };
  return <div className="ld-stack"><section className="ld-card ld-pad pf-bar">
    <form className="pf-search" onSubmit={(e) => { e.preventDefault(); set({ q: text.trim() }); }}><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search words, a name or an account" aria-label="Search posts" /><button className="btn btn-primary btn-sm">Search</button></form>
    <div className="pf-filters">
      <select value={f.source} onChange={(e) => set({ source: e.target.value })} aria-label="Platform"><option value="">Every platform</option>{SRC_NAMES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <select value={f.voice} onChange={(e) => set({ voice: e.target.value })} aria-label="Who"><option value="">Big voices first</option><option value="big">Only big voices</option><option value="small">Only small accounts</option></select>
      <select value={f.sentiment} onChange={(e) => set({ sentiment: e.target.value })} aria-label="Feeling"><option value="">Every feeling</option><option value="positive">Positive</option><option value="neutral">Neutral</option><option value="negative">Negative</option></select>
      <select value={f.sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Order"><option value="">Newest first</option><option value="reach">Most seen first</option></select>
      <label className="check"><input type="checkbox" checked={!!f.risk} onChange={(e) => set({ risk: e.target.checked ? '1' : '' })} />Only risks</label>
      {['person', 'topic', 'story', 'state', 'lang'].filter((k) => f[k]).map((k) => <button key={k} type="button" className="chip active" onClick={() => set({ [k]: '' })}>{f[k]} ×</button>)}</div></section>
    {!d ? <Wait err={err} /> : <section className="ld-card ld-pad"><div className="ld-row"><b>{n0(d.total)} post{d.total === 1 ? '' : 's'}</b>{!mode.readOnly && <span className="small muted">Click "Check or correct" if the AI read a post wrong</span>}</div>
      {d.posts.map((p) => <PostCard key={p.id} p={p} base={base} reload={load} />)}
      {d.total > 40 && <p className="pm-pages"><button className="btn btn-sm" disabled={!off} onClick={() => setOff(off - 40)}>Previous</button><span className="small muted">{off + 1} to {Math.min(off + 40, d.total)} of {n0(d.total)}</span><button className="btn btn-sm" disabled={off + 40 >= d.total} onClick={() => setOff(off + 40)}>Next</button></p>}</section>}
  </div>;
}

/* ---------- the short version: plain sentences from the counts, no AI ---------- */
export const PERIOD = { 1: 'the last 24 hours', 7: 'the last 7 days', 30: 'the last 30 days', 90: 'the last 90 days' };
export const moodOf = (pos, neg, read) => (read ? Math.round(((pos - neg) / read) * 100) : null);
export const moodWord = (m, neu, read) => (m == null ? 'Not read yet' : read && neu / read >= 0.7 && Math.abs(m) < 15 ? 'Mostly plain talk' : m >= 15 ? 'Mostly good' : m <= -15 ? 'Mostly bad' : 'Mixed');
export const signed = (v) => (v == null ? '-' : v > 0 ? `+${v}` : `${v}`);
// -100 (all negative) to +100 (all positive): where the talk sits
export function Meter({ value, label }) {
  const at = value == null ? 50 : (value + 100) / 2;
  return <div className="ol-meter" role="img" aria-label={`${label}: ${value == null ? 'not known' : signed(value)} on a scale from -100 to +100`}>
    <div className="ol-meter-bar"><i style={{ left: `${at}%` }} /></div><p className="small muted"><span>-100 all negative</span><span>0</span><span>+100 all positive</span></p></div>;
}
function Short({ d, days, see }) {
  const mood = moodOf(d.pos, d.neg, d.read), was = moodOf(d.before.pos, d.before.neg, d.before.read), change = d.before.n ? Math.round((d.n / d.before.n - 1) * 100) : null;
  const src = d.sources[0], st = d.states[0], story = d.stories[0], ppl = (d.people || []).filter((x) => x.n > 0);
  const talk = [...ppl].sort((a, b) => b.n - a.n)[0], best = [...ppl].filter((x) => x.n >= 3).sort((a, b) => b.score - a.score), lines = [];
  lines.push(<><b>{n0(d.n)} posts</b> in {PERIOD[days] || 'this period'}{change != null && <>, <b>{change >= 0 ? `${change}% more` : `${-change}% fewer`}</b> than the period before</>}.</>);
  lines.push(<>Mood: <b>{moodWord(mood, d.neu, d.read)}</b>. Of every 100 posts read, {share(d.pos, d.read)} are positive and {share(d.neg, d.read)} negative{was != null && d.before.read >= 5 ? <>; mood was {signed(was)} before, now {signed(mood)}</> : ''}.</>);
  if (talk) lines.push(<>Most talked about: <b>{talk.name}</b> ({talk.share}% of the talk){best.length > 1 && <>. Best mood: <b>{best[0].name}</b> ({signed(best[0].score)}). Worst mood: <b>{best[best.length - 1].name}</b> ({signed(best[best.length - 1].score)})</>}.</>);
  if (d.big) lines.push(<><b>{n0(d.big.n)}</b> posts are from big voices (news and big accounts), <b>{n0(d.small.n)}</b> from small accounts.</>);
  if (src || st) lines.push(<>{src && <>Most of it is on <b>{src.k}</b></>}{src && st && '. '}{st && <><b>{st.k}</b> is the state named most</>}.</>);
  if (story) lines.push(<>Main story: <button type="button" className="ol-link" onClick={() => see('story')(story.k)}>{story.k}</button> ({story.n} posts).</>);
  return <section className="card ol-short"><div className="ol-short-top"><div><h3>In short</h3><ul>{lines.map((l, i) => <li key={i}>{l}</li>)}</ul></div>
    <div className="ol-score"><span className="small muted">Mood score</span><b className={mood == null ? '' : mood >= 15 ? 'good' : mood <= -15 ? 'bad' : ''}>{signed(mood)}</b><Meter value={mood} label="Mood score" /></div></div>
    {d.risks > 0 ? <p className="ol-todo"><b>{d.risks} post{d.risks === 1 ? '' : 's'} may be misleading or harmful.</b> A person should look and decide. <button type="button" className="btn btn-sm" onClick={() => see('risk')('1')}>Check them</button></p> : <p className="ol-todo ok">No risky post found in this period.</p>}
    <details className="ol-help"><summary>How to read this page</summary><ul>
      <li><b>Posts</b> are what we collected from news, YouTube and the other sources you switched on. It is a sample of public talk, not all of it.</li>
      <li><b>Mood score</b> = positive posts minus negative posts, out of every 100 read. +100 means all positive, -100 all negative, around 0 means mixed or plain news.</li>
      <li>The <b>feeling</b> of each post is read by AI. It can be wrong: open a post and correct it.</li>
      <li><b>Risk</b> means a post may state something false as fact, or call for a protest. Criticism alone is not a risk.</li>
    </ul></details></section>;
}
// Big voices first (news, accounts or posts that many people see), small voices second
// Where a post comes from, said plainly, with a link to open it there
export const PLAT = { news: 'news site', youtube: 'YouTube', comment: 'YouTube', reddit: 'Reddit', x: 'X', telegram: 'Telegram', instagram: 'Instagram', facebook: 'Facebook', pasted: 'source' };
const profile = (p) => (!p.author || /\s/.test(p.author) ? null : p.source === 'x' ? `https://x.com/${p.author.replace(/^@/, '')}` : p.source === 'instagram' ? `https://www.instagram.com/${p.author.replace(/^@/, '')}/` : null);
export function From({ p }) {
  const plat = PLAT[p.source] || p.sourceName, who = p.author ? (['news', 'pasted'].includes(p.source) ? p.author : `${/\s/.test(p.author) ? '' : '@'}${p.author.replace(/^@/, '')}`) : null, link = profile(p);
  return <span className="ol-from"><span className={`ol-plat ol-${p.source}`}>{p.source === 'comment' ? 'YouTube comment' : p.source === 'news' ? 'News' : p.source === 'pasted' ? 'Added by hand' : plat}</span>{who && (link ? <a href={link} target="_blank" rel="noreferrer"><b>{who}</b></a> : <b>{who}</b>)}{p.hidden && <span className="small muted" title="Privacy: only big public accounts are named">name hidden</span>}</span>;
}
// News links saved before 22 Dec were cut at 500 letters and do not open: for those, search the headline on Google News instead
export const linkOf = (u, p) => (String(u || '').length >= 500 && /news\.google\.com/.test(u) && (p?.title || p?.body) ? `https://news.google.com/search?q=${encodeURIComponent(String(p.title || p.body || '').slice(0, 150))}&hl=en-IN&gl=IN&ceid=IN:en` : u);
export const OpenAt = ({ p }) => (p.url ? <a className="btn btn-sm ol-open" href={linkOf(p.url, p)} target="_blank" rel="noreferrer">{p.source === 'news' ? 'Read the news' : `Open on ${PLAT[p.source] || 'source'}`}</a> : <span className="small muted">No link: added by hand</span>);
export const stat = (p) => [p.followers != null && `${short(Number(p.followers))} followers`, p.reach != null && `${short(Number(p.reach))} views`, p.likes != null && `${short(Number(p.likes))} likes`, p.comments != null && `${short(Number(p.comments))} comments`].filter(Boolean).join(', ');
export function Line({ p }) {
  const text = p.english || [p.title, p.body].filter(Boolean).join(' ');
  return <li className="ol-line"><div className="ol-line-top"><From p={p} />{stat(p) && <span className="small muted">{stat(p)}</span>}<span className="small muted">{day(Number(p.at))}</span><Feel p={p} /></div>
    <p>{text.length > 220 ? `${text.slice(0, 220)}…` : text}</p><OpenAt p={p} /></li>;
}
function Voices({ d, see }) {
  const b = d.big || {}, sm = d.small || {}, mood = (x) => signed(moodOf(Number(x.pos), Number(x.neg), Number(x.read)));
  return <>
    <section className="card"><div className="ol-head-row"><div><h3>What big voices say</h3><p className="muted small">{n0(b.n)} posts from news and from accounts with 10K+ followers, or posts with 5K+ views, 100+ likes or 20+ comments. Mood {mood(b)}.</p></div><button type="button" className="btn btn-sm" onClick={() => see('voice')('big')}>See all {n0(b.n)}</button></div>
      {d.top?.length > 0 ? <ul className="ol-lines">{d.top.map((p) => <Line key={p.id} p={p} />)}</ul> : <p className="muted">No big social media account has posted about this in this period.</p>}
      {d.news?.length > 0 && <><h4 className="ol-sub">In the news</h4><ul className="ol-lines">{d.news.map((p) => <Line key={p.id} p={p} />)}</ul></>}</section>
    <section className="card ol-small"><div className="ol-head-row"><div><h3>Small voices</h3><p className="muted small">{n0(sm.n)} posts from small accounts: few followers, views or likes. Mood {mood(sm)}. They matter when many of them say the same thing.</p></div>{sm.n > 0 && <button type="button" className="btn btn-sm" onClick={() => see('voice')('small')}>See them</button>}</div></section>
  </>;
}
// people or parties compared: share of talk and mood of each
function People({ rows, see }) {
  const top = Math.max(1, ...rows.map((r) => r.n));
  return <section className="card"><h3>People and parties compared</h3><p className="muted">Mood score = positive minus negative, out of every 100 posts about them. Big voices count most.</p>
    <table className="table ol-people"><thead><tr><th>Name</th><th>Share of talk</th><th className="n">Posts</th><th>Mood, big voices</th><th>Mood, everyone</th><th /></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.name}><td><b>{r.name}</b></td><td><span className="ol-bar"><em style={{ width: `${(r.n / top) * 100}%` }} /></span> {r.share}%</td><td className="n">{r.n}<div className="small muted">{r.pos} positive, {r.neg} negative</div></td>
        <td>{r.bigN >= 2 ? <span className={`ol-pill ${r.bigScore >= 15 ? 'good' : r.bigScore <= -15 ? 'bad' : ''}`}>{signed(r.bigScore)}</span> : <span className="small muted">Too few</span>}</td>
        <td>{r.n >= 3 ? <span className={`ol-pill small ${r.score >= 15 ? 'good' : r.score <= -15 ? 'bad' : ''}`}>{signed(r.score)}</span> : <span className="small muted">{r.n ? 'Too few' : 'No posts yet'}</span>}</td><td>{r.n > 0 && <button type="button" className="btn btn-sm" onClick={() => see('person')(r.name)}>See posts</button>}</td></tr>)}</tbody></table></section>;
}

/* ---------- one watchlist ---------- */
function WatchForm({ w, home, base, done, cancel }) {
  const [err, setErr] = useState(''), [pre, setPre] = useState(w || null), [ver, setVer] = useState(0), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const ref = useRef(null);
  const save = async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget), v = Object.fromEntries(f); setErr('');
    const body = { subjects: v.subjects, telegram: v.telegram, name: v.name, kind: v.kind, words: v.words, exclude: v.exclude, about: v.about, langs: f.getAll('langs'), reports: f.getAll('reports'), rules: { negative: v.negative, spike: v.spike, reach: v.reach, risk: v.risk === 'on', shift: v.shift === 'on', brief: v.brief === 'on' } };
    try { const r = await api(`${base}/listen/watch${w ? `/${w.id}` : ''}`, { method: w ? 'PUT' : 'POST', body }); done(r.id || w.id); } catch (x) { setErr(x.message); } };
  // AI fills the words, languages and people from the name; the person checks before saving
  const fill = async () => { const name = ref.current?.elements.name.value.trim(); setErr(''); setNote(''); if (!name) return setErr('First type what you want to follow.'); setBusy(true);
    try { const x = await api(`${base}/listen/suggest`, { method: 'POST', body: { name } }); setPre({ ...(pre || {}), name, kind: x.kind, words: x.words, exclude: x.exclude, langs: x.langs, about: x.about, rules: { ...(pre?.rules || {}), subjects: x.subjects } }); setVer(ver + 1); setNote('Filled by AI. Check the words, then press Start listening.'); } catch (x) { setErr(x.message); } setBusy(false); };
  const r = { negative: 40, spike: 3, reach: 100000, risk: true, shift: true, ...(pre?.rules || {}) };
  return <form ref={ref} key={ver} className="card ol-form" onSubmit={save}><h3>{w ? `Change ${w.name}` : 'New watchlist'}</h3>
    {!w && <p className="muted">Type a name and press <b>Fill for me</b>. AI adds the words, languages and who to compare. Posts start coming in a few minutes, then every hour by themselves.</p>}
    <label>What do you want to follow <span className="ot-inline"><input name="name" required defaultValue={pre?.name} placeholder="Punjab election, Skill India, a brand name" />{!w && <button type="button" className="btn btn-sm" disabled={busy} onClick={fill}>{busy ? 'Filling' : 'Fill for me'}</button>}</span></label>
    {note && <div className="alert info" role="status">{note}</div>}
    <label>Words and hashtags to follow, with commas <textarea name="words" required rows={2} defaultValue={pre?.words?.join(', ')} placeholder="Skill India, NSDC, #SkillIndia" /></label>
    <label>People or parties to compare (if any), one on each line <textarea name="subjects" rows={3} defaultValue={(pre?.rules?.subjects || []).map((x) => `${x.name}${x.words.length ? `: ${x.words.join(', ')}` : ''}`).join('\n')} placeholder={'Bhagwant Mann: CM Mann, ਭਗਵੰਤ ਮਾਨ\nCongress: Punjab Congress, Raja Warring'} /></label>
    <details className="ol-more" open={!!w}><summary>More options: languages, reports, alerts</summary>
      <div className="grid-2"><label>What is it <select name="kind" defaultValue={pre?.kind}>{home.kinds.map((k) => <option key={k}>{k}</option>)}</select></label><label>Leave out posts with these words <input name="exclude" defaultValue={pre?.exclude?.join(', ')} /></label></div>
      <label>One line about it, helps the AI <input name="about" maxLength={400} defaultValue={pre?.about || ''} placeholder="Government programme that trains young people" /></label>
      <label>Public Telegram channels to search, with commas <input name="telegram" defaultValue={pre?.rules?.tg?.join(', ') || ''} placeholder="@channelname, t.me/channelname" /></label>
      <fieldset><legend>Also search news in</legend>{['Hindi', 'Marathi', 'Gujarati', 'Bengali', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Punjabi'].map((l) => <label key={l} className="check"><input type="checkbox" name="langs" value={l} defaultChecked={pre?.langs ? pre.langs.includes(l) : l === 'Hindi'} />{l}</label>)}</fieldset>
      <fieldset><legend>Automatic reports, at 8 in the morning</legend>{[['day', 'Every day'], ['week', 'Every Monday'], ['month', 'On the 1st']].map(([k, t]) => <label key={k} className="check"><input type="checkbox" name="reports" value={k} defaultChecked={w ? w.reports.includes(k) : k === 'week'} />{t}</label>)}<label className="check"><input type="checkbox" name="brief" defaultChecked={!!r.brief} />Morning brief: 5 lines by AI to the team's WhatsApp and mail at 8</label></fieldset>
      <fieldset><legend>Warn us when</legend><div className="ol-rules"><label>Negative posts reach (%) <input name="negative" type="number" min="0" max="100" defaultValue={r.negative} /></label><label>Posts are this many times the usual <input name="spike" type="number" min="0" max="20" step="0.5" defaultValue={r.spike} /></label><label>One post passes this many views <input name="reach" type="number" min="0" defaultValue={r.reach} /></label></div><label className="check"><input type="checkbox" name="risk" defaultChecked={r.risk} />A post looks misleading or harmful</label><label className="check"><input type="checkbox" name="shift" defaultChecked={r.shift} />The main story changes</label></fieldset>
    </details>
    {err && <div className="alert error">{err}</div>}<div><button className="btn btn-primary">{w ? 'Save changes' : 'Start listening'}</button> <button type="button" className="btn" onClick={cancel}>Cancel</button></div></form>;
}
function Paste({ w, base, done }) {
  const [msg, setMsg] = useState('');
  const send = async (e) => { e.preventDefault(); const f = e.currentTarget, v = Object.fromEntries(new FormData(f)); const file = v.file; setMsg('Adding'); try { const text = file?.size ? await file.text() : v.text; const r = await api(`${base}/listen/watch/${w.id}/paste`, { method: 'POST', body: { platform: v.platform, text } }); setMsg(`${r.added} posts added${r.same ? `, ${r.same} were already here or left out` : ''}. The AI reads them in a few minutes.`); f.reset(); done(); } catch (x) { setMsg(x.message); } };
  return <form className="card ol-form" onSubmit={send}><h3>Add posts by hand</h3><p className="muted">For Facebook, Telegram, LinkedIn or any other place without an official search. Paste one post on each line, or choose a CSV file with the columns date, author, text, url, views, likes, comments.</p>
    <div className="grid-2"><label>From <select name="platform">{['Facebook', 'Telegram', 'LinkedIn', 'Instagram', 'X', 'WhatsApp', 'Other'].map((x) => <option key={x}>{x}</option>)}</select></label><label>CSV file <input name="file" type="file" accept=".csv,.txt,text/csv,text/plain" /></label></div><label>Or paste posts <textarea name="text" rows={5} /></label><button className="btn btn-primary btn-sm">Add posts</button>{msg && <p role="status">{msg}</p>}</form>;
}
function Watch({ w, home, base, admin, reload, picker }) {
  const [list, setList] = useState(null), [person, setPerson] = useState(''), [show, setShow] = useState(false), [tab, setTab] = useState('sum'), [days, setDays] = useState('7'), [from, setFrom] = useState(''), [to, setTo] = useState(''), [first, setFirst] = useState({}), [msg, setMsg] = useState(''), [sure, setSure] = useState(false), [tv, setTv] = useState(false), [story, setStory] = useState('');
  const period = days === 'own' && from && to ? `from=${from}&to=${to}` : `days=${days === 'own' ? 7 : days}`, { d, err, load } = useData(`${base}/listen/watch/${w.id}/numbers?${period}`, 60000);
  const see = (k) => (v) => { setFirst({ [k]: v }); setTab('posts'); }, act = async (path, method, body, ok) => { try { await api(`${base}/listen/${path}`, { method, body }); setMsg(ok); setTimeout(() => { load(); reload(); }, 4000); reload(); } catch (e) { setMsg(e.message); } };
  if (tab === 'edit') return <WatchForm w={w} home={home} base={base} cancel={() => setTab('sum')} done={() => { setTab('sum'); reload(); }} />;
  const alerts = Number(w.alerts) || 0; // unseen alerts of this watchlist only
  const TABS = [['sum', 'Overview'], ['ceo', 'CEO report'], ...((w.rules?.subjects || []).length >= 2 ? [['vs', 'Leader vs leader']] : []), ['trend', 'Stories and topics'], ['posts', 'Posts'], ['alerts', `Alerts${alerts ? ` (${alerts})` : ''}`], ['reports', 'Reports'], ['check', 'Fact check'], ['camp', 'Campaigns'], ['media', 'Photo and video'], ['setup', 'Settings']].filter(([k]) => !mode.readOnly || !['check', 'camp', 'media', 'setup'].includes(k));
  const more = [
    ['Collect now', () => act(`watch/${w.id}/run`, 'POST', {}, 'Collecting now. New posts show in a few minutes.')],
    ['Add posts by hand', () => setTab('add')],
    ['Write a report', () => act('reports', 'POST', { watch: w.id, kind: days === '1' ? 'day' : days === '30' ? 'month' : 'week' }, 'The report is being written. Open Reports in a minute.')],
    [`Change words and alerts`, () => setTab('edit')],
    [w.active ? 'Pause collecting' : 'Start collecting', () => act(`watch/${w.id}`, 'PUT', { active: !w.active }, w.active ? 'Paused' : 'Started')],
    [sure ? 'Yes, delete it with all posts' : 'Delete watchlist', () => { if (!sure) { setSure(true); return true; } act(`watch/${w.id}`, 'DELETE', undefined, 'Deleted'); }, true],
  ];
  const facts = [`${n0(w.items)} posts`, w.alerts > 0 && <button key="a" type="button" className="lt-link hot" onClick={() => setTab('alerts')}>{w.alerts} new alert{w.alerts === 1 ? '' : 's'}</button>, w.active ? (w.last_at ? `updated ${day(Number(w.last_at))}` : 'collecting now') : 'paused', w.waiting > 0 && `${w.waiting} waiting to be read by AI`].filter(Boolean);
  return <>
    <div className="lt-top">
      <div className="lt-left">{picker}<p className="lt-facts small muted">{facts.map((f, i) => <span key={i}>{f}</span>)}</p></div>
      <div className="lt-right"><select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Period"><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="own">Choose dates</option></select>{days === 'own' && <><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" /></>}
        {d?.n > 0 && <><button className="btn btn-sm" onClick={() => setTv(true)} title="For a TV or big screen: turns by itself">TV mode</button><button className="btn btn-primary btn-sm" onClick={() => setShow(true)}>Present</button></>}{!mode.readOnly && <More items={more} />}</div>
    </div>
    <nav className="lt-tabs" aria-label="Listening">{TABS.map(([k, t]) => <button key={k} type="button" className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => { setFirst({}); setPerson(''); setSure(false); setTab(k); }}>{t}</button>)}</nav>
    {w.note && <div className="alert warn">{w.note}</div>}{msg && <div className="alert info" role="status">{msg}</div>}
    {tab === 'alerts' ? <Alerts key={w.id} base={base} reload={reload} w={w} /> : tab === 'reports' ? <Reports key={w.id} base={base} w={w} /> : tab === 'check' ? <Checks key={w.id} base={base} w={w} /> : tab === 'camp' ? <Campaigns base={base} /> : tab === 'media' ? <Media base={base} /> : tab === 'setup' ? <Sources base={base} home={home} admin={admin} /> :
      tab === 'posts' ? <Posts key={JSON.stringify(first)} id={w.id} base={base} period={period} first={first} /> : tab === 'add' ? <Paste w={w} base={base} done={reload} /> : !d ? <Wait err={err} /> : !d.n ? <section className="card"><p>No posts in this period yet. The first ones come within a few minutes of starting.</p></section> : tab === 'sum' ? <>
      {person ? <PersonPage w={w} base={base} period={period} name={person} d={d} back={() => setPerson('')} /> : <Dash d={d} w={w} days={days} see={see} open={setList} openPerson={setPerson} base={base} />}
    </> : tab === 'ceo' ? <CeoReport d={d} w={w} days={days} base={base} open={setList} /> : tab === 'vs' ? <FaceOff d={d} w={w} base={base} period={period} open={setList} /> : <Stories d={d} open={setList} spread={setStory} />}
    {show && d && <Present d={d} w={w} days={days} close={() => setShow(false)} />}
    {tv && d && <TvMode d={d} w={w} days={days} base={base} close={() => setTv(false)} />}
    {story && <Spread base={base} wid={w.id} period={period} story={story} close={() => setStory('')} open={(x) => { setStory(''); setList(x); }} />}
    {list && <PostsModal base={base} wid={w.id} period={period} list={list} close={() => setList(null)} />}
  </>;
}

/* ---------- alerts, reports, campaigns, media ---------- */
function Alerts({ base, reload, w }) {
  const { d, err, load } = useData(`${base}/listen/alerts?watch=${w.id}`, 60000), seen = async (id) => { await api(`${base}/listen/alerts/seen`, { method: 'POST', body: { id, watch: w.id } }).catch(() => {}); load(); reload(); };
  if (!d) return <Wait err={err} />;
  return <section className="card"><div className="page-head"><h3>Alerts</h3>{!mode.readOnly && d.alerts.some((a) => !a.seen_by) && <button className="btn btn-sm" onClick={() => seen()}>Mark all as seen</button>}</div>{d.alerts.length ? d.alerts.map((a) => <article key={a.id} className={`ol-post${a.seen_by ? ' seen' : ''}`}><p><span className={`badge ${LEVEL[a.level] || ''}`}>{a.kind}</span> <b>{a.title}</b></p><p>{a.body}</p><p className="small muted">{a.watch}, {day(a.created_at)}{a.seen_by && `, seen by ${a.seen_by}`} {a.url && <a href={a.url} target="_blank" rel="noreferrer">Open the post</a>} {!mode.readOnly && !a.seen_by && <button className="btn btn-sm" onClick={() => seen(a.id)}>Seen</button>}</p></article>) : <p className="muted">No alerts yet. They come when a watchlist crosses one of its limits.</p>}</section>;
}
const PARTS = [['summary', 'Summary'], ['good', 'What people like'], ['concerns', 'Worries'], ['content', 'Content ideas'], ['engagement', 'What to do now'], ['narrative', 'How to answer the main story']];
function Report({ base, id, back }) {
  const { d, err, load } = useData(`${base}/listen/reports/${id}`, 10000);
  if (!d) return <Wait err={err} />;
  const n = d.body.numbers, c = d.body.campaign;
  return <article className="card ol-report"><p className="no-print"><button className="btn btn-sm" onClick={back}>All reports</button> <button className="btn btn-sm" onClick={() => window.print()}>Print or save as PDF</button></p><h2>{d.title}</h2><p className="muted">{d.day_from && `${day(d.day_from)} to ${day(d.day_to)}. `}Written by AI from the counted posts. Check before you share it.</p>
    {n && <><div className="stat-grid four">{[['Posts', n0(n.n)], ['Positive', `${share(n.pos, n.read)}%`], ['Negative', `${share(n.neg, n.read)}%`], ['Support', `${share(n.support, n.read)}%`]].map(([k, v]) => <div key={k} className="card stat"><div className="stat-label">{k}</div><div className="stat-value">{v}</div></div>)}</div><Days days={n.days} /></>}
    {c && <div className="stat-grid four">{[['Views', short(c.views)], ['Likes', short(c.likes)], ['Comments', short(c.comments)], ['Cost for a view', c.cpv ? `₹${c.cpv}` : '-']].map(([k, v]) => <div key={k} className="card stat"><div className="stat-label">{k}</div><div className="stat-value">{v}</div></div>)}</div>}
    {PARTS.filter(([k]) => d.body.text?.[k]?.length).map(([k, t]) => <section key={k}><h3>{t}</h3>{k === 'summary' ? <p>{d.body.text[k].join(' ')}</p> : <ul>{d.body.text[k].map((x) => <li key={x}>{x}</li>)}</ul>}</section>)}
    {n && <ReportCheck id={id} check={d.check} base={base} reload={load} />}
    {n && <div className="grid-2"><section><h3>Topics</h3><Bars rows={n.topics} /></section><section><h3>Languages</h3><Bars rows={n.langs} /></section></div>}</article>;
}
function Reports({ base, w }) {
  const { d, err, load } = useData(`${base}/listen/reports?watch=${w.id}`, 20000), [id, setId] = useState(0);
  if (id) return <Report base={base} id={id} back={() => { setId(0); load(); }} />;
  if (!d) return <Wait err={err} />;
  return <section className="card"><h3>Reports</h3>{d.reports.length ? <table className="table"><thead><tr><th>Report</th><th>Period</th><th>Written</th><th>Fact check</th></tr></thead><tbody>{d.reports.map((r) => <tr key={r.id}><td><button type="button" className="ol-link" onClick={() => setId(r.id)}>{r.title}</button></td><td>{r.day_from ? `${day(r.day_from)} to ${day(r.day_to)}` : ''}</td><td>{day(r.created_at)}</td><td>{r.campaign_id ? '' : <CheckTag c={r.check} />}</td></tr>)}</tbody></table> : <p className="muted">{mode.readOnly ? 'No report yet.' : 'No report yet. Open a watchlist and press "Write a report", or tick automatic reports in it.'}</p>}</section>;
}
function Campaigns({ base }) {
  const { d, err, load } = useData(`${base}/listen/campaigns`, 30000), [msg, setMsg] = useState(''), [add, setAdd] = useState(null);
  const save = async (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget)); try { await api(`${base}/listen/campaigns${add.id ? `/${add.id}` : ''}`, { method: add.id ? 'PUT' : 'POST', body: v }); setAdd(null); setMsg('Saved. The numbers come in a minute.'); setTimeout(load, 6000); load(); } catch (x) { setMsg(x.message); } };
  if (!d) return <Wait err={err} />;
  return <>{msg && <div className="alert info" role="status">{msg}</div>}
    {add ? <form key={add.id || 'new'} className="card ol-form" onSubmit={save}><h3>{add.id ? `Change ${add.name}` : 'New campaign'}</h3><div className="grid-2"><label>Name <input name="name" required defaultValue={add.name} /></label><label>Total cost in rupees <input name="cost" inputMode="numeric" defaultValue={add.cost} /></label></div><label>Goal <input name="goal" defaultValue={add.goal} /></label><label>Post links, one on each line. For Instagram also write the @handle <textarea name="posts" rows={6} required defaultValue={add.posts?.map((p) => `${p.url}${p.handle ? ` @${p.handle}` : ''}`).join('\n')} placeholder={'https://www.instagram.com/reel/ABC123/ @creator\nhttps://www.youtube.com/watch?v=...'} /></label><button className="btn btn-primary">Save campaign</button> <button type="button" className="btn" onClick={() => setAdd(null)}>Cancel</button></form> : <p><button className="btn btn-primary btn-sm" onClick={() => setAdd({})}>Add a campaign</button></p>}
    {!d.campaigns.length && !add && <section className="card"><p className="muted">Add the links of the posts your creators made. Views, likes and comments are read twice a day.</p></section>}
    {d.campaigns.map((c) => <section key={c.id} className="card"><div className="page-head"><div><h3>{c.name}</h3><p className="muted">{c.goal}{c.lastAt ? ` Read ${day(Number(c.lastAt))}.` : ' Waiting for the first reading.'}</p></div><div className="ol-row"><button className="btn btn-sm" onClick={() => setAdd(c)}>Change</button><button className="btn btn-sm" disabled={!c.views} onClick={() => api(`${base}/listen/reports`, { method: 'POST', body: { campaign: c.id } }).then(() => setMsg('The report is being written. Open the Reports tab in a minute.')).catch((e) => setMsg(e.message))}>Write a report</button></div></div>
      <div className="stat-grid four">{[['Views', short(c.views)], ['Likes and comments', short(c.likes + c.comments)], ['Cost for a view', c.cpv ? `₹${c.cpv}` : '-'], ['Cost for a like or comment', c.cpe ? `₹${c.cpe}` : '-']].map(([k, v]) => <div key={k} className="card stat"><div className="stat-label">{k}</div><div className="stat-value">{v}</div></div>)}</div>
      {c.days.length > 1 && <Bars rows={c.days.slice(-14).map((x) => ({ k: day(x.day), n: x.n }))} />}
      <table className="table"><thead><tr><th>Post</th><th>Views</th><th>Likes</th><th>Comments</th></tr></thead><tbody>{c.posts.map((p) => <tr key={p.url}><td><a href={p.url} target="_blank" rel="noreferrer">{p.handle ? `@${p.handle}` : p.url.replace(/^https?:\/\/(www\.)?/, '')}</a></td><td>{short(p.views)}</td><td>{short(p.likes)}</td><td>{short(p.comments)}</td></tr>)}</tbody></table>{c.error && <p className="small muted">{c.error}</p>}</section>)}</>;
}
function MediaOne({ m, base, reload }) {
  const [note, setNote] = useState(m.decision_note || ''), r = m.result, set = async (decision) => { await api(`${base}/listen/media/${m.id}`, { method: 'PUT', body: { decision, note } }).catch(() => {}); reload(); };
  return <section className="card"><div className="page-head"><h3>{m.url ? <a href={m.url} target="_blank" rel="noreferrer">{m.url}</a> : m.name}</h3><span className={`badge ${m.status === 'failed' ? 'hot' : m.decision ? 'green' : 'amber'}`}>{m.decision || (m.status === 'done' ? 'Needs your decision' : m.status)}</span></div>
    {m.error && <div className="alert error">{m.error}</div>}
    {r && <><p>{r.what}</p>{r.spoken && <details><summary>What is said{r.spoken_language && ` (${r.spoken_language})`}</summary><p>{r.spoken}</p>{r.english && <p className="ol-eng">In English: {r.english}</p>}</details>}{r.text_on_screen?.length > 0 && <p><b>Text on screen:</b> {r.text_on_screen.join(' | ')}</p>}<p><b>Side:</b> {r.stance === 'neutral' ? 'takes no side' : `${r.stance}s`}. {r.stance_why}</p>{r.claims?.length > 0 && <><b>Statements to check</b><ul>{r.claims.map((x) => <li key={x}>{x}</li>)}</ul></>}
      <p><b>Signs of editing or AI:</b> {r.signs?.length ? r.signs.join('; ') : 'none seen'}. Chance from these signs: <b>{r.chance}</b>.</p>{r.limits && <p className="small muted">Not judged: {r.limits}</p>}<p className="small muted">AI looks for signs only. It cannot prove that a file is real or fake. A person decides.</p>
      <div className="ol-row"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why did you decide this?" aria-label="Reason" />{['Genuine', 'Manipulated', 'Not sure'].map((x) => <button key={x} className={`btn btn-sm${m.decision === x ? ' btn-primary' : ''}`} onClick={() => set(x)}>{x}</button>)}</div>{m.decision_by && <p className="small muted">Decided by {m.decision_by}</p>}</>}</section>;
}
function Media({ base }) {
  const { d, err, load } = useData(`${base}/listen/media`, 10000), [msg, setMsg] = useState('');
  const send = async (e) => { e.preventDefault(); const f = e.currentTarget, v = Object.fromEntries(new FormData(f)); setMsg('Sending'); try { let file; if (v.file?.size) { if (v.file.size > 12e6) throw new Error('The file is too big. The limit is 12 MB.'); const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(v.file); }); file = { name: v.file.name, type: v.file.type, data }; } await api(`${base}/listen/media`, { method: 'POST', body: { url: v.url, file } }); setMsg('Checking. The answer shows here in about a minute.'); f.reset(); load(); } catch (x) { setMsg(x.message); } };
  return <><form className="card ol-form" onSubmit={send}><h3>Check a photo, video or audio</h3><p className="muted">See what it shows and says, the text on it, and signs that it was edited or made by AI. Files are deleted after the check.</p><div className="grid-2"><label>YouTube link <input name="url" placeholder="https://www.youtube.com/watch?v=..." /></label><label>Or a file up to 12 MB <input name="file" type="file" accept="image/png,image/jpeg,image/webp,audio/*,video/mp4,video/webm,video/quicktime" /></label></div><button className="btn btn-primary btn-sm">Check it</button>{msg && <p role="status">{msg}</p>}</form>{!d ? <Wait err={err} /> : d.media.map((m) => <MediaOne key={m.id} m={m} base={base} reload={load} />)}</>;
}
// Apify: X, Facebook and Instagram public posts by keyword. The token is the one saved in Admin > Sara > API keys.
function ApifySetup({ base, a, done }) {
  const [v, setV] = useState(a), [msg, setMsg] = useState('');
  const save = async (e) => { e.preventDefault(); setMsg(''); try { await api(`${base}/listen/setup`, { method: 'PUT', body: { apify: v } }); setMsg('Saved. New watchlists get these posts at their next collection, then once a day.'); done(); } catch (x) { setMsg(x.message); } };
  const tick = (k, t) => <label className="check"><input type="checkbox" checked={!!v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />{t}</label>;
  return <form className="card ol-form" onSubmit={save}><h3>X, Facebook and Instagram through Apify</h3>
    {!a.on ? <div className="alert warn">Apify is not connected. Add the Apify API token in System Connections, then come back here. Listening uses only the token.</div>
      : <p className="muted">Apify reads public posts by keyword. It is paid by result: about $0.40 for 1,000 X posts, $2 for 1,000 Facebook posts and $2.30 for 1,000 Instagram posts. Today {a.usedToday} of {a.runs} runs are used.</p>}
    {tick('listen', 'Use Apify for listening')}
    <fieldset><legend>Platforms</legend>{tick('x', 'X (Twitter)')}{tick('fb', 'Facebook')}{tick('ig', 'Instagram hashtags')}</fieldset>
    <div className="ol-rules"><label>Posts in one run <input type="number" min="5" max="200" value={v.items} onChange={(e) => setV({ ...v, items: e.target.value })} /></label><label>Runs a day, all watchlists together <input type="number" min="0" max="100" value={v.runs} onChange={(e) => setV({ ...v, runs: e.target.value })} /></label></div>
    <p className="small muted">Each watchlist asks each platform once a day. Example: 3 watchlists × 3 platforms = 9 runs a day. These posts are scraped from public pages, not from an official API: show this when the data is used in a report.</p>
    <button className="btn btn-primary btn-sm">Save</button>{msg && <p role="status">{msg}</p>}</form>;
}
function Sources({ base, home, admin }) {
  const log = useData(`${base}/listen/audit`), [s, setS] = useState(null), [msg, setMsg] = useState('');
  useEffect(() => { if (admin) api(`${base}/listen/setup`).then(setS).catch((e) => setMsg(e.message)); }, []);
  const save = async (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget)); try { await api(`${base}/listen/setup`, { method: 'PUT', body: v }); setMsg('Saved.'); } catch (x) { setMsg(x.message); } };
  const test = async () => { setMsg('Sending'); try { const r = await api(`${base}/listen/setup/test`, { method: 'POST', body: {} }); setMsg(r.sent.length ? r.sent.join('. ') : 'Nothing to send to yet. Fill a WhatsApp template or a mail account first.'); } catch (x) { setMsg(x.message); } };
  const WORD = { on: ['green', 'On'], part: ['amber', 'Partly'], key: ['', 'Needs a key'], paste: ['blue', 'By hand'] };
  return <><section className="card"><h3>Sources</h3><table className="table"><tbody>{home.channels.map(([n, st, t]) => <tr key={n}><td><b>{n}</b></td><td><span className={`badge ${WORD[st][0]}`}>{WORD[st][1]}</span></td><td>{t}</td></tr>)}</tbody></table><p className="muted">The AI has read {n0(home.readToday)} of {n0(home.readLimit)} posts allowed today.</p></section>
    {msg && <div className="alert info" role="status">{msg}</div>}
    {admin && s && <form className="card ol-form" onSubmit={save}><h3>Who gets alerts</h3><p className="muted">New leads, high alerts and automatic reports go here. {s.whatsappReady ? 'WhatsApp is connected.' : 'WhatsApp is not connected in this platform yet.'}</p><div className="grid-2"><label>Send every new lead to your CRM (https address from Zapier, Make or your CRM) <input name="webhook" defaultValue={s.webhook} placeholder="https://" /></label><label>WhatsApp numbers, with commas <input name="phones" defaultValue={s.phones} /></label><label>Approved WhatsApp template with 2 variables: title, details <input name="template" defaultValue={s.template} placeholder="ono_alert" /></label><label>Mail addresses, with commas <input name="mails" defaultValue={s.mails} /></label><label>Send mails from <select name="mailFrom" defaultValue={s.mailFrom}><option value="">Do not send mails</option>{s.gmail.map((g) => <option key={g.id} value={g.id}>{g.email}</option>)}</select></label><label>X API token {s.x && '(saved)'} <input name="xToken" type="password" autoComplete="off" placeholder={s.x ? 'Leave empty to keep it' : 'Only if you have paid X API access'} /></label><label>Posts the AI may read in a day <input name="readLimit" type="number" min="50" max="20000" defaultValue={s.readLimit} /></label></div><button className="btn btn-primary btn-sm">Save</button> <button type="button" className="btn btn-sm" onClick={test}>Send a test alert</button></form>}
    {admin && s?.apify && <ApifySetup base={base} a={s.apify} done={() => api(`${base}/listen/setup`).then(setS)} />}
    <section className="card"><h3>Who did what</h3>{!log.d ? <Wait err={log.err} /> : <table className="table"><tbody>{log.d.log.map((l, i) => <tr key={i}><td>{day(l.at)}</td><td>{l.who}</td><td>{l.what}</td></tr>)}</tbody></table>}</section></>;
}

// Top: one watchlist picker, one line of numbers, period + Present + More, then one row of tabs
function Picker({ d, w, pick, add }) {
  const [open, setOpen] = useState(false), ref = useRef(null);
  useEffect(() => { if (!open) return undefined; const k = (e) => { if (e.key === 'Escape' || (e.type === 'mousedown' && !e.composedPath().includes(ref.current))) setOpen(false); }; window.addEventListener('keydown', k); window.addEventListener('mousedown', k); return () => { window.removeEventListener('keydown', k); window.removeEventListener('mousedown', k); }; }, [open]);
  return <div className="lt-pick" ref={ref}><button type="button" className="lt-pick-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}><span>{w.name}</span><i aria-hidden="true">▾</i></button>
    {open && <div className="lt-menu" role="listbox" aria-label="Watchlists">{d.watch.map((x) => <button key={x.id} type="button" role="option" aria-selected={x.id === w.id} className={x.id === w.id ? 'on' : ''} onClick={() => { pick(x.id); setOpen(false); }}><b>{x.name}</b><span className="small muted">{x.active ? `${n0(x.items)} posts` : 'Paused'}{x.rules?.subjects?.length ? `, ${x.rules.subjects.length} compared` : ''}</span>{x.alerts > 0 && <span className="badge hot">{x.alerts} new</span>}</button>)}
      {!mode.readOnly && <button type="button" className="lt-new" onClick={() => { add(); setOpen(false); }}>+ New watchlist</button>}</div>}</div>;
}
function More({ items }) {
  const [open, setOpen] = useState(false), ref = useRef(null);
  useEffect(() => { if (!open) return undefined; const k = (e) => { if (e.key === 'Escape' || (e.type === 'mousedown' && !e.composedPath().includes(ref.current))) setOpen(false); }; window.addEventListener('keydown', k); window.addEventListener('mousedown', k); return () => { window.removeEventListener('keydown', k); window.removeEventListener('mousedown', k); }; }, [open]);
  return <div className="lt-more" ref={ref}><button type="button" className="btn btn-sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>More ▾</button>
    {open && <div className="lt-menu right" role="menu">{items.filter(Boolean).map(([t, fn, danger]) => <button key={t} type="button" role="menuitem" className={danger ? 'danger' : ''} onClick={() => { const keep = fn(); if (!keep) setOpen(false); }}>{t}</button>)}</div>}</div>;
}

export default function OnoListen({ base, admin }) {
  const { d, err, load } = useData(`${base}/listen`, 30000), [id, setId] = useState(0), [add, setAdd] = useState(false);
  if (!d) return <Wait err={err} />;
  if (mode.readOnly && !d.watch.length) return <p className="muted">Nothing is being listened to yet.</p>;
  const w = d.watch.find((x) => x.id === id) || d.watch[0];
  if (add || !d.watch.length) return <div className="ol">{!d.watch.length && <p className="muted">Make the first watchlist to start listening.</p>}<WatchForm home={d} base={base} cancel={() => setAdd(false)} done={(x) => { setAdd(false); setId(x); load(); }} /></div>;
  return <div className="ol"><Watch key={w.id} w={w} home={d} base={base} admin={admin} reload={load} picker={<Picker d={d} w={w} pick={setId} add={() => setAdd(true)} />} /></div>;
}

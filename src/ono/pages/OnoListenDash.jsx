// OnO Listening dashboard, in the style of Tara's CEO view: numbers with change first, then platforms, the people compared,
// the trend, top posts beside what needs attention, big accounts, places. A person's own page, and a Present mode for meetings.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { portalRoot } from '../portal.js';
import { api } from '../api.js';
import { n0, short, day, share, TONE, Bars, Feel, From, linkOf, OpenAt, stat, Wait, useData, PERIOD } from './OnoListen.jsx';
import { isBig } from './OnoListenParts.jsx';
import { Brief, BusyDays, IndiaMap, StoryMap, useBrief } from './OnoListenViz.jsx';

export const PLATS = {
  x: { label: 'X (Twitter)', color: '#111111' }, facebook: { label: 'Facebook', color: '#1877f2' }, instagram: { label: 'Instagram', color: '#d62976' },
  youtube: { label: 'YouTube', color: '#e00000' }, comment: { label: 'YouTube comments', color: '#ff6b6b' }, news: { label: 'News', color: '#0f766e' },
  reddit: { label: 'Reddit', color: '#ff4500' }, telegram: { label: 'Telegram', color: '#229ed9' }, pasted: { label: 'Added by hand', color: '#6b7280' },
};
export const PEOPLE_COLORS = ['#0f766e', '#c2410c', '#1d4ed8', '#a21caf', '#ca8a04', '#475569', '#be123c', '#15803d'];
const pct = (a, b) => (b ? Math.round((a / b - 1) * 100) : null);
const toneOf = (m) => (m == null ? '' : m >= 15 ? 'good' : m <= -15 ? 'bad' : 'mid');
// Positive and negative, as a share of all posts read: plainer than a single score
const pn = (pos, neg, read) => ({ p: share(Number(pos), Number(read)), n: share(Number(neg), Number(read)) });
function PosNeg({ pos, neg, read, big }) {
  const x = pn(pos, neg, read);
  if (!Number(read)) return <span className="small muted">not read yet</span>;
  return <span className={`ld-pn${big ? ' big' : ''}`}><span className="ld-pn-n"><b className="ld-up" title="positive">{x.p}%</b> / <b className="ld-down" title="negative">{x.n}%</b></span><span className="ld-mood"><i style={{ flexGrow: Number(pos) }} className="pos" /><i style={{ flexGrow: Math.max(0, Number(read) - Number(pos) - Number(neg)) }} className="neu" /><i style={{ flexGrow: Number(neg) }} className="neg" /></span></span>;
}
const dayList = (days) => days.map((x) => x.day);

function Kpi({ label, value, sub, tone, onClick }) {
  if (onClick) return <button type="button" className="ld-card ld-kpi ld-kpi-btn" onClick={onClick} title="See the posts behind this number"><div className="ld-kpi-label">{label}</div><div className={`ld-kpi-value ${tone || ''}`}>{value}</div><div className="ld-kpi-sub">{sub}</div></button>;
  return <div className="ld-card ld-kpi"><div className="ld-kpi-label">{label}</div><div className={`ld-kpi-value ${tone || ''}`}>{value}</div><div className="ld-kpi-sub">{sub}</div></div>;
}
// small line of a series, for the scoreboard
function Spark({ values, color }) {
  if (values.length < 2) return <span className="muted small">-</span>;
  const top = Math.max(1, ...values), w = 90, h = 24, pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / top) * (h - 2) - 1}`).join(' ');
  return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
// posts a day: grey area for all posts, one line for each compared person
export function Trend({ d, people, colors, spikes = [], pickSpike }) {
  const [at, setAt] = useState(null);
  const days = dayList(d.days), W = 760, H = 220, L = 36, B = 26, top = Math.max(1, ...d.days.map((x) => x.n));
  if (days.length < 2) return <p className="muted">The graph needs at least two days of posts.</p>;
  const X = (i) => L + (i / (days.length - 1)) * (W - L - 10), Y = (v) => H - B - (v / top) * (H - B - 10);
  const series = people.map((p, i) => ({ ...p, color: colors?.[i] || PEOPLE_COLORS[i % PEOPLE_COLORS.length], vals: days.map((dd) => Number(d.personDays.find((x) => x.day === dd && x.k === p.name)?.n || 0)) }));
  const area = `M${X(0)},${Y(0)} ${d.days.map((x, i) => `L${X(i)},${Y(x.n)}`).join(' ')} L${X(days.length - 1)},${Y(0)} Z`;
  const i = at ?? days.length - 1, cur = d.days[i];
  return <figure className="ld-trend">
    <figcaption><b>{day(cur.day)}</b>: {cur.n} posts{series.map((s) => <span key={s.name}> · <i style={{ background: s.color }} />{s.name} {s.vals[i]}</span>)}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Posts a day" onPointerLeave={() => setAt(null)}>
      {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - 10} y1={Y(top * f)} y2={Y(top * f)} className="ld-grid" /><text x={L - 6} y={Y(top * f) + 4} textAnchor="end" className="ld-axis">{Math.round(top * f)}</text></g>)}
      <path d={area} className="ld-area" />
      {series.map((s) => <polyline key={s.name} points={s.vals.map((v, k) => `${X(k)},${Y(v)}`).join(' ')} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" />)}
      <line x1={X(i)} x2={X(i)} y1={10} y2={H - B} className="ld-cross" />
      {days.map((dd, k) => <rect key={dd} x={X(k) - (W - L) / days.length / 2} y={0} width={(W - L) / days.length} height={H} fill="transparent" onPointerEnter={() => setAt(k)} />)}
      {spikes.map((sp, k) => { const j = days.indexOf(sp.day); if (j < 0) return null; const y = Math.max(12, Y(sp.n) - 16); return <g key={sp.day} className="ld-pin" role="button" tabIndex={0} aria-label={`Busy day ${k + 1}: ${sp.day}`} onClick={() => pickSpike?.(sp)} onKeyDown={(e) => e.key === 'Enter' && pickSpike?.(sp)} onPointerEnter={() => setAt(j)}><line x1={X(j)} x2={X(j)} y1={y + 9} y2={Y(sp.n)} /><circle cx={X(j)} cy={y} r="10" /><text x={X(j)} y={y + 4} textAnchor="middle">{k + 1}</text></g>; })}
      {days.map((dd, k) => (k === 0 || k === days.length - 1 || k % Math.ceil(days.length / 6) === 0) && <text key={dd} x={X(k)} y={H - 6} textAnchor="middle" className="ld-axis">{new Date(`${dd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</text>)}
    </svg>
    <p className="ld-legend"><span><i className="ld-area-key" />All posts</span>{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</p>
  </figure>;
}

/* ---------- parts of the dashboard ---------- */
function Kpis({ d, open }) {
  const risks = d.riskPosts?.length || 0, ch = d.before.n >= 20 ? pct(d.n, d.before.n) : null;
  return <div className="ld-kpis">
    <Kpi onClick={() => open({ filter: {}, title: `All ${n0(d.n)} posts`, about: "Every public post we collected in this period from news, YouTube, X, Facebook, Instagram and the other sources you switched on. Big voices first." })} label="Posts" value={n0(d.n)} sub={ch == null ? <span className="muted">too few posts before to compare</span> : <span className={ch >= 0 ? 'ld-up' : 'ld-down'}>{ch >= 0 ? '▲' : '▼'} {Math.abs(ch)}% vs before</span>} />
    <Kpi onClick={() => open({ filter: { sort: "reach" }, title: "Most seen posts", about: "Views add up the posts that show a view count (YouTube, Instagram reels, X). News sites do not share views." })} label="Views seen" value={d.reach ? short(d.reach) : '-'} sub={<span className="muted">on posts that show views</span>} />
    <div className="ld-card ld-kpi"><div className="ld-kpi-label">Positive or negative</div><div className="ld-kpi-value"><button type="button" className="ld-num ld-up" onClick={() => open({ filter: { sentiment: 'positive' }, title: 'Positive posts', about: 'Posts the AI read as positive about the watchlist or a person in it. Open a post to correct it.' })}>{share(d.pos, d.read)}%</button> <span className="ld-slash">/</span> <button type="button" className="ld-num ld-down" onClick={() => open({ filter: { sentiment: 'negative' }, title: 'Negative posts', about: 'Posts the AI read as negative. Criticism is negative; it is not a risk unless it states something false.' })}>{share(d.neg, d.read)}%</button></div><div className="ld-kpi-sub"><span className="muted">click a number for its posts; the rest are plain news or neutral</span></div></div>
    <Kpi onClick={() => open({ filter: { voice: "big" }, title: "Big voices", about: "News, and accounts or posts that many people see: 10K+ followers, 5K+ views, 100+ likes or 20+ comments." })} label="Big voices" value={n0(d.big?.n)} sub={<span className="muted">{share(d.big?.n, d.n)}% of posts: {share(d.big?.pos, d.big?.read)}% positive, {share(d.big?.neg, d.big?.read)}% negative</span>} />
    <Kpi onClick={() => open({ filter: { risk: "1" }, title: "Possible risks", about: "Posts the AI thinks may be misleading, a scam, a call for protest or a reputation risk. A person should check each one and mark it Real risk or Not a risk." })} label="Risks to check" value={n0(risks)} tone={risks ? 'bad' : ''} sub={<span className={risks ? 'ld-down' : 'muted'}>{risks ? 'misleading or harmful, not checked' : 'nothing open'}</span>} />
  </div>;
}
function Platforms({ d, open }) {
  const all = d.platforms.reduce((a, x) => a + Number(x.n), 0);
  return <div className="ld-plats">{d.platforms.map((p) => { const c = PLATS[p.k] || { label: p.name, color: '#555' };
    return <button key={p.k} type="button" className="ld-card ld-plat" style={{ '--c': c.color }} onClick={() => open({ filter: { source: p.k }, title: `${c.label}: ${n0(p.n)} posts`, about: `Posts from ${c.label} in this period, big voices first.` })}>
      <b>{c.label}</b><span className="ld-plat-n">{n0(p.n)}</span><span className="muted small">posts{p.reach ? `, ${short(Number(p.reach))} views` : ''}{p.likes ? `, ${short(Number(p.likes))} likes` : ''}</span>
      <span className="ld-mood"><i style={{ flexGrow: Number(p.pos) }} className="pos" /><i style={{ flexGrow: Math.max(0, Number(p.read) - Number(p.pos) - Number(p.neg)) }} className="neu" /><i style={{ flexGrow: Number(p.neg) }} className="neg" /></span>
      <span className="muted small">{share(Number(p.pos), Number(p.read))}% positive, {share(Number(p.neg), Number(p.read))}% negative. {share(Number(p.n), all)}% of all posts</span></button>; })}</div>;
}
function Scoreboard({ d, open, openPerson }) {
  const days = dayList(d.days), top = Math.max(1, ...d.people.map((p) => p.n));
  return <section className="ld-card ld-pad"><div className="ld-row"><b>People and parties</b><span className="muted small">Click a name for its own page.</span></div>
    <div className="ld-table"><table className="table"><thead><tr><th>Name</th><th>Share of talk</th><th className="n">Posts</th><th>Big voices <span className="ld-key"><i className="ld-up">positive</i> / <i className="ld-down">negative</i></span></th><th>Everyone <span className="ld-key"><i className="ld-up">positive</i> / <i className="ld-down">negative</i></span></th><th className="n">Negative, change</th><th>Last days</th></tr></thead>
      <tbody>{d.people.map((p, i) => <tr key={p.name} className="ld-click" onClick={() => openPerson(p.name)}>
        <td><span className="ld-name"><i style={{ background: PEOPLE_COLORS[i % PEOPLE_COLORS.length] }} /><b>{p.name}</b></span></td>
        <td><span className="lx-bar"><span style={{ width: `${(p.n / top) * 100}%`, background: PEOPLE_COLORS[i % PEOPLE_COLORS.length] }} /></span> {p.share}%</td>
        <td className="n"><button type="button" className="ld-num" onClick={(e) => { e.stopPropagation(); open({ filter: { person: p.name }, title: `Posts about ${p.name}`, about: `Every post the AI found talking about ${p.name}, big voices first.` }); }}>{p.n}</button><div className="small muted">{p.pos} good, {p.neg} bad</div></td>
        <td>{p.bigN >= 2 ? <PosNeg pos={p.bigPos} neg={p.bigNeg} read={p.bigN} big /> : <span className="small muted">too few</span>}</td>
        <td>{p.n >= 3 ? <PosNeg pos={p.pos} neg={p.neg} read={p.n} /> : <span className="small muted">too few</span>}</td>
        <td className="n">{p.wasN >= 3 && p.n >= 3 ? (() => { const now = share(p.neg, p.n), was = share(p.wasNeg, p.wasN); return <span className={now <= was ? 'ld-up' : 'ld-down'}>{now > was ? '▲' : '▼'} {Math.abs(now - was)} points</span>; })() : <span className="muted">-</span>}</td>
        <td><Spark values={days.map((dd) => Number(d.personDays.find((x) => x.day === dd && x.k === p.name)?.n || 0))} color={PEOPLE_COLORS[i % PEOPLE_COLORS.length]} /></td>
      </tr>)}</tbody></table></div></section>;
}
export function PostRow({ p }) {
  const text = p.english || [p.title, p.body].filter(Boolean).join(' ');
  return <div className="ld-post"><div className="ld-post-top"><From p={p} /><Feel p={p} /></div>
    <p>{text.length > 160 ? `${text.slice(0, 160)}…` : text}</p><div className="ld-post-foot"><span className="small muted">{[stat(p), day(Number(p.at))].filter(Boolean).join(', ')}</span><OpenAt p={p} /></div></div>;
}
function Attention({ d, open }) {
  const items = [];
  for (const p of d.riskPosts || []) items.push({ k: `r${p.id}`, bad: true, label: `Possible ${p.risk}`, p });
  for (const p of d.hotNegative || []) if (!items.some((x) => x.p?.id === p.id)) items.push({ k: `n${p.id}`, bad: false, label: 'Negative post from a big voice', p });
  for (const c of (d.copies || []).slice(0, 2)) items.push({ k: `c${c.same_key}`, bad: false, label: `${c.accounts} accounts posted the same text`, text: c.sample });
  for (const p of d.people.filter((x) => x.n >= 5 && share(x.neg, x.n) >= 50)) items.push({ k: `p${p.name}`, bad: true, label: `${p.name}: ${share(p.neg, p.n)}% of posts are negative`, text: `${p.neg} of ${p.n} posts about ${p.name} are negative.` });
  items.sort((a, b) => (b.p ? isBig(b.p) : 1) - (a.p ? isBig(a.p) : 1));
  return <section className="ld-card ld-pad"><div className="ld-row"><b>Needs attention</b>{d.riskPosts?.length > 0 && <button type="button" className="btn btn-sm" onClick={() => open({ filter: { risk: '1' }, title: 'Possible risks', about: 'Big voices first, then small accounts. A person should check each one.' })}>All risks</button>}</div>
    {!items.length ? <p className="muted small">Nothing needs a look right now.</p> : items.slice(0, 6).map((x) => <div key={x.k} className={`ld-attn ${x.bad ? 'bad' : 'warn'}`}><b>{x.label}{x.p && !isBig(x.p) ? <span className="pc-size"> Small account</span> : ''}</b>{x.p ? <PostRow p={x.p} /> : <p className="small">{x.text}</p>}</div>)}</section>;
}
function Accounts({ rows }) {
  return <section className="ld-card ld-pad"><div className="ld-row"><b>Biggest accounts talking</b><span className="muted small">By followers, views and likes</span></div>
    {!rows.length ? <p className="muted small">No account names yet.</p> : <div className="ld-table"><table className="table"><thead><tr><th>Account</th><th className="n">Followers</th><th className="n">Posts</th><th className="n">Views</th><th>Feeling</th><th /></tr></thead>
      <tbody>{rows.map((v) => { const c = PLATS[v.source] || {}; return <tr key={v.k + v.source}><td><span className="ld-name"><i style={{ background: c.color }} /><span><b>{v.k}</b><div className="small muted">{c.label || v.source}</div></span></span></td>
        <td className="n">{v.followers == null ? '-' : short(Number(v.followers))}</td><td className="n">{v.n}</td><td className="n">{v.reach == null ? '-' : short(Number(v.reach))}</td>
        <td><span className="small"><span className="ld-up">{v.pos} good</span>, <span className="ld-down">{v.neg} bad</span></span></td><td>{v.url && <a className="btn btn-sm" href={linkOf(v.url)} target="_blank" rel="noreferrer">Open</a>}</td></tr>; })}</tbody></table></div>}</section>;
}

/* ---------- a short summary in words, used on the page and in Present ---------- */
export function summaryLines(d, days) {
  const change = d.before.n >= 20 ? pct(d.n, d.before.n) : null, ppl = d.people.filter((x) => x.n > 0), talk = [...ppl].sort((a, b) => b.n - a.n)[0];
  const ranked = ppl.filter((x) => x.n >= 3).sort((a, b) => b.neg / b.n - a.neg / a.n), ranked2 = ppl.filter((x) => x.n >= 3).sort((a, b) => b.pos / b.n - a.pos / a.n), top = d.platforms[0];
  return [
    `${n0(d.n)} posts in ${PERIOD[days] || 'this period'}${change != null ? `, ${change >= 0 ? `${change}% more` : `${-change}% fewer`} than the period before` : ''}.`,
    `${share(d.pos, d.read)}% of posts are positive and ${share(d.neg, d.read)}% negative. The rest are plain news or neutral.`,
    talk && `${talk.name} gets the most talk (${talk.share}%).${ranked.length > 1 ? ` Most negative: ${ranked[0].name} (${share(ranked[0].neg, ranked[0].n)}% negative). Most positive: ${ranked2[0].name} (${share(ranked2[0].pos, ranked2[0].n)}% positive).` : ''}`,
    top && `Most posts are on ${PLATS[top.k]?.label || top.name}. ${n0(d.big?.n)} come from big voices.`,
    d.stories[0] && `Main story: ${d.stories[0].k}.`,
  ].filter(Boolean);
}

export default function Dash({ d, w, days, see, open, openPerson, base }) {
  const { b } = useBrief(base, w.id, days), spikeOpen = (sp) => open({ filter: {}, period: `from=${sp.day}&to=${sp.day}`, title: `Posts on ${day(sp.day)}`, about: `${sp.n} posts, ${sp.times} times a usual day. Big voices first.` });
  return <div className="ld-stack">
    <Kpis d={d} open={open} />
    <Brief base={base} w={w} d={d} days={days} />
    <Platforms d={d} open={open} />
    {d.people.length > 0 && <Scoreboard d={d} open={open} openPerson={openPerson} />}
    <section className="ld-card ld-pad"><div className="ld-row"><b>Posts a day</b><span className="muted small">{d.spikes?.length ? 'Numbered pins mark busy days. Click one for its posts.' : "Move over the graph for a day's numbers"}</span></div><Trend d={d} people={d.people.filter((p) => p.n > 0)} spikes={d.spikes} pickSpike={spikeOpen} /><BusyDays d={d} ai={b?.spikes} open={open} /></section>
    <section className="ld-card ld-pad vz-map-card"><div className="ld-row"><b>Where in India</b><span className="muted small">States named in posts. One tile for each state, so small states show too.</span></div><IndiaMap rows={d.states} pick={(k) => open({ filter: { state: k }, title: `Posts naming ${k}`, about: 'Posts that name this state or a city in it.' })} /></section>
    <div className="ld-two">
      <section className="ld-card ld-pad"><div className="ld-row"><b>Top 5 posts</b><button type="button" className="btn btn-sm" onClick={() => open({ filter: { voice: 'big' }, title: 'Big voices', about: 'News, and accounts or posts that many people see.' })}>All big voices</button></div>{d.topReach.length ? d.topReach.map((p) => <PostRow key={p.id} p={p} />) : <p className="muted small">No posts yet.</p>}</section>
      <Attention d={d} open={open} />
    </div>
    <Accounts rows={d.voices} />
    <section className="ld-card ld-pad"><b>Languages</b><Bars rows={d.langs} pick={(k) => open({ filter: { lang: k }, title: `Posts in ${k}`, about: 'Language read by AI.' })} /></section>
  </div>;
}

/* ---------- one person or party ---------- */
export function PersonPage({ w, base, period, name, back, d }) {
  const { d: x, err } = useData(`${base}/listen/watch/${w.id}/person?${period}&name=${encodeURIComponent(name)}`);
  const p = d.people.find((y) => y.name === name) || {}, i = d.people.findIndex((y) => y.name === name), color = PEOPLE_COLORS[Math.max(0, i) % PEOPLE_COLORS.length];
  if (!x) return <Wait err={err} />;
  const fake = { days: x.days.map((y) => ({ ...y, n: Number(y.n) })), personDays: x.days.map((y) => ({ day: y.day, k: `${name} negative`, n: Number(y.neg) })).concat(x.days.map((y) => ({ day: y.day, k: `${name} positive`, n: Number(y.pos) }))) };
  return <div className="ld-stack">
    <div className="ld-card ld-head" style={{ '--c': color }}><div><button type="button" className="btn btn-sm" onClick={back}>Back to all</button><h2>{name}</h2><p className="muted small">{w.name}</p></div>
      <div className="ld-head-nums"><div><span>Posts</span><b>{n0(p.n)}</b></div><div><span>Share of talk</span><b>{p.share}%</b></div><div><span>Positive</span><b className="ld-up">{share(p.pos, p.n)}%</b></div><div><span>Negative</span><b className="ld-down">{share(p.neg, p.n)}%</b></div></div></div>
    <section className="ld-card ld-pad"><b>Good and bad posts a day</b><Trend d={fake} people={[{ name: `${name} positive`, n: 1 }, { name: `${name} negative`, n: 1 }]} /></section>
    <div className="ld-two">
      <section className="ld-card ld-pad"><b className="ld-up">Most seen positive posts</b>{x.best.length ? x.best.map((q) => <PostRow key={q.id} p={q} />) : <p className="muted small">None in this period.</p>}</section>
      <section className="ld-card ld-pad"><b className="ld-down">Most seen negative posts</b>{x.worst.length ? x.worst.map((q) => <PostRow key={q.id} p={q} />) : <p className="muted small">None in this period.</p>}</section>
    </div>
    <Accounts rows={x.voices.map((v) => ({ ...v, url: null }))} />
    <div className="ld-two">
      <section className="ld-card ld-pad"><b>Where it is said</b><Bars rows={x.platforms.map((y) => ({ ...y, k: PLATS[y.k]?.label || y.k }))} note={(r) => `${share(r.neg, r.n)}% negative`} /></section>
      <section className="ld-card ld-pad"><b>States named</b><Bars rows={x.states} note={(r) => `${share(r.neg, r.n)}% negative`} /></section>
    </div>
  </div>;
}

/* ---------- Present: full screen, one part at a time, for meetings. Print gives a PDF. ---------- */
export function Present({ d, w, days, close }) {
  const slides = useMemo(() => [
    ['Summary', <><div className="ps-kpis">{[['Posts', n0(d.n)], ['Positive', `${share(d.pos, d.read)}%`], ['Negative', `${share(d.neg, d.read)}%`], ['Big voices', n0(d.big?.n)], ['Views seen', d.reach ? short(d.reach) : '-']].map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div><ul className="ps-lines">{summaryLines(d, days).map((l) => <li key={l}>{l}</li>)}</ul></>],
    ...(d.people.length ? [['People and parties', <div className="ps-board">{[...d.people].sort((a, b) => b.n - a.n).map((p) => { const i = d.people.indexOf(p); return <div key={p.name} className="ps-person"><i style={{ background: PEOPLE_COLORS[i % PEOPLE_COLORS.length] }} /><b>{p.name}</b><span className="ps-bar"><span style={{ width: `${p.share}%`, background: PEOPLE_COLORS[i % PEOPLE_COLORS.length] }} /></span><span>{p.share}% of talk</span><span className="ps-score"><span className="good">{share(p.pos, p.n)}%</span> / <span className="bad">{share(p.neg, p.n)}%</span></span></div>; })}<p className="ps-note">Green: % of posts positive about them. Red: % negative.</p></div>]] : []),
    ['Where people talk', <div className="ps-plats">{d.platforms.map((p) => <div key={p.k} style={{ '--c': PLATS[p.k]?.color || '#555' }}><b>{PLATS[p.k]?.label || p.name}</b><span>{n0(p.n)}</span><small>posts: {share(Number(p.pos), Number(p.read))}% positive, {share(Number(p.neg), Number(p.read))}% negative</small></div>)}</div>],
    ...(d.states.length ? [['Where in India', <IndiaMap rows={d.states} dark />]] : []),
    ...(d.stories.length ? [['Stories people tell', <StoryMap stories={d.stories.slice(0, 14)} dark W={1000} H={420} />]] : []),
    ['What big voices say', <div className="ps-posts">{(d.top.length ? d.top : d.topReach).slice(0, 4).map((p) => <div key={p.id}><From p={p} /><p>{(p.english || [p.title, p.body].filter(Boolean).join(' ')).slice(0, 200)}</p><small>{stat(p)}</small></div>)}</div>],
    ['Needs attention', <div className="ps-posts">{[...(d.riskPosts || []), ...(d.hotNegative || [])].slice(0, 4).map((p) => <div key={p.id} className="ps-bad"><From p={p} /><p>{(p.english || [p.title, p.body].filter(Boolean).join(' ')).slice(0, 200)}</p><small>{p.risk ? `Possible ${p.risk}` : 'Negative, big voice'}</small></div>)}{!(d.riskPosts?.length || d.hotNegative?.length) && <p className="ps-note">Nothing needs a look in this period.</p>}</div>],
  ], [d]);
  const [i, setI] = useState(0);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' || e.key === ' ') setI((x) => Math.min(slides.length - 1, x + 1)); if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1)); };
    window.addEventListener('keydown', k); document.body.classList.add('ps-on');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('ps-on'); };
  }, [slides.length]);
  return createPortal(<div className="ps" role="dialog" aria-modal="true" aria-label={`Present ${w.name}`}>
    <div className="ps-bar-top"><span>{w.name}, {PERIOD[days] || 'chosen dates'}</span><span>{i + 1} / {slides.length}</span><span className="ps-acts"><button type="button" onClick={() => window.print()}>Save as PDF</button><button type="button" onClick={close}>Close</button></span></div>
    {slides.map(([t, body], k) => <section key={t} className={`ps-slide${k === i ? ' on' : ''}`}><h2>{t}</h2>{body}<footer>OnO Intelligence. Public posts from news, YouTube, X, Facebook and Instagram. Feelings are read by AI.</footer></section>)}
    <div className="ps-nav"><button type="button" disabled={!i} onClick={() => setI(i - 1)} aria-label="Previous">‹</button>{slides.map(([t], k) => <button key={t} type="button" className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={t} />)}<button type="button" disabled={i === slides.length - 1} onClick={() => setI(i + 1)} aria-label="Next">›</button></div>
  </div>, portalRoot());
}

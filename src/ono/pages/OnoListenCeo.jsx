// Listening "CEO report": one page that reads top to bottom like a short note to the boss.
// Verdict and headline first, then four numbers with what they mean, mood now vs before, how talk moved,
// the stories, where, who, what needs a look, and what to do. Same numbers as the dashboard; printable.
import { useEffect, useRef, useState } from 'react';
import { n0, short, day, share, PERIOD, linkOf, stat } from './OnoListen.jsx';
import { PLATS, summaryLines } from './OnoListenDash.jsx';
import { IndiaMap, useBrief } from './OnoListenViz.jsx';
import { isBig } from './OnoListenParts.jsx';

const delta = (now, was) => (was >= 20 ? Math.round((now / was - 1) * 100) : null);
const textOf = (p) => p.english || [p.title, p.body].filter(Boolean).join(' ');
const cut = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);

function verdictOf(d) {
  const neg = share(d.neg, d.read), negWas = d.before.read >= 20 ? share(d.before.neg, d.before.read) : null;
  const risks = (d.riskPosts || []).length, bigRisk = (d.riskPosts || []).some(isBig), ch = delta(d.n, d.before.n);
  if (bigRisk || neg >= 40 || (negWas != null && neg - negWas >= 10)) return { k: 'bad', label: 'Needs attention', why: bigRisk ? 'A big voice posted something that may be misleading or harmful.' : negWas != null && neg - negWas >= 10 ? `Negative talk rose from ${negWas}% to ${neg}%.` : `${neg}% of posts are negative.` };
  if (ch != null && ch >= 50) return { k: 'busy', label: 'Talk is rising', why: `${ch}% more posts than the period before.` };
  if (risks) return { k: 'warn', label: 'Mostly calm, a few to check', why: `${risks} post${risks === 1 ? '' : 's'} may be misleading. A person should check.` };
  return { k: 'good', label: 'Calm', why: 'No big risk and the mood is steady.' };
}

function headlineOf(d, w, days) {
  const ch = delta(d.n, d.before.n), neg = share(d.neg, d.read), pos = share(d.pos, d.read);
  const st = d.stories[0], negStory = [...d.stories].filter((s) => s.n >= 3).sort((a, b) => b.neg / b.n - a.neg / a.n)[0];
  const move = ch == null ? `${n0(d.n)} posts about ${w.name} in ${PERIOD[days] || 'this period'}` : `Talk about ${w.name} is ${ch >= 0 ? `up ${ch}%` : `down ${-ch}%`} in ${PERIOD[days] || 'this period'}`;
  const mood = pos >= neg ? `more people are positive (${pos}%) than negative (${neg}%)` : `more people are negative (${neg}%) than positive (${pos}%)`;
  const about = negStory && negStory.neg > 0 && neg > pos ? `, mostly about "${negStory.k}"` : st ? `. The main story is "${st.k}"` : '';
  return `${move}, and ${mood}${about}.`;
}

function Big({ label, value, means, ch, good, go }) {
  const tone = ch == null ? '' : (ch >= 0) === good ? 'up' : 'down';
  const Tag = go ? 'button' : 'div';
  return <Tag className="lc-big" {...(go ? { type: 'button', onClick: go, title: 'See these posts' } : {})}><span className="lc-big-l">{label}</span><span className="lc-big-v">{value}</span>
    {ch != null && <span className={`lc-chg ${tone}`}>{ch >= 0 ? '▲' : '▼'} {Math.abs(ch)}{typeof ch === 'number' && label === 'Negative' ? ' points' : '%'} vs before</span>}
    <span className="lc-big-m">{means}</span>{go && <span className="lc-go">See posts ›</span>}</Tag>;
}

function MoodBar({ label, pos, neg, read, go }) {
  const p = share(pos, read), n = share(neg, read), u = Math.max(0, 100 - p - n);
  return <div className="lc-mood"><span className="lc-mood-l">{label}</span>
    <span className="lc-mood-bar" role="img" aria-label={`${p}% positive, ${u}% neutral, ${n}% negative`}>
      {[['pos', p, 'positive', 'Positive'], ['neu', u, 'neutral', 'Neutral'], ['neg', n, 'negative', 'Negative']].map(([c, v, k, t]) => v > 0 && (go ? <button key={c} type="button" className={c} style={{ width: `${v}%` }} title={`${t}: see these posts`} onClick={() => go(k, t)}>{v >= 8 && `${v}%`}</button> : <i key={c} className={c} style={{ width: `${v}%` }}>{v >= 8 && `${v}%`}</i>))}
    </span><span className="lc-mood-r small muted">{n0(read)} read</span></div>;
}

function Stories({ d, open }) {
  const rows = d.stories.slice(0, 6), top = Math.max(1, ...rows.map((s) => Number(s.n)));
  if (!rows.length) return <p className="muted small">The AI has not grouped posts into stories yet.</p>;
  return <ol className="lc-stories">{rows.map((s) => {
    const n = Number(s.n), was = Number(s.was || 0), ch = was >= 3 ? Math.round((n / was - 1) * 100) : null, neg = share(s.neg, n), pos = share(s.pos, n);
    const tone = neg >= 40 ? 'neg' : pos >= 40 ? 'pos' : 'neu';
    return <li key={s.k}><button type="button" className="lc-st-btn" title="See the posts in this story" onClick={() => open({ filter: { story: s.k }, title: s.k, about: 'Posts the AI put in this story. Big voices first.' })}><div className="lc-st-top"><b>{s.k} <span className="lc-go">›</span></b><span className="lc-st-tags">{!was && <span className="lc-tag new">New</span>}{ch != null && ch !== 0 && <span className={`lc-tag ${ch > 0 ? 'rise' : ''}`}>{ch > 0 ? '▲' : '▼'} {Math.abs(ch)}%</span>}<span className={`lc-tag ${tone}`}>{tone === 'neg' ? `${neg}% negative` : tone === 'pos' ? `${pos}% positive` : 'mixed'}</span></span></div>
      <span className="lc-st-bar"><i className={tone} style={{ width: `${(n / top) * 100}%` }} /></span><span className="small muted">{n0(n)} posts, {share(n, d.n)}% of all talk</span></button></li>;
  })}</ol>;
}

// Posts a day as bars split by mood; the busiest day gets its reason written above it. Click a bar for that day's posts.
const dd = (k) => new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
function MoodDays({ d, pick }) {
  const [at, setAt] = useState(null);
  const rows = d.days.map((x) => { const n = Number(x.n), pos = Number(x.pos || 0), neg = Number(x.neg || 0); return { day: x.day, n, pos, neg, neu: Math.max(0, n - pos - neg) }; });
  if (!rows.length) return <p className="muted small">No posts yet.</p>;
  const spikes = new Map((d.spikes || []).map((s) => [s.day, s])), top = Math.max(1, ...rows.map((r) => r.n));
  const narrow = typeof window !== 'undefined' && window.innerWidth < 700, W = narrow ? 400 : 900, H = narrow ? 260 : 300, L = 8, R = 8, T = 64, B = 34, slot = (W - L - R) / rows.length, bw = Math.max(4, Math.min(64, slot * 0.62)), every = Math.ceil(rows.length / (narrow ? 4 : 10));
  const Y = (v) => ((H - T - B) * v) / top, base = H - B, avg = rows.reduce((a, r) => a + r.n, 0) / rows.length;
  const busiest = rows.reduce((a, r) => (r.n > a.n ? r : a), rows[0]), sp = spikes.get(busiest.day) || [...spikes.values()].sort((a, b) => b.n - a.n)[0];
  const cur = at == null ? null : rows[at];
  return <figure className="lc-days">
    <figcaption className="lc-days-cap">{cur ? <><b>{dd(cur.day)}</b>: {n0(cur.n)} posts · <span className="lc-c pos">{cur.pos} positive</span> · <span className="lc-c neg">{cur.neg} negative</span> · {cur.neu} neutral or not read yet</> : <span className="muted">Point at a bar for its numbers, click it to read that day's posts.</span>}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Posts a day, split by mood" onPointerLeave={() => setAt(null)}>
      <line x1={L} x2={W - R} y1={base - Y(avg)} y2={base - Y(avg)} className="lc-avg" />
      <text x={W - R} y={base - Y(avg) - 6} textAnchor="end" className="lc-avg-t">usual day: {Math.round(avg)}</text>
      {rows.map((r, i) => {
        const x = L + i * slot + (slot - bw) / 2, hot = spikes.has(r.day), dim = at != null && at !== i;
        let y = base; const seg = (v, cls) => { if (!v) return null; const h = Y(v); y -= h; return <rect key={cls} x={x} y={y + (y + h < base ? 1 : 0)} width={bw} height={Math.max(0, h - (y + h < base ? 1 : 0))} className={cls} rx={2} />; };
        return <g key={r.day} className={`lc-bar${hot ? ' hot' : ''}${dim ? ' dim' : ''}`} role="button" tabIndex={0} aria-label={`${dd(r.day)}: ${r.n} posts`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => pick(r)} onKeyDown={(e) => e.key === 'Enter' && pick(r)}>
          <rect x={L + i * slot} y={T - 10} width={slot} height={H - T - B + 10} fill="transparent" />
          {seg(r.pos, 'pos')}{seg(r.neu, 'neu')}{seg(r.neg, 'neg')}
          {(rows.length <= (narrow ? 7 : 14) || hot || r === busiest) && <text x={x + bw / 2} y={base - Y(r.n) - 7} textAnchor="middle" className="lc-bar-v">{short(r.n)}</text>}
          {(i % every === 0 || i === rows.length - 1 || hot) && <text x={x + bw / 2} y={H - 12} textAnchor="middle" className={`lc-bar-d${hot ? ' hot' : ''}`}>{dd(r.day)}</text>}
        </g>;
      })}
      {sp && !narrow && (() => { const i = rows.findIndex((r) => r.day === sp.day); if (i < 0) return null; const cx = L + i * slot + slot / 2, ty = Math.max(14, base - Y(rows[i].n) - 30), left = cx > W * 0.6;
        const t = `Busiest: ${sp.times}× a usual day${sp.story ? ` · "${sp.story.k.length > (narrow ? 16 : 34) ? `${sp.story.k.slice(0, narrow ? 16 : 34)}…` : sp.story.k}"` : ''}`;
        return <g className="lc-callout"><line x1={cx} x2={cx} y1={ty + 4} y2={base - Y(rows[i].n) - 22} /><text x={left ? cx - 8 : cx + 8} y={ty} textAnchor={left ? 'end' : 'start'}>{t}</text></g>; })()}
    </svg>
    <p className="lc-key small muted"><i className="pos" />Positive <i className="neu" />Neutral or not read yet <i className="neg" />Negative <span className="lc-avg-key" />Usual day</p>
  </figure>;
}

// The posts most people saw: what the boss should read first
const MOOD = { positive: ['pos', 'Positive'], negative: ['neg', 'Negative'], neutral: ['neu', 'Neutral'] };
function TopPosts({ rows, open }) {
  if (!rows.length) return <p className="muted small">No posts with views or likes yet.</p>;
  return <ol className="lc-top">{rows.map((p, i) => { const m = MOOD[p.sentiment]; return <li key={p.id}>
    <span className="lc-top-n">{i + 1}</span>
    <div className="lc-top-b"><div className="lc-top-who"><b>{p.author || 'A small account'}</b><span className="small muted">{[p.sourceName, day(Number(p.at)).split(',')[0]].filter(Boolean).join(' · ')}</span>{m && <span className={`lc-tag ${m[0]}`}>{m[1]}</span>}</div>
      <p>"{cut(textOf(p), 170)}"</p>
      <div className="lc-top-foot"><span className="small"><b>{stat(p) || 'No numbers shared'}</b></span>{p.url ? <a className="lc-open" href={linkOf(p.url)} target="_blank" rel="noreferrer">Open the post ↗</a> : <span className="small muted">No link: added by hand</span>}</div></div>
  </li>; })}</ol>;
}

// This period next to the one before, every main number in one table
function Compare({ d }) {
  const b = d.before || {}, has = Number(b.n) > 0;
  const rows = [
    ['Posts', d.n, b.n, true, 'n'], ['Views seen', d.reach, b.reach, true, 'n'],
    ['Positive', share(d.pos, d.read), Number(b.read) ? share(b.pos, b.read) : null, true, '%'], ['Negative', share(d.neg, d.read), Number(b.read) ? share(b.neg, b.read) : null, false, '%'],
    ['Posts from big voices', d.big?.n, b.big, true, 'n'], ['Possible risk posts', d.risks, b.risks, false, 'n'], ['Posts the AI read', d.read, b.read, true, 'n'],
  ];
  if (!has) return <p className="muted small">No posts in the period before, so nothing to compare yet.</p>;
  return <div className="lc-cmp"><table><thead><tr><th>Number</th><th className="n">This period</th><th className="n">Period before</th><th className="n">Change</th></tr></thead><tbody>
    {rows.map(([label, now, was, upGood, kind]) => { const N = now == null ? null : Number(now), W = was == null ? null : Number(was);
      const diff = N == null || W == null ? null : kind === '%' ? N - W : W ? Math.round((N / W - 1) * 100) : null, tone = diff == null || diff === 0 ? '' : (diff > 0) === upGood ? 'up' : 'down';
      const f = (v) => (v == null ? '-' : kind === '%' ? `${v}%` : short(v));
      return <tr key={label}><td>{label}</td><td className="n"><b>{f(N)}</b></td><td className="n muted">{f(W)}</td><td className={`n ${tone}`}>{diff == null ? '-' : diff === 0 ? 'same' : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)}${kind === '%' ? ' points' : '%'}`}</td></tr>; })}
  </tbody></table></div>;
}

// Topics going up and down against the period before
function Topics({ d, open }) {
  const rows = (d.topics || []).map((t) => { const n = Number(t.n), was = Number(t.was || 0); return { ...t, n, was, ch: was >= 3 ? Math.round((n / was - 1) * 100) : null, fresh: !was && n >= 3 }; });
  if (!rows.length) return <p className="muted small">The AI has not tagged topics yet.</p>;
  const up = rows.filter((t) => t.fresh || (t.ch != null && t.ch > 0)).sort((a, b) => (b.fresh ? 1e6 : b.ch) - (a.fresh ? 1e6 : a.ch)).slice(0, 4);
  const down = rows.filter((t) => t.ch != null && t.ch < 0).sort((a, b) => a.ch - b.ch).slice(0, 3);
  const go = (t) => open({ filter: { topic: t.k }, title: `Topic: ${t.k}`, about: 'Posts the AI tagged with this topic.' });
  const Row = ({ t }) => <li><button type="button" onClick={() => go(t)} title="See these posts"><span>{t.k}</span><span className="small muted">{n0(t.n)} posts</span><span className={`lc-tag ${t.fresh ? 'new' : t.ch > 0 ? 'rise' : 'fall'}`}>{t.fresh ? 'New' : `${t.ch > 0 ? '▲' : '▼'} ${Math.abs(t.ch)}%`}</span></button></li>;
  return <div className="lc-topics">
    {!up.length && !down.length ? <><p className="lc-lead">Topics are the same as before. The biggest:</p><ul className="lc-tlist">{rows.slice(0, 5).map((t) => <li key={t.k}><button type="button" onClick={() => go(t)}><span>{t.k}</span><span className="small muted">{n0(t.n)} posts</span></button></li>)}</ul></> : <>
      {up.length > 0 && <><h4 className="up">Going up</h4><ul className="lc-tlist">{up.map((t) => <Row key={t.k} t={t} />)}</ul></>}
      {down.length > 0 && <><h4 className="down">Going down</h4><ul className="lc-tlist">{down.map((t) => <Row key={t.k} t={t} />)}</ul></>}</>}
  </div>;
}

// Which language people talk in: what language to make content in
function Langs({ d, open }) {
  const rows = (d.langs || []).filter((x) => Number(x.n) > 0), tot = rows.reduce((a, x) => a + Number(x.n), 0);
  if (!rows.length) return <p className="muted small">The AI has not read languages yet.</p>;
  return <><p className="lc-lead">Most talk is in {rows[0].k} ({share(rows[0].n, tot)}%){rows[1] ? `, then ${rows[1].k} (${share(rows[1].n, tot)}%)` : ''}. Make content in these first.</p>
    <ul className="lc-langs">{rows.slice(0, 6).map((x) => <li key={x.k}><button type="button" title="See these posts" onClick={() => open({ filter: { lang: x.k }, title: `Posts in ${x.k}`, about: 'Language read by AI.' })}>
      <span className="lc-lang-k">{x.k}</span><span className="lc-st-bar"><i className="lang" style={{ width: `${share(x.n, tot)}%` }} /></span><b>{share(x.n, tot)}%</b></button></li>)}</ul></>;
}

function suggestionsOf(d, b) {
  if (b?.ideas?.length) return { list: b.ideas, ai: true };
  const out = [], neg = share(d.neg, d.read), negStory = [...d.stories].filter((s) => s.n >= 3).sort((a, x) => x.neg / x.n - a.neg / a.n)[0], plat = d.platforms[0], state = d.states[0];
  if (negStory && share(negStory.neg, negStory.n) >= 30) out.push(`Answer "${negStory.k}" with plain facts: ${share(negStory.neg, negStory.n)}% of its posts are negative.`);
  if ((d.riskPosts || []).length) out.push(`Check the ${d.riskPosts.length} possible risk post${d.riskPosts.length === 1 ? '' : 's'} today and mark each Real risk or Not a risk.`);
  if (plat) out.push(`Most talk is on ${PLATS[plat.k]?.label || plat.name}. Post and reply there first.`);
  if (state && Number(state.n) >= 5) out.push(`${state.k} talks the most. A local-language post for ${state.k} will reach the most people.`);
  if (neg < 20 && d.stories[0]) out.push(`The mood is good. Share the best posts on "${d.stories[0].k}" to keep it going.`);
  return { list: out.slice(0, 3), ai: false };
}

export default function CeoReport({ d, w, days, base, open }) {
  const root = useRef(null);
  // a section's bars grow once when it comes into view
  useEffect(() => {
    if (!root.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('lc-in'); io.unobserve(e.target); } }));
    root.current.querySelectorAll('.lc-sec').forEach((x) => io.observe(x));
    return () => io.disconnect();
  }, []);
  const { b, writing } = useBrief(base, w.id, days), aiShort = (b?.points || []).length > 0, shortLines = aiShort ? b.points : summaryLines(d, days);
  const errs = String(w.note || '').split(' | ').filter(Boolean), srcs = (d.sources || []).filter((x) => Number(x.n) > 0);
  const v = verdictOf(d), ch = delta(d.n, d.before.n), neg = share(d.neg, d.read), negWas = d.before.read >= 20 ? share(d.before.neg, d.before.read) : null;
  const goPlat = (x) => open({ filter: { source: x.k }, title: `${PLATS[x.k]?.label || x.name}: ${n0(x.n)} posts`, about: 'Every post from this platform. Big voices first.' });
  const plats = d.platforms.filter((x) => Number(x.n) > 0), pTot = plats.reduce((a, x) => a + Number(x.n), 0);
  const attn = [...(d.riskPosts || []).filter(isBig).map((p) => ({ p, why: `Possible ${p.risk}` })), ...(d.hotNegative || []).map((p) => ({ p, why: 'Negative post from a big voice' }))].filter((x, i, a) => a.findIndex((y) => y.p.id === x.p.id) === i).slice(0, 3);
  const small = (d.riskPosts || []).filter((p) => !isBig(p)).length, sug = suggestionsOf(d, b), period = PERIOD[days] || 'the chosen dates';
  const first = d.days[0]?.day, last = d.days[d.days.length - 1]?.day;
  return <article className="lc" ref={root}>
    <header className={`lc-cover ${v.k}`}>
      <div className="lc-cover-top"><span className="lc-eyebrow">{w.name} · CEO report</span><span className="lc-dates">{first && last ? `${day(first).split(',')[0]} to ${day(last).split(',')[0]}` : period}{' '}<button type="button" className="btn btn-sm lc-noprint lc-print" onClick={() => window.print()}>Print or save as PDF</button></span></div>
      <div className="lc-cover-t"><span className={`lc-verdict ${v.k}`}>{v.label}</span>
      <h2 className="lc-head">{b?.headline || headlineOf(d, w, days)}</h2>
      <p className="lc-why">{v.why}</p></div>
      <div className="lc-bigs">
        <Big label="Posts" value={n0(d.n)} ch={ch} good means="people talking about this" go={() => open({ filter: {}, title: `All ${n0(d.n)} posts`, about: 'Every post in this period. Big voices first.' })} />
        <Big label="Views seen" value={d.reach ? short(d.reach) : '-'} means="on posts that show views" go={() => open({ filter: { sort: 'reach' }, title: 'Most seen posts', about: 'Posts with the most views first.' })} />
        <Big label="Negative" value={`${neg}%`} ch={negWas == null ? null : neg - negWas} good={false} means={`of ${n0(d.read)} posts the AI read`} go={() => open({ filter: { sentiment: 'negative' }, title: 'Negative posts', about: 'Posts the AI read as negative. Open one to correct it.' })} />
        <Big label="Big voices" value={n0(d.big?.n)} means={`news and accounts with a big reach, ${share(d.big?.n, d.n)}% of posts`} go={() => open({ filter: { voice: 'big' }, title: 'Big voices', about: 'News, and accounts or posts that many people see.' })} />
      </div>
    </header>

    <div className={sug.list.length ? 'lc-row a' : 'lc-row one'}>
      <section className="lc-sec"><h3>In short</h3><ul className="lc-short">{shortLines.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="small muted">{aiShort ? 'Written by AI from the numbers and the top posts.' : writing ? 'The AI is writing a fuller summary. For now, worked out from the numbers.' : 'Worked out from the numbers. The AI summary comes here when the AI is on.'}</p></section>
    {sug.list.length > 0 && <section className="lc-sec lc-do"><h3>What we suggest</h3><ol>{sug.list.map((x) => <li key={x}>{x}</li>)}</ol>
      <p className="small muted">{sug.ai ? 'Written by AI from these numbers and posts. A person should decide.' : 'Worked out from the numbers above.'}</p></section>}
    </div>

    <section className="lc-sec"><h3>Needs attention</h3>
      {!attn.length && !small ? <p className="lc-lead">Nothing risky from big voices in this period.</p> : !attn.length ? <p className="lc-lead">No risk from big voices. Only small accounts, below.</p> : <div className="lc-attns">
        {attn.map(({ p, why }) => <div key={p.id} className="lc-attn"><span className="lc-tag neg">{why}</span><p>"{cut(textOf(p), 200)}"</p><span className="lc-attn-foot"><span className="small muted">{[p.author, p.sourceName, day(Number(p.at))].filter(Boolean).join(' · ')}</span>{p.url ? <a className="btn btn-sm" href={linkOf(p.url)} target="_blank" rel="noreferrer">Open the post ↗</a> : <span className="small muted">No link: added by hand</span>}</span></div>)}
      </div>}
      <div className="lc-attn-end">{small > 0 && <p className="small muted"><button type="button" className="lc-link" onClick={() => open({ filter: { risk: '1', voice: 'small' }, title: 'Possible risks from small accounts', about: 'Names hidden for privacy. A person should check each one.' })}>And {small} possible risk post{small === 1 ? '' : 's'} from small accounts (names hidden for privacy) ›</button></p>}<button type="button" className="btn btn-sm lc-noprint" onClick={() => open({ filter: { risk: '1' }, title: 'Possible risks', about: 'Big voices first. A person should check each one.' })}>See all risk posts</button></div></section>

    <div className="lc-row b">
    <section className="lc-sec"><h3>How the talk moved</h3>
      <p className="lc-lead">{(() => { const b = d.days.reduce((a, x) => (Number(x.n) > Number(a.n) ? x : a), d.days[0]), sp = (d.spikes || []).find((x) => x.day === b?.day);
        return !b ? 'No posts yet.' : sp ? `${dd(b.day)} was the busiest day: ${n0(b.n)} posts, ${sp.times} times a usual day.${sp.story ? ` Most were about "${sp.story.k}".` : ''}${sp.person ? ` ${sp.person.k} was named most.` : ''}` : `Talk stayed even. The busiest day was ${dd(b.day)} with ${n0(b.n)} posts.`; })()}</p>
      <MoodDays d={d} pick={(r) => open({ filter: {}, period: `from=${r.day}&to=${r.day}`, title: `Posts on ${dd(r.day)}`, about: `${r.n} posts. Big voices first.` })} />
      {d.spikes?.length > 1 && <ol className="lc-spikes">{d.spikes.map((sp) => <li key={sp.day}><button type="button" className="lc-link" onClick={() => open({ filter: {}, period: `from=${sp.day}&to=${sp.day}`, title: `Posts on ${dd(sp.day)}`, about: sp.why })}><b>{dd(sp.day)}</b> {sp.why} ›</button></li>)}</ol>}</section>
      <div className="lc-stack">
    <section className="lc-sec"><h3>How people feel</h3><p className="lc-lead">{negWas == null ? `${share(d.pos, d.read)}% positive, ${neg}% negative. Too few posts before to compare.` : neg > negWas ? `The mood got worse: negative went from ${negWas}% to ${neg}%.` : neg < negWas ? `The mood got better: negative went down from ${negWas}% to ${neg}%.` : `The mood is the same as before: ${neg}% negative.`}</p>
      <MoodBar label="Now" pos={d.pos} neg={d.neg} read={d.read} go={(k, t) => open({ filter: { sentiment: k }, title: `${t} posts`, about: `Posts the AI read as ${k}. Open one to correct it.` })} />{d.before.read >= 20 && <MoodBar label="Before" pos={d.before.pos} neg={d.before.neg} read={d.before.read} />}
      <p className="lc-key small muted"><i className="pos" />Positive <i className="neu" />Neutral or plain news <i className="neg" />Negative</p></section>
      {Number(d.before?.n) > 0 ? <section className="lc-sec"><h3>This period vs the one before</h3><Compare d={d} /></section> : <section className="lc-sec"><h3>This period vs the one before</h3><p className="lc-lead">This watchlist is new: there are no posts from the period before, so the comparison starts from the next period.</p></section>}
      </div>
    </div>

    <div className="lc-row c">
    <section className="lc-sec"><h3>What people talk about</h3><p className="lc-lead">The biggest stories, with how much each grew and how people feel about it.</p><Stories d={d} open={open} /></section>
      <div className="lc-stack">
      <section className="lc-sec"><h3>Topics going up and down</h3><Topics d={d} open={open} /></section>
      <section className="lc-sec"><h3>Language</h3><Langs d={d} open={open} /></section>
      </div>
    </div>

    <div className="lc-row">
      <section className="lc-sec"><h3>Where</h3>{d.states.length ? <><p className="lc-lead"><button type="button" className="lc-link" onClick={() => open({ filter: { state: d.states[0].k }, title: `Posts naming ${d.states[0].k}`, about: 'Posts that name this state or a city in it.' })}>{d.states[0].k} talks the most ({n0(d.states[0].n)} posts) ›</button></p><IndiaMap rows={d.states} compact pick={(k) => open({ filter: { state: k }, title: `Posts naming ${k}`, about: 'Posts that name this state or a city in it.' })} /></> : <p className="muted small">No state named in posts yet.</p>}</section>
      <section className="lc-sec"><h3>On which platform</h3>{plats.length ? <><p className="lc-lead"><button type="button" className="lc-link" onClick={() => goPlat(plats[0])}>{PLATS[plats[0].k]?.label || plats[0].name} has {share(plats[0].n, pTot)}% of the talk ›</button></p>
        <div className="lc-plat-bar">{plats.map((x) => <button type="button" key={x.k} title={`${PLATS[x.k]?.label || x.name}: ${x.n} posts. Click to see them.`} aria-label={`${PLATS[x.k]?.label || x.name} posts`} onClick={() => goPlat(x)} style={{ width: `${(x.n / pTot) * 100}%`, background: PLATS[x.k]?.color || '#8a958f' }} />)}</div>
        <ul className="lc-plats">{plats.slice(0, 8).map((x) => <li key={x.k}><button type="button" onClick={() => goPlat(x)} title="See these posts"><i style={{ background: PLATS[x.k]?.color || '#8a958f' }} /><span>{PLATS[x.k]?.label || x.name}</span><b>{share(x.n, pTot)}%</b></button></li>)}</ul></> : <p className="muted small">No posts yet.</p>}
        {d.voices?.length > 0 && <><h4>Loudest big voices</h4><ul className="lc-voices">{d.voices.slice(0, 5).map((x) => <li key={x.k + x.source}><button type="button" title="See this account's posts" onClick={() => open({ filter: { source: x.source, q: x.k }, title: `Posts by ${x.k}`, about: `${PLATS[x.source]?.label || x.source}. Posts by this account, and any that name it.` })}><span><b>{x.k}</b> <span className="small muted">{PLATS[x.source]?.label || x.source}</span></span><span className="small">{x.followers ? `${short(Number(x.followers))} followers` : `${x.n} post${Number(x.n) === 1 ? "" : "s"}`} ›</span></button>{x.url && <a className="lc-open" href={linkOf(x.url)} target="_blank" rel="noreferrer" title="Open on the platform">Open ↗</a>}</li>)}</ul></>}</section>
    </div>

    <div className="lc-row">
    <section className="lc-sec"><h3>Top posts</h3><p className="lc-lead">The posts most people saw in {period}.</p><TopPosts rows={(d.topReach || []).slice(0, 5)} open={open} />
      <button type="button" className="btn btn-sm lc-noprint" onClick={() => open({ filter: { sort: 'reach' }, title: 'Most seen posts', about: 'Posts with the most views, likes and comments first.' })}>See all, most seen first</button></section>
      <section className="lc-sec"><h3>Top news headlines</h3>{(d.news || []).length ? <><p className="lc-lead">What news sites wrote. Risky and negative ones first.</p><ul className="lc-news">{d.news.slice(0, 5).map((p) => { const m = MOOD[p.sentiment]; return <li key={p.id}>
          <a href={p.url ? linkOf(p.url) : undefined} target="_blank" rel="noreferrer" className="lc-news-t">{cut(p.title || textOf(p), 140)}{p.url && ' ↗'}</a>
          <span className="lc-news-m small muted">{[p.author, day(Number(p.at)).split(',')[0]].filter(Boolean).join(' · ')}{m && <span className={`lc-tag ${m[0]}`}>{m[1]}</span>}{p.risk && <span className="lc-tag neg">Possible {p.risk}</span>}</span></li>; })}</ul>
        <button type="button" className="btn btn-sm lc-noprint" onClick={() => open({ filter: { source: 'news' }, title: 'All news', about: 'Every news story in this period.' })}>See all news</button></> : <p className="muted small">No news stories in this period.</p>}</section>
    </div>

      <section className={`lc-sec${(d.copies || []).length ? '' : ' lc-calm'}`}><h3>Same text, many accounts</h3>{(d.copies || []).length ? <>
        <p className="lc-lead">{d.copies.length} text{d.copies.length === 1 ? ' was' : 's were'} posted by 3 or more accounts{(d.links || []).length ? `, and ${d.links.length} pair${d.links.length === 1 ? '' : 's'} of accounts posted together more than once` : ''}. This can be an organised push. A sign, not a proof.</p>
        {d.copies.slice(0, 3).map((c) => <button type="button" key={c.same_key || c.sample} className="lc-copy" title="See these posts" onClick={() => open({ filter: { q: String(c.sample || '').slice(0, 50) }, title: `${c.accounts} accounts posted the same text`, about: 'Posts with this text. Small accounts are not named.' })}>
          <p>"{cut(String(c.sample || ''), 150)}"</p><span className="small muted">{c.accounts} accounts, {c.n} posts within {c.hours} hours{c.who ? `. Named: ${c.who}` : ''}{c.small ? `. ${c.small} small account${c.small === 1 ? '' : 's'}, names hidden` : ''} ›</span></button>)}</> : <p className="lc-lead">No sign of an organised push: no text was posted by 3 or more accounts.</p>}</section>

    <section className="lc-trust"><b>How much to trust this report:</b> data came from {srcs.length} source{srcs.length === 1 ? '' : 's'} ({srcs.map((x) => x.k).join(', ')}){errs.length ? `; ${errs.length} had a problem on the last check (${errs.map((e) => e.split(':')[0]).join(', ')})` : ', all working on the last check'}. The AI read {n0(d.read)} of {n0(d.n)} posts ({share(d.read, d.n)}%); mood and topics come from those. {d.risks > 0 ? 'Risk labels are AI guesses until a person checks them.' : ''}</section>
    <footer className="lc-foot small muted">OnO Intelligence. Read by AI from public posts; ordinary people are counted, not named. Made {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.</footer>
  </article>;
}

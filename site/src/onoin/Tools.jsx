// OnO Intelligence tabs: Smart search, My lists, Compare.
// Lists and the compare choice stay in this browser: the portal has no brand login yet.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { FMCG_ALSO } from '../onoin-tax.js';
import { parseBrief } from './parse.js';
import { activeKeys, call, chipText, fmt, inr, partsOf, pct, useLoad, OI, oi } from './data.js';
import { BriefBox, CompareButton, Face, Icon, SaveText, ScoreRing, Trouble, Who, briefPath, lastBrief, toQuery, useOi } from './ui.jsx';

export const LISTS_KEY = 'onoin_lists', COMPARE_KEY = 'onoin_compare';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const ids = (a, max) => (Array.isArray(a) ? [...new Set(a.filter(Number.isInteger))].slice(0, max) : []);
export const loadCompare = () => ids(read(COMPARE_KEY), 3);
export function loadLists() {
  const s = read(LISTS_KEY), all = (Array.isArray(s?.all) ? s.all : []).filter((l) => l?.id && l.name).slice(0, 30).map((l) => ({ id: String(l.id), name: String(l.name).slice(0, 60), ids: ids(l.ids, 50) }));
  if (!all.length) all.push({ id: 'first', name: 'My shortlist', ids: ids(read('onoin_shortlist'), 50) }); // the single shortlist from before
  return { active: all.some((l) => l.id === s?.active) ? s.active : all[0].id, all };
}
const plural = (n, w = 'creator') => `${n.toLocaleString('en-IN')} ${w}${n === 1 ? '' : 's'}`;

/* ---------- smart search: a brief in, a ranked shortlist with reasons out ---------- */
const TRY = ['Find 50 Hindi finance creators with 100K+ followers and budget under ₹75K', 'Stock market creators with 1 lakh+ followers', 'Beauty creators in Mumbai under ₹40K', 'Education creators, 50K+ views, engagement above 3%'];
const authOf = (c) => partsOf(c).find((p) => p.key === 'authenticity')?.value;
// The creator's own number for one condition of the brief. Null: nothing to add to the condition itself.
const fact = (k, c) => ({
  category: c.category, sub: c.subcategory, gender: c.gender && (c.gender === 'f' ? 'Female creator' : 'Male creator'), language: c.language && `Speaks ${c.language}`, city: c.city && `Based in ${c.city}`, fmin: `${fmt(c.followers)} followers`, fmax: `${fmt(c.followers)} followers`,
  views: c.medianViews != null && `${fmt(c.medianViews)} typical views`, er: c.engagement != null && `${pct(c.engagement)} engagement`, auth: authOf(c) != null && `Audience check ${authOf(c)}`, rate: c.rate && `About ${inr(c.rate)} a post`,
}[k] || null);
const lacks = (k, v, c) => ({
  gender: c.gender ? `${c.gender === 'f' ? 'Female' : 'Male'} creator, not ${v === 'f' ? 'female' : 'male'}` : 'Gender not known yet',
  city: `${c.city ? `Based in ${c.city}` : 'City not known'}, not ${v}`, language: `${c.language ? `Speaks ${c.language}` : 'Language not known'}, not ${v}`, category: `${c.category}, not ${v}`, sub: `Not marked as ${v}`, women: `${v}% women not confirmed`,
  fmin: `${fmt(c.followers)} followers, below ${fmt(+v)}`, fmax: `${fmt(c.followers)} followers, above ${fmt(+v)}`, views: `${fmt(c.medianViews)} typical views, below ${fmt(+v)}`, er: c.engagement == null ? 'Likes hidden' : `${pct(c.engagement)} engagement, below ${v}%`,
  auth: authOf(c) == null ? 'Audience not checked yet' : `Audience check ${authOf(c)}, below ${v}`, rate: c.rate ? `About ${inr(c.rate)}, above ${inr(+v)}` : 'No rate estimate yet', tier: `Tier ${v} city not confirmed`, age: `Audience age ${v} not confirmed`,
}[k] || `Does not match ${chipText(k, v)}`);
// Does this creator miss the condition? Women share and city size are not on the card, so they count as not confirmed.
const misses = (k, v, c) => ({ gender: c.gender !== v, category: v === 'FMCG' ? !FMCG_ALSO.includes(c.category) : c.category !== v, sub: c.subcategory !== v, language: !(c.language === v || (v === 'Hindi' && c.language === 'Hinglish')), city: c.city !== v, fmin: !(c.followers >= +v), fmax: !(c.followers <= +v), views: !(c.medianViews >= +v), er: !(c.engagement != null && c.engagement >= +v), auth: !(authOf(c) >= +v), rate: !(c.rate && c.rate <= +v), women: true, tier: true, age: true }[k] ?? false);
async function findFor(f, keys, signal) {
  const ask = (drop, limit) => call(`/search?${toQuery({ ...f, count: '', sort: '', ...(drop ? { [drop]: '' } : {}) })}&limit=${limit}`, { signal });
  const want = Math.min(Number(f.count) || 12, 60), exact = await ask('', want), have = new Set(exact.creators.map((c) => c.id)), close = [];
  if (exact.total < Math.min(want, 12)) {
    // one condition short: take turns between the conditions, so the list does not fill up with one kind of miss
    // the category always stays: a gaming creator is no close match for a finance brief
    const near = await Promise.all((exact.loosen || []).filter((x) => x.key !== 'category').map(async ({ key }) => ({ key, list: (await ask(key, 24)).creators })));
    for (let i = 0; i < 24 && close.length < 12; i++) for (const n of near) { const c = n.list[i]; if (c && close.length < 12 && !have.has(c.id)) { have.add(c.id); close.push({ c, miss: [n.key] }); } }
    // everybody misses two or more: show the category (or the city) and say all that is missing
    const base = f.category ? { category: f.category } : f.city ? { city: f.city } : null;
    if (!exact.total && !close.length && base && keys.length > 1) for (const sort of ['score', 'rate']) {
      const more = (await call(`/search?${toQuery({ ...base, sort })}&limit=60`, { signal })).creators;
      for (const c of more) if (!have.has(c.id)) { have.add(c.id); close.push({ c, miss: keys.filter((k) => !(k in base) && misses(k, f[k], c)) }); }
    }
    close.sort((a, b) => a.miss.length - b.miss.length).splice(12);
  }
  return { total: exact.total, want, exact: exact.creators.map((c) => ({ c })), close, keys, f, topicN: exact.topicN };
}
function FitRow({ c, miss = [], rank, f, keys }) {
  return (
    <li className="oi-fit">
      <Link to={`${OI}/creator/${c.id}`} className="oi-fit-photo" aria-label={`Open ${c.name}`} state={{ from: 'search' }}><Face c={c} /></Link>
      <div className="oi-fit-main">
        <h3><Link to={`${OI}/creator/${c.id}`} state={{ from: 'search' }}>{rank && `${rank}. `}{c.name}</Link></h3>
        {keys.filter((k) => k !== 'q').length > 0 && <p className="oi-fitpct"><b>Fits {keys.filter((k) => k !== 'q').length - miss.length} of {keys.filter((k) => k !== 'q').length}</b> of your conditions</p>}
        {f.topic && c.topic && (c.topic.posts > 0 || c.topic.bio) && <p className="oi-topic">{(() => { const w = c.topic.word ? `"${c.topic.word}"` : `${f.topic[0].toUpperCase()}${f.topic.slice(1)}`; return c.topic.posts > 0 ? `${w} in ${c.topic.posts} of their last ${c.topic.of} posts` : `Their bio says ${w}`; })()}{c.topic.posts > 0 && c.topic.bio ? ', and in their bio' : ''}</p>}
        <p>{[`${fmt(c.followers)} followers`, `${fmt(c.medianViews)} typical views`, c.noPaid ? 'not for paid promotion' : c.rate ? `${c.rateOwn ? '' : 'about '}${inr(c.rate)} a post` : 'rate on request'].join(', ')}</p>
        <ul className="oi-checks">{miss.map((k) => <li key={k} className="warn"><Icon name="alert" size={16} />{lacks(k, f[k], c)}</li>)}{keys.filter((k) => !miss.includes(k) && k !== 'q').map((k) => <li key={k}><Icon name="check" size={16} />{(k === 'city' && c.city !== f.city ? `Audience in ${f.city}` : fact(k, c)) || chipText(k, f[k])}</li>)}</ul>
      </div>
      <div className="oi-fit-side"><ScoreRing c={c} size={64} /><span><SaveText c={c} /><CompareButton c={c} /></span></div>
    </li>
  );
}
export function Smart() {
  const [sp, setSp] = useSearchParams(), brief = sp.get('brief') || '', skip = sp.get('skip') || '';
  const { yt } = useOi();
  // the AI reads the brief too (any language): what the creators must talk about, found in their captions and bio
  const [ai, setAi] = useState({ for: '', v: null });
  useEffect(() => {
    if (!brief) return undefined;
    let live = true;
    setAi({ for: '', v: null });
    call('/brief', { method: 'POST', body: { text: brief } }).then((r) => live && setAi({ for: brief, v: r.ai })).catch(() => live && setAi({ for: brief, v: null }));
    return () => { live = false; };
  }, [brief]);
  const aiReady = ai.for === brief;
  const f = useMemo(() => {
    const o = parseBrief(brief), a = aiReady ? ai.v : null;
    if (a && a.topics?.length) {
      // the AI's topics win over the word list: "AI startup ... creators who talk about AI or online courses" is about AI and courses
      o.topics = a.topics.join('|'); o.topic = a.label || a.topics.slice(0, 2).join(' and ');
      if (!a.category) { o.category = ''; o.sub = ''; } else if (a.category !== o.category) { o.category = a.category; o.sub = ''; }
      for (const [k, v] of [['gender', a.gender], ['language', a.language], ['city', a.city], ['fmin', a.fmin], ['fmax', a.fmax], ['rate', a.rate]]) if (!o[k] && v) o[k] = String(v);
    }
    for (const k of skip.split(',')) if (k in o) o[k] = ''; if (!yt) o.platform = ''; return o;
  }, [brief, skip, yt, aiReady, ai.v]);
  const keys = activeKeys(f), id = toQuery(f);
  const [s, setS] = useState({}), [n, again] = useState(0);
  useEffect(() => {
    if (!brief) return setS({});
    if (!aiReady) return setS((o) => ({ ...o, loading: true })); // wait for the AI reading (it gives up by itself after 25 s)
    lastBrief(brief);
    const c = new AbortController();
    setS((o) => ({ ...o, error: null, loading: true }));
    findFor(f, keys, c.signal).then((d) => setS({ d })).catch((error) => { if (error.name !== 'AbortError') setS({ error }); });
    return () => c.abort();
  }, [brief, id, n, aiReady]);
  const drop = (k) => setSp({ brief, skip: [...skip.split(',').filter(Boolean), k].join(',') }, { replace: true });
  const d = s.d, all = `${OI}/search?${toQuery({ ...f, count: '' })}`;
  return (
    <main className="oi-wrap oi-page">
      <div className="oi-head"><div><h1>Smart search</h1><p>Write the brief like you would to a colleague. You get a ranked shortlist, and every creator shows what fits.</p></div></div>
      <BriefBox compact initial={brief} />
      {!brief && <section className="oi-try"><h2>Try one of these</h2><ul>{TRY.map((x) => <li key={x}><Link to={briefPath(x)}>{x}</Link></li>)}</ul></section>}
      {brief && <>
        <div className="oi-read"><h2>{keys.length || f.topic ? 'What we understood' : 'We could not find a condition in this brief'}</h2>
          {keys.length || f.topic ? <div className="oi-chips">{f.topic && <span className="oi-chip-topic" title="Creators who posted about it come first">Posts about {f.topic}</span>}{keys.map((k) => <button type="button" key={k} onClick={() => drop(k)} aria-label={`Remove ${chipText(k, f[k])}`}>{chipText(k, f[k])}<Icon name="close" size={13} /></button>)}</div> : <p>These are the highest OnO Scores overall. Add a category, city, follower count or budget to narrow them.</p>}
          {skip && <button type="button" className="oi-text" onClick={() => setSp({ brief }, { replace: true })}>Put back what I removed</button>}</div>
        {s.error && <Trouble error={s.error} retry={() => again(n + 1)} />}
        {!d && s.loading && <p>{aiReady ? 'Matching creators to your brief' : 'Reading your brief'}</p>}
        {d && <div className={s.loading ? 'oi-wait' : ''} aria-busy={!!s.loading}>
          <section className="oi-fits"><div className="oi-bar"><h2 aria-live="polite">{d.total ? `${plural(d.total)} ${d.total === 1 ? 'matches' : 'match'} ${keys.length ? 'everything' : ''}` : 'No creator matches everything'}</h2>{d.total > 0 && <Link className="oi-text" to={all}>Open in Discovery</Link>}</div>
            {f.topic && d.topicN != null ? <p className="oi-note">{d.topicN ? `${d.topicN.toLocaleString("en-IN")} of them posted about ${f.topic} or name it in their bio: they come first, then the rest by OnO Score.` : `None of them has posted about ${f.topic} lately, so they are ranked by OnO Score.`}</p>
              : d.total > d.exact.length && <p className="oi-note">Showing the best {d.exact.length} by OnO Score.</p>}
            {!f.rate && d.total > 0 && <p className="oi-note">Tell us your budget for one post (for example "budget 20K") and the list fits it.</p>}
            {d.exact.length > 0 && <ol>{d.exact.map((x, i) => <FitRow key={x.c.id} {...x} rank={i + 1} f={d.f} keys={d.keys} />)}</ol>}</section>
          {d.close.length > 0 && <section className="oi-fits"><h2>Close matches</h2><p className="oi-note">{d.close[0].miss.length > 1 ? 'Each of these misses more than one condition. What is missing is marked first.' : 'What is missing is marked first.'}</p><ol>{d.close.map((x) => <FitRow key={x.c.id} {...x} f={d.f} keys={d.keys} />)}</ol></section>}
          {!d.total && !d.close.length && <p className="oi-note">Nothing comes close either. Remove a condition above, or write a wider brief.</p>}
        </div>}
      </>}
    </main>
  );
}

/* ---------- my lists: one list for each campaign ---------- */
export function Lists() {
  const { lists, setLists, list, saved, toggle, compare, setCompare, contact } = useOi();
  const { data, error, loading, retry } = useLoad(saved.length ? `/pick?ids=${saved.join(',')}` : null, true);
  const rows = (data?.creators || []).filter((c) => saved.includes(c.id));
  const [name, setName] = useState(''), [edit, setEdit] = useState(null), [sure, setSure] = useState(false);
  useEffect(() => { setEdit(null); setSure(false); }, [list.id]);
  const add = (e) => { e.preventDefault(); const n = name.trim(); if (!n) return; const id = `l${Date.now()}`; setLists((s) => ({ active: id, all: [...s.all, { id, name: n, ids: [] }] })); setName(''); };
  const rename = (e) => { e.preventDefault(); const n = edit.trim(); if (n) setLists((s) => ({ ...s, all: s.all.map((l) => (l.id === list.id ? { ...l, name: n } : l)) })); setEdit(null); };
  const remove = () => setLists((s) => { const all = s.all.filter((l) => l.id !== list.id); return { active: all[0].id, all }; });
  const sum = (k) => { const v = rows.filter((c) => c[k]); return [v.reduce((a, c) => a + c[k], 0), v.length]; };
  const total = (label, k, text) => { const [v, n] = sum(k); return <div><dt>{label}</dt><dd>{n ? text(v) : 'Not available'}</dd>{n > 0 && n < rows.length && <small>{n} of {rows.length} creators</small>}</div>; };
  return (
    <main className="oi-wrap oi-page">
      <div className="oi-head"><div><h1>My lists</h1><p>Keep one list for each campaign. Anything you save goes into the open list. Lists stay in this browser only.</p></div></div>
      <div className="oi-lists">
        <div className="oi-lists-nav">
          <ul>{lists.all.map((l) => <li key={l.id}><button type="button" aria-pressed={l.id === list.id} onClick={() => setLists((s) => ({ ...s, active: l.id }))}><span>{l.name}</span>{l.ids.length}</button></li>)}</ul>
          <form onSubmit={add}><label className="oi-field"><span>New list</span><input value={name} maxLength="60" onChange={(e) => setName(e.target.value)} placeholder="Diwali campaign" /></label><button className="oi-btn line small" disabled={!name.trim() || lists.all.length >= 30}>Add list</button></form>
        </div>
        <section>
          {edit != null ? <form className="oi-name" onSubmit={rename}><input value={edit} maxLength="60" autoFocus onChange={(e) => setEdit(e.target.value)} aria-label="List name" /><button className="oi-btn small">Save name</button></form>
            : <div className="oi-bar"><h2>{list.name}</h2><button type="button" className="oi-text" onClick={() => setEdit(list.name)}>Rename</button>{lists.all.length > 1 && (sure ? <><button type="button" className="oi-text danger" onClick={remove}>Yes, delete this list</button><button type="button" className="oi-text" onClick={() => setSure(false)}>Keep it</button></> : <button type="button" className="oi-text" onClick={() => setSure(true)}>Delete</button>)}</div>}
          {error && <Trouble error={error} retry={retry} />}
          {!saved.length && <div className="oi-empty"><p>This list is empty. Save creators with the bookmark on their photo.</p><Link className="oi-btn" to={oi('/search')}>Browse creators</Link><Link className="oi-btn line" to={oi('/smart')}>Start from a brief</Link></div>}
          {saved.length > 0 && !rows.length && loading && <p>Opening the list</p>}
          {saved.length > 0 && data && !loading && !rows.length && <p>The creators in this list are no longer listed.</p>}
          {rows.length > 0 && <>
            <dl className="oi-totals"><div><dt>Creators</dt><dd>{rows.length}</dd></div>{total('Total followers', 'followers', fmt)}{total('Views if each posts once', 'medianViews', fmt)}{total('Estimated cost, one post each', 'rate', inr)}</dl>
            <p className="oi-note">Followers can overlap between creators, so real reach is lower than the total.</p>
            <div className="oi-scroll"><table className="oi-table"><thead><tr><th>Creator</th><th className="n">Followers</th><th className="n">Typical views</th><th className="n">Engagement</th><th className="n">Est. rate</th><th className="n">OnO Score</th><th><span className="oi-sr">Actions</span></th></tr></thead>
              <tbody>{rows.map((c) => <tr key={c.id}><td><Who c={c} /></td><td className="n">{fmt(c.followers)}</td><td className="n">{fmt(c.medianViews)}</td><td className="n">{c.engagement == null ? 'Hidden' : pct(c.engagement)}</td><td className="n">{c.noPaid ? 'Not for paid promotion' : c.rate ? inr(c.rate) : 'On request'}</td><td className="n"><b>{c.score ?? 'No score'}</b></td><td className="act"><CompareButton c={c} /><button type="button" className="oi-text" aria-label={`Remove ${c.name}`} onClick={() => toggle(c.id)}>Remove</button></td></tr>)}</tbody></table></div>
            <div className="oi-actions"><button type="button" className="oi-btn" onClick={() => contact(rows)}>Send this list to OnO</button>
              {compare.length > 1 ? <Link className="oi-btn line" to={oi('/compare')}>Compare {compare.length} creators</Link> : rows.length > 1 && <Link className="oi-btn line" to={oi('/compare')} onClick={() => setCompare([...rows].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 3).map((c) => c.id))}>Compare the top {Math.min(3, rows.length)}</Link>}</div>
          </>}
        </section>
      </div>
    </main>
  );
}

/* ---------- compare: up to three, side by side ---------- */
// One row: how to read the number, how to write it, and whether a lower number is better.
const womenOf = (c) => c.audience?.women ?? null;
const ROWS = [
  { k: 'score', label: 'OnO Score', get: (c) => c.score, text: String }, { k: 'followers', label: 'Followers', get: (c) => c.followers, text: fmt },
  { k: 'views', label: 'Typical views a post', get: (c) => c.medianViews, text: fmt }, { k: 'share', label: 'Views for every 100 followers', get: (c) => (c.medianViews && c.followers ? Math.round((c.medianViews / c.followers) * 100) : null), text: (v) => v.toLocaleString('en-IN') },
  { k: 'er', label: 'Engagement', get: (c) => c.engagement, text: pct, none: 'Likes hidden' }, { k: 'auth', label: 'Audience check', get: (c) => c.quality, text: (v) => `${v} / 100`, none: 'Not checked yet' },
  { k: 'women', label: 'Women in the audience', get: womenOf, text: (v) => `${v}%`, none: 'Not shared' }, { k: 'rate', label: 'Estimated rate a post', get: (c) => c.rate, text: inr, low: true, none: 'On request' },
];
const GOALS = [['score', 'Best overall'], ['views', 'Most views'], ['er', 'Most engagement'], ['auth', 'Most real audience'], ['women', 'Most women in the audience'], ['rate', 'Lowest rate']];
const best = (r, list) => { const v = list.map(r.get).filter((x) => x != null); return v.length > 1 && new Set(v).size > 1 ? (r.low ? Math.min(...v) : Math.max(...v)) : null; };
function verdict(goal, list) {
  const r = ROWS.find((x) => x.k === goal), has = list.filter((c) => r.get(c) != null).sort((a, b) => (r.low ? r.get(a) - r.get(b) : r.get(b) - r.get(a))), what = r.label.toLowerCase().replace('ono score', 'OnO Score');
  if (has.length < 2) return ['Not enough information to choose', `${has.length ? `Only ${has[0].name} has` : 'None of them has'} a value for ${what}. Pick another goal.`];
  const [a, b] = has, left = list.filter((c) => !has.includes(c)).map((c) => c.name);
  const end = left.length ? ` ${left.join(' and ')} could not be counted here.` : '';
  if (r.get(a) === r.get(b)) return ['It is a tie', `${a.name} and ${b.name} have the same ${what}: ${r.text(r.get(a))}.${end}`];
  const wins = ROWS.filter((x) => x.k !== goal && best(x, list) != null), lose = wins.filter((x) => x.get(a) !== best(x, list)).map((x) => x.label.toLowerCase().replace('ono score', 'OnO Score'));
  return [`${a.name} leads`, `${r.text(r.get(a))} for ${what}, against ${r.text(r.get(b))} for ${b.name}.${lose.length ? ` Someone else is ahead on ${lose.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : ' Also ahead on everything else here.'}${end}`];
}
function AddCreator({ taken, add }) {
  const [q, setQ] = useState(''), [list, setList] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    if (q.trim().length < 2) { setList(null); return setErr(''); }
    const c = new AbortController(), t = setTimeout(() => call(`/search?${toQuery({ q: q.trim() })}&limit=6`, { signal: c.signal }).then((d) => { setList(d.creators); setErr(''); }).catch((e) => { if (e.name !== 'AbortError') setErr(e.message); }), 250);
    return () => { clearTimeout(t); c.abort(); };
  }, [q]);
  const shown = (list || []).filter((c) => !taken.includes(c.id));
  return (
    <div className="oi-add"><label className="oi-field"><span>Add a creator</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or @handle" /></label>
      {err && <p className="oi-err" role="alert">{err}</p>}
      {list && !shown.length && <p className="oi-note">No other creator found with that name.</p>}
      {shown.length > 0 && <ul>{shown.map((c) => <li key={c.id}><button type="button" onClick={() => { add(c.id); setQ(''); }}><span className="oi-face"><Face c={c} /></span><span><b>{c.name}</b>{c.category}, {fmt(c.followers)} followers</span><Icon name="plus" size={18} /></button></li>)}</ul>}
    </div>
  );
}
export function Compare() {
  const { compare, toggleCompare, saved, contact } = useOi();
  const [got, setGot] = useState({}), [err, setErr] = useState(null), [n, again] = useState(0), [goal, setGoal] = useState('score'), have = useRef(got);
  have.current = got;
  useEffect(() => {
    let on = true; setErr(null);
    for (const id of compare) if (!have.current[id]) call(`/creator/${id}`).then((d) => on && setGot((g) => ({ ...g, [id]: d.creator }))).catch((e) => { if (!on) return; if (e.status === 404) toggleCompare(id); else setErr(e); });
    return () => { on = false; };
  }, [compare, n]);
  const mine = useLoad(saved.length ? `/pick?ids=${saved.join(',')}` : null, true).data?.creators.filter((c) => saved.includes(c.id) && !compare.includes(c.id)).slice(0, 6) || [];
  const list = compare.map((id) => got[id]).filter(Boolean), say = list.length > 1 && list.length === compare.length ? verdict(goal, list) : null;
  const facts = [['Category', (c) => [c.category, c.subcategory].filter(Boolean).join(': ')], ['City', (c) => c.city || 'Not known'], ['Language', (c) => c.language || 'Not known'], ['Top audience cities', (c) => c.audience?.cities?.slice(0, 3).map(([k, v]) => `${k} ${v}%`).join(', ') || 'Not shared'], ['Brands seen in paid posts', (c) => c.brands.slice(0, 4).map((b) => b.name).join(', ') || 'None marked']];
  return (
    <main className="oi-wrap oi-page">
      <div className="oi-head"><div><h1>Compare</h1><p>Put up to 3 creators side by side and see who leads on what matters to you.</p></div></div>
      {compare.length < 3 && <div className="oi-addbar"><AddCreator taken={compare} add={toggleCompare} />
        {mine.length > 0 && <div><span>From your open list</span><div className="oi-chips">{mine.map((c) => <button type="button" key={c.id} onClick={() => toggleCompare(c.id)}><Icon name="plus" size={14} />{c.name}</button>)}</div></div>}</div>}
      {err && <Trouble error={err} retry={() => again(n + 1)} />}
      {!compare.length && <div className="oi-empty"><p>Pick two or three creators. Search by name above, or press Compare on any creator.</p><Link className="oi-btn line" to={oi('/search')}>Browse creators</Link></div>}
      {compare.length === 1 && list.length === 1 && <p className="oi-note">Add one more creator to compare with {list[0].name}.</p>}
      {compare.length > list.length && !err && <p>Opening the creators</p>}
      {list.length > 0 && <>
        {list.length > 1 && <fieldset className="oi-goals"><legend>What matters most?</legend>{GOALS.map(([k, t]) => <button type="button" key={k} aria-pressed={goal === k} onClick={() => setGoal(k)}>{t}</button>)}</fieldset>}
        {say && <div className="oi-verdict" aria-live="polite"><h2>{say[0]}</h2><p>{say[1]}</p></div>}
        <div className="oi-scroll"><table className="oi-table oi-vs"><thead><tr><th><span className="oi-sr">Measure</span></th>{list.map((c) => <th key={c.id}><Link to={`${OI}/creator/${c.id}`} state={{ from: 'compare' }}><span className="oi-vs-photo"><Face c={c} /></span><b>{c.name}</b></Link><button type="button" className="oi-text" onClick={() => toggleCompare(c.id)} aria-label={`Remove ${c.name}`}>Remove</button></th>)}</tr></thead>
          <tbody>{ROWS.map((r) => { const top = best(r, list); return <tr key={r.k} className={goal === r.k && list.length > 1 ? 'goal' : ''}><th scope="row">{r.label}</th>{list.map((c) => { const v = r.get(c), win = v != null && v === top; return <td key={c.id} className={win ? 'win' : ''}>{v == null ? r.none || 'Not available' : r.text(v)}{win && <span className="oi-win"><Icon name="check" size={14} />{r.low ? 'Lowest' : 'Highest'}</span>}</td>; })}</tr>; })}
            {facts.map(([t, get]) => <tr key={t}><th scope="row">{t}</th>{list.map((c) => <td key={c.id}>{get(c)}</td>)}</tr>)}</tbody></table></div>
        <p className="oi-note">Rates are estimates from typical views. OnO confirms the final rate with the creator.</p>
        <div className="oi-actions"><button type="button" className="oi-btn" onClick={() => contact(list)}>Get in touch about {list.length === 1 ? 'this creator' : `these ${list.length}`}</button></div>
      </>}
    </main>
  );
}

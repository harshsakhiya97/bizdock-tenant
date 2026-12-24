// OnO Intelligence (/ono-in): public creator discovery for brands. Client: OnO Creators.
// Real creators from server/onoin.js (Meta + YouTube). Leads go to the OnO inbox (pages/OnoLeads.jsx).
// Tabs: Home and Discovery are here; Smart search, My lists, Compare and Brand research are in Tools.jsx.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { CATEGORIES, LANGUAGES, TIER1, TIER2, EMPTY, PLATFORM, SCORE_PARTS, activeKeys, call, chipText, date, fmt, inr, looksLikeHandle, partsOf, pct, useLoad, OI, oi } from './data.js';
import { BriefBox, Card, CompareButton, Ctx, FONTS, Face, Icon, Logo, PlatformMark, SaveButton, SaveText, ScoreRing, Trouble, Who, briefPath, fansOf, lastBrief, toQuery, useOi } from './ui.jsx';
import { Brands, ForCreators } from './More.jsx';
import { COMPARE_KEY, Compare, LISTS_KEY, Lists, Smart, loadCompare, loadLists, store } from './Tools.jsx';
import { Chips, ExtraFilters, NameSearch, Notes, Pick, ProfilePanels, ScoreList, Table, nounOf, steps, useDiscovery, withValue } from './parts.jsx';
import { NewDiscovery, NewHome, NewProfile, NewShell } from './Look2.jsx';
import './onoin.css';
import './look2.css';

/* ---------- home ---------- */
const EXAMPLES = ['Find 50 Hindi finance creators with 100K+ followers and budget under ₹75K', 'Stock market creators with 1 lakh+ followers', 'Beauty creators in Mumbai under ₹40K'];
const TOOLS = [
  ['search', 'Discovery', 'You want to look around', 'Every creator, with filters for category, city, language, followers, views and budget. See them as photos or as a table.'],
  ['smart', 'Smart search', 'You have a brief', 'Write or speak the brief. You get a ranked shortlist, and each creator shows what fits and what does not.'],
  ['lists', 'My lists', 'You are planning a campaign', 'Keep a separate list for every campaign, with total followers, expected views and estimated cost.'],
  ['compare', 'Compare', 'You are choosing between two or three', 'Put creators side by side, pick what matters most, and see who leads on it.'],
  ['brands', 'Brand research', 'You want to know what others do', 'Search a brand to see the creators it has paid, how those posts did and what they may have cost.'],
  ['creators', 'For creators', 'You make content yourself', 'Get a free growth report for your Instagram and send your rates to OnO.'],
];
function Home() {
  const { data, error, retry } = useOi().home;
  const fan = data?.featured || [], mid = (fan.length - 1) / 2, star = fan[0];
  return (
    <main>
      <section className="oi-hero">
        <h1>Find creators your customers already listen to</h1>
        <p>Write your brief the way you would tell a colleague. English, Hindi or Hinglish.</p>
        <BriefBox />
        <div className="oi-examples">{EXAMPLES.map((x) => <Link key={x} to={briefPath(x)}>{x}</Link>)}</div>
      </section>
      {error && <div className="oi-wrap"><Trouble error={error} retry={retry} /></div>}
      <div className="oi-fan">{fan.map((c, i) => (
        <Link key={c.id} to={`${OI}/creator/${c.id}`} style={{ '--i': i - mid }} aria-label={`${c.name}, ${c.category}, ${fmt(c.followers)} followers`}>
          <Face c={c} /><PlatformMark p={c.platform} /><span className="oi-fan-name"><b>{c.name}</b>{fmt(c.followers)}, {c.category}</span>
        </Link>))}</div>

      <section className="oi-wrap oi-cats">
        <h2>Start with a category</h2>
        {data?.total > 0 && <p className="oi-fresh">{data.total.toLocaleString('en-IN')} creators from Instagram{data.youtube ? ' and YouTube' : ''}.{data.updatedAt > 0 && ` Last updated ${date(data.updatedAt * 1000)}.`}</p>}
        {data && !data.total && <p className="oi-fresh">The creator list is being built. The first creators appear within the hour.</p>}
        <ul>{(data?.categories || []).map((k) => <li key={k.category}><Link to={`${OI}/search?category=${encodeURIComponent(k.category)}`}><b>{k.category}</b><span>{k.n.toLocaleString('en-IN')} creator{k.n === 1 ? '' : 's'}</span></Link></li>)}</ul>
      </section>

      <section className="oi-scoreband"><div className={`oi-wrap ${star ? '' : 'solo'}`}>
        {star && <div className="oi-scoreband-fig"><ScoreRing c={star} size={260} light /><p>{star.name}, {star.category}</p></div>}
        <div>
          <h2>One score, and the reasons behind it</h2>
          <p>The OnO Score is out of 100. Each arc is one part of it. A hollow arc means we do not have that information yet, so it is left out and never counts against the creator.</p>
          <ul className="oi-weights">{SCORE_PARTS.map((p) => <li key={p.key}><b>{p.weight}</b><span>{p.label}</span></li>)}</ul>
        </div>
      </div></section>

      <section className="oi-wrap oi-tools">
        <h2>What each page does</h2>
        <ul>{TOOLS.map(([to, name, when, text]) => <li key={to}><Link to={`${OI}/${to}`}><h3>{name}</h3><b>{when}</b><p>{text}</p></Link></li>)}</ul>
        <p className="oi-tools-end">When your list is ready, send it to OnO. The OnO team speaks to the creators, confirms rates and runs the campaign.</p>
      </section>
    </main>
  );
}

/* ---------- search ---------- */
function Filters({ f, set }) {
  const { yt } = useOi();
  const plus = (v) => `${fmt(+v)}+`, share = (v) => `${v}% or more`, upto = (v) => `Up to ${fmt(+v)}`, rupee = (v) => `Up to ${inr(+v)}`;
  return (
    <>
      <fieldset><legend>Creator</legend>
        {yt && <Pick label="Platform" any="Instagram and YouTube" value={f.platform} onChange={(v) => set({ platform: v })} options={Object.entries(PLATFORM)} />}
        <Pick label="Category" any="All categories" value={f.category} onChange={(v) => set({ category: v, sub: '' })} options={Object.keys(CATEGORIES)} />
        {f.category && <Pick label="Subcategory" any={`All ${f.category}`} value={f.sub} onChange={(v) => set({ sub: v })} options={CATEGORIES[f.category] || []} />}
        <Pick label="Language" any="Any language" value={f.language} onChange={(v) => set({ language: v })} options={LANGUAGES} />
        <Pick label="City" any="Anywhere in India" value={f.city} onChange={(v) => set({ city: v })} options={[...new Set([...TIER1, ...TIER2, ...(f.city ? [f.city] : [])])].sort()} />
        <Pick label="City size" any="Any size" value={f.tier} onChange={(v) => set({ tier: v })} options={[['1', 'Tier 1'], ['2', 'Tier 2'], ['3', 'Tier 3']]} />
        <div className="oi-pair">
          <Pick label="Followers from" any="Any" value={f.fmin} onChange={(v) => set({ fmin: v })} options={withValue(steps([1e4, 5e4, 1e5, 25e4, 5e5, 1e6], plus), f.fmin, plus)} />
          <Pick label="to" any="Any" value={f.fmax} onChange={(v) => set({ fmax: v })} options={withValue(steps([5e4, 1e5, 5e5, 1e6], upto), f.fmax, upto)} />
        </div>
      </fieldset>
      <fieldset><legend>Performance</legend>
        <Pick label="Typical views a post" any="Any" value={f.views} onChange={(v) => set({ views: v })} options={withValue(steps([1e4, 5e4, 1e5, 5e5], plus), f.views, plus)} />
        <Pick label="Engagement" any="Any" value={f.er} onChange={(v) => set({ er: v })} options={withValue(steps([1, 2, 3, 4, 6], share), f.er, share)} />
        <Pick label="Real followers (no fakes)" any="Any" value={f.auth} onChange={(v) => set({ auth: v })} options={withValue([[70, 'Good (70+)'], [80, 'Very good (80+)'], [90, 'Best (90+)']].map(([v, t]) => [String(v), t]), f.auth, (v) => `${v} or more`)} />
      </fieldset>
      <fieldset><legend>Audience</legend>
        <Pick label="Creator" any="Anyone" value={f.gender} onChange={(v) => set({ gender: v })} options={[['f', 'Women creators'], ['m', 'Men creators']]} />
        <Pick label="Women" any="Any share" value={f.women} onChange={(v) => set({ women: v })} options={withValue(steps([50, 65, 75], share), f.women, share)} />
      </fieldset>
      <fieldset><legend>Budget</legend>
        <Pick label="Estimated rate a post" any="Any" value={f.rate} onChange={(v) => set({ rate: v })} options={withValue(steps([1e4, 25e3, 5e4, 75e3, 1e5, 25e4], rupee), f.rate, rupee)} />
      </fieldset>
      <fieldset><legend>More</legend><ExtraFilters f={f} set={set} /></fieldset>
    </>
  );
}
function Search() {
  const { yt, f, set, setSp, keys, loose, plural, data, error, loading, retry, want, total, max, list, showMore, busy, moreErr, open, setOpen, view, show, noYt } = useDiscovery(), { home } = useOi();
  return (
    <main className="oi-wrap oi-search">
      <div className="oi-head"><div><h1>Discovery</h1><p>Browse every creator and narrow the list with filters.</p></div><NameSearch key={f.q} q={f.q} find={(q) => set({ q })} /></div>
      <div className="oi-search-grid">
        <aside className={open ? 'open' : ''}><div className="oi-aside-head"><h2>Filters</h2><button type="button" className="oi-text" onClick={() => setSp({})}>Clear all</button></div><Filters f={f} set={set} /><button type="button" className="oi-btn oi-aside-done" onClick={() => setOpen(false)}>Show {plural(max)}</button></aside>
        <div>
          <div className="oi-bar">
            <h2 aria-live="polite">{!data ? (error ? 'Could not load' : 'Looking for creators') : want && total > want ? `Best ${want} of ${plural(total)}` : want && total && total < want ? `${plural(total)} match, you asked for ${want}` : plural(total)}</h2>
            {home?.data?.listed > (home?.data?.total || 0) && !keys.length && <p className="oi-listed">Our full list has <b>{home.data.listed.toLocaleString('en-IN')}</b> creators. {Number(home.data.total).toLocaleString('en-IN')} are checked and shown here{home.data.waiting ? `; ${home.data.waiting.toLocaleString('en-IN')} more are being checked and show up here by themselves` : ''}.</p>}
            <button type="button" className="oi-btn line oi-filter-btn" onClick={() => setOpen(!open)} aria-expanded={open}><Icon name="filter" size={18} />Filters{keys.length ? ` (${keys.length})` : ''}</button>
            <div className="oi-seg" role="group" aria-label="Show as">{[['cards', 'Photos'], ['table', 'Table']].map(([k, t]) => <button type="button" key={k} aria-pressed={view === k} onClick={() => show(k)}>{t}</button>)}</div>
            <label className="oi-sort"><span>Sort by</span><select value={f.sort} onChange={(e) => set({ sort: e.target.value })}><option value="score">OnO Score</option><option value="followers">Followers</option><option value="views">Views</option><option value="er">Engagement</option><option value="rate">Lowest rate</option>{home.data?.growth && <option value="growth">Fastest growing</option>}</select></label>
          </div>
          <Chips {...{ f, set, keys }} />
          <Notes {...{ yt, f, set, setSp, loose, plural, data, error, retry, total, noYt }} />
          {view === 'table' && list.length > 0 ? <div className={loading ? 'oi-wait' : ''} aria-busy={loading}><Table list={list} /></div> : <div className={`oi-grid ${loading ? 'wait' : ''}`} aria-busy={loading}>{list.map((c) => <Card key={c.id} c={c} />)}</div>}
          {moreErr && <p className="oi-err">{moreErr}</p>}
          {data && max > list.length && <button type="button" className="oi-btn line oi-more" onClick={showMore} disabled={busy}>{busy ? 'Loading' : `Show ${Math.min(24, max - list.length)} more`}</button>}
        </div>
      </div>
    </main>
  );
}

/* ---------- creator profile ---------- */
function Profile() {
  const { id } = useParams(), { data, error, retry } = useLoad(`/creator/${id}`), go = useNavigate(), loc = useLocation();
  const { contact } = useOi();
  if (error?.status === 404) return <main className="oi-wrap oi-missing"><h1>This creator is not here</h1><p>The link may be old. Search by name or category to find them.</p><Link className="oi-btn" to={oi('/search')}>Search creators</Link></main>;
  if (!data) return <main className="oi-wrap oi-missing" aria-busy={!error}>{error ? <Trouble error={error} retry={retry} /> : <p>Opening the profile</p>}</main>;
  const c = data.creator, alike = data.similar, parts = partsOf(c), range = c.rateRange, fans = fansOf(c).toLowerCase();
  const F = c.formats || {}, one = nounOf(c), main = F[F.main];
  const about = [c.subcategory ? `${c.category}: ${c.subcategory}.` : `${c.category}.`, c.language && `Speaks ${c.language}.`, c.city && `Based in ${c.city}.`].filter(Boolean).join(' ');
  return (
    <main className="oi-wrap oi-profile">
      <button type="button" className="oi-text oi-back" onClick={() => (loc.state?.from ? go(-1) : go(oi('/search')))}><Icon name="back" size={16} />Back to creators</button>
      <header>
        <div className="oi-profile-photo"><Face c={c} /><PlatformMark p={c.platform} /></div>
        <div className="oi-profile-id">
          <h1>{c.name}</h1>
          <p><a className="oi-link" href={c.url} target="_blank" rel="noreferrer">{c.username ? `@${c.username}` : 'Channel'}</a> on {PLATFORM[c.platform]}</p>
          <p>{about}</p>
          {c.bio && <p className="oi-bio">{c.bio}</p>}
          <div className="oi-actions"><button type="button" className="oi-btn" onClick={() => contact([c])}>Get in touch</button><SaveButton c={c} text /><CompareButton c={c} big /></div>
        </div>
        <dl className="oi-facts"><div><dt>{fansOf(c)}</dt><dd>{fmt(c.followers)}</dd></div><div><dt>Typical views a {one}</dt><dd>{fmt(c.medianViews)}</dd></div>{main && <div><dt>Average, best</dt><dd>{fmt(main.average)}, {fmt(main.best)}</dd></div>}{F.main === 'video' && F.short && <div><dt>Typical views a Short</dt><dd>{fmt(F.short.typical)}</dd></div>}<div><dt>Engagement</dt><dd>{c.engagement == null ? 'Likes hidden' : pct(c.engagement)}</dd></div><div><dt>{c.rateOwn ? 'Rate' : 'Estimated rate'} a {one}</dt><dd>{range ? (range[0] === range[1] ? inr(range[0]) : `${inr(range[0])} to ${inr(range[1])}`) : 'Not available'}</dd></div></dl>
      </header>
      {c.updatedAt && <p className="oi-fresh">Read from {PLATFORM[c.platform]} on {date(c.updatedAt * 1000)}. Typical views are the middle value of the last {main?.n || c.posts.length} {one}s that are at least 3 days old. Engagement is likes and comments for every 100 {fans}.</p>}

      <section className="oi-scorecard">
        <div><ScoreRing c={c} size={190} light /><h2>OnO Score</h2><p>{c.score == null ? 'Not enough public posts to score' : `Based on ${parts.filter((p) => p.value != null).length} of 7 parts`}</p></div>
        <ScoreList c={c} />
      </section>

      <ProfilePanels c={c} />
      {alike.length > 0 && <section className="oi-alike"><h2>Similar creators</h2><div className="oi-grid four">{alike.map((x) => <Card key={x.id} c={x} />)}</div></section>}
    </main>
  );
}

/* ---------- shortlist + get in touch ---------- */
function Panel({ mode, picked, close }) {
  const { saved, toggle, contact, list: current } = useOi();
  const ref = useRef(null);
  const { data, error, loading, retry } = useLoad(!picked && saved.length ? `/pick?ids=${saved.join(',')}` : null, true);
  const list = picked || (data?.creators || []).filter((c) => saved.includes(c.id));
  const [done, setDone] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  const known = list.filter((c) => c.rate), cost = known.reduce((s, c) => s + c.rate, 0), views = list.reduce((s, c) => s + (c.medianViews || 0), 0);
  const send = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); setErr('');
    try { setDone(await call('/lead', { body: { ...v, consent: v.consent === 'on', creators: list.map((c) => c.id), brief: lastBrief() } })); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <dialog ref={ref} className="oi-panel" onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === ref.current) close(); }} aria-label={mode === 'contact' ? 'Get in touch' : current.name}>
      <div className="oi-panel-in">
        <div className="oi-aside-head"><h2>{done ? 'Request sent' : mode === 'contact' ? 'Get in touch' : current.name}</h2><button type="button" className="oi-icon-btn" onClick={close} aria-label="Close"><Icon name="close" /></button></div>
        {done ? <><p>The OnO team has your request for {done.creators} creator{done.creators === 1 ? '' : 's'} and will contact you. Your reference is <b>{done.ref}</b>.</p><button type="button" className="oi-btn" onClick={close}>Back to creators</button></> : <>
          {error && <Trouble error={error} retry={retry} />}
          {!picked && saved.length > 0 && !data && loading && <p>Opening your shortlist</p>}
          {!picked && !saved.length && <p>Save creators with the bookmark on their photo. They will wait here until you are ready.</p>}
          {list.length > 0 && <ul className="oi-mini">{list.map((c) => <li key={c.id}><span className="oi-face"><Face c={c} /></span><Link to={`${OI}/creator/${c.id}`} onClick={close}><b>{c.name}</b>{fmt(c.followers)}, {c.category}</Link><span>{c.rate ? inr(c.rate) : 'On request'}</span>{mode !== 'contact' && <button type="button" className="oi-icon-btn" onClick={() => toggle(c.id)} aria-label={`Remove ${c.name}`}><Icon name="close" size={16} /></button>}</li>)}</ul>}
          {known.length > 0 && <dl className="oi-plan"><div><dt>One post from {known.length === 1 ? 'this creator' : known.length === list.length ? 'each' : `${known.length} of them`}</dt><dd>about {inr(cost)}</dd></div><div><dt>Expected views</dt><dd>{fmt(views)}</dd></div></dl>}
          {mode === 'shortlist' && list.length > 0 && <button type="button" className="oi-btn" onClick={() => contact(list)}>Get in touch with {list.length === 1 ? 'this creator' : `these ${list.length} creators`}</button>}
          {mode === 'shortlist' && <Link className="oi-btn line" to={oi('/lists')} onClick={close}>Open My lists</Link>}
          {mode === 'contact' && <form className="oi-form" onSubmit={send}>
            <p>Your request goes to the OnO team. They reply with availability and final rates.</p>
            <label className="oi-field"><span>Your name</span><input name="name" required maxLength="100" autoComplete="name" /></label>
            <label className="oi-field"><span>Brand or agency</span><input name="brand" required maxLength="120" autoComplete="organization" /></label>
            <label className="oi-field"><span>Phone or WhatsApp</span><input name="phone" required type="tel" inputMode="tel" autoComplete="tel" /></label>
            <label className="oi-field"><span>Work email</span><input name="email" required type="email" autoComplete="email" /></label>
            <label className="oi-field"><span>Total budget</span><select name="budget" defaultValue=""><option value="">Not decided</option><option>Under ₹1 L</option><option>₹1 L to ₹5 L</option><option>₹5 L to ₹20 L</option><option>Above ₹20 L</option></select></label>
            <label className="oi-field"><span>When do you want to start?</span><select name="timeline" defaultValue=""><option value="">Not decided</option><option>Within 2 weeks</option><option>This month</option><option>In 1 to 3 months</option><option>Later</option></select></label>
            <label className="oi-field"><span>What is the campaign for?</span><textarea name="goal" rows="3" maxLength="2000" placeholder="Product, dates, and what you want people to do" /></label>
            <input name="website" className="oi-trap" tabIndex="-1" autoComplete="off" aria-hidden="true" />
            <label className="oi-check"><input name="consent" type="checkbox" required />OnO may contact me about this request</label>
            {err && <p className="oi-err" role="alert">{err}</p>}
            <button className="oi-btn" disabled={busy}>{busy ? 'Sending' : 'Send request'}</button>
          </form>}
        </>}
      </div>
    </dialog>
  );
}

const NAV = [['', 'Home'], ['search', 'Discovery'], ['smart', 'Smart search'], ['lists', 'My lists'], ['compare', 'Compare'], ['brands', 'Brand research']];
function NowShell({ tab, count, nav, openShortlist, children }) {
  const { saved, yt } = useOi();
  return (
      <div className="oi">
        <header className="oi-top"><div className="oi-wrap"><Logo />
          <nav className="oi-nav" ref={nav} aria-label="OnO Intelligence">{NAV.map(([to, name]) => <Link key={to} to={oi(to && `/${to}`)} aria-current={tab === to ? 'page' : undefined}>{name}{count[to] > 0 && <span>{count[to]}</span>}</Link>)}</nav>
          <button type="button" className="oi-btn small" onClick={openShortlist}><Icon name="save" size={16} fill={saved.length > 0} />Shortlist{saved.length > 0 && ` (${saved.length})`}</button></div></header>
        {children}
        <footer className="oi-foot"><div className="oi-wrap"><Logo /><p><Link className="oi-link" to={oi('/creators')}>For creators</Link></p><p>Creator discovery by OnO Creators. Data from Instagram{yt && ' and YouTube'}. {yt && <><a className="oi-link" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube terms</a> <a className="oi-link" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google privacy policy</a></>}</p></div></footer>
      </div>
  );
}
const PAGES = { '': Home, search: Search, smart: Smart, lists: Lists, compare: Compare, brands: Brands, creators: ForCreators, 'creator/:id': Profile, '*': Home };
// Which look to draw: the admin switch (Admin > OnO Intelligence > New theme) for everybody, or ?look=new / ?look=now as a private preview in this tab.
function useLook(home, search) {
  const asked = new URLSearchParams(search).get('look');
  const [own, setOwn] = useState(() => { try { return asked || sessionStorage.getItem('onoin_look') || ''; } catch { return asked || ''; } });
  const [last] = useState(() => { try { return localStorage.getItem('onoin_look') || ''; } catch { return ''; } });
  const site = home.data ? (home.data.look === 'new' ? 'new' : 'now') : home.error ? last || 'now' : last; // empty for a moment on the very first visit
  const preview = own === 'new' || own === 'now';
  useEffect(() => { if (asked === 'new' || asked === 'now') setOwn(asked); }, [asked]);
  useEffect(() => { try { if (preview) sessionStorage.setItem('onoin_look', own); else sessionStorage.removeItem('onoin_look'); } catch {} }, [own]);
  useEffect(() => { if (home.data) try { localStorage.setItem('onoin_look', site); } catch {} }, [site, home.data]);
  return [preview ? own : site, preview, () => setOwn('')];
}
export default function OnoIn() {
  const [lists, setLists] = useState(loadLists), [compare, setCompare] = useState(loadCompare), [panel, setPanel] = useState(null);
  const loc = useLocation(), nav = useRef(null);
  useEffect(() => { store(LISTS_KEY, lists); }, [lists]);
  useEffect(() => { store(COMPARE_KEY, compare); }, [compare]);
  useEffect(() => { const t = document.title; document.title = 'OnO Intelligence: find the right creator'; return () => { document.title = t; }; }, []);
  const at = loc.pathname.replace(/^\/(ono-in\/?)?/, '').split('/')[0], tab = at === 'creator' ? 'search' : at;
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { const n = nav.current, on = n?.querySelector('[aria-current]'); if (on) n.scrollLeft = on.offsetLeft - n.clientWidth / 2 + on.offsetWidth / 2; }, [tab]);
  const home = useLoad('/home'), yt = home.data?.youtube === true;
  const [look, preview, closePreview] = useLook(home, loc.search), Shell = look === 'new' ? NewShell : NowShell;
  const list = lists.all.find((l) => l.id === lists.active) || lists.all[0], saved = list.ids;
  useEffect(() => { if (!look) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONTS; document.head.append(l); return () => l.remove(); }, [!!look]);
  const ctx = {
    look, home, yt, lists, setLists, list, saved, compare, setCompare, contact: (picked) => setPanel({ mode: 'contact', picked }),
    toggle: (id) => setLists((s) => ({ ...s, all: s.all.map((l) => (l.id !== list.id ? l : { ...l, ids: l.ids.includes(id) ? l.ids.filter((x) => x !== id) : [...l.ids, id].slice(-50) })) })),
    toggleCompare: (id) => setCompare((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < 3 ? [...s, id] : s)),
  };
  const count = { lists: lists.all.reduce((n, l) => n + l.ids.length, 0), compare: compare.length };
  return (
    <Ctx.Provider value={ctx}>
      <Shell tab={tab} count={count} nav={nav} openShortlist={() => setPanel({ mode: 'shortlist' })}>
        {look && <Routes>{Object.entries(look === 'new' ? { ...PAGES, '': NewHome, search: NewDiscovery, 'creator/:id': NewProfile } : PAGES).map(([path, Page]) => (path ? <Route key={path} path={path} element={<Page />} /> : <Route key="home" index element={<Page />} />))}</Routes>}
        {panel && <Panel key={panel.mode} {...panel} close={() => setPanel(null)} />}
        {preview && <p className="oi-preview">Preview of the {look === 'new' ? 'new' : 'current'} theme. Only you see this.<button type="button" onClick={closePreview}>Close preview</button></p>}
      </Shell>
    </Ctx.Provider>
  );
}

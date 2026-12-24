// OnO Intelligence, NEW theme (switch: Admin > OnO Intelligence > New theme; private preview: /ono-in?look=new).
// As simple as the current look: same green, same fonts, same photos, cards and score ring. Only the arrangement is new:
// white page with soft green panels, photos beside the headline, category tiles, filters across the top.
// Data, search and lead flow are shared (parts.jsx, Tools.jsx, More.jsx, OnoIn.jsx). Only drawing lives here.
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { CATEGORIES, LANGUAGES, PLATFORM, SCORE_PARTS, TIER1, TIER2, date, fmt, inr, partsOf, pct, useLoad, OI, oi } from './data.js';
import { BriefBox, Card, CompareButton, Face, Icon, Logo, PlatformMark, SaveButton, ScoreRing, Trouble, briefPath, fansOf, useOi } from './ui.jsx';
import { Chips, ExtraFilters, NameSearch, Notes, Pick, ProfilePanels, ScoreList, Table, nounOf, steps, useDiscovery, withValue } from './parts.jsx';

const MENU = [['', 'Home'], ['search', 'Discovery'], ['smart', 'Smart search'], ['lists', 'My lists'], ['compare', 'Compare'], ['brands', 'Brand research']];
export function NewShell({ tab, count, nav, openShortlist, children }) {
  const { saved, yt } = useOi();
  return (
    <div className="oi oi2">
      <header className="n-top"><div className="oi-wrap"><Logo />
        <nav className="n-nav" ref={nav} aria-label="OnO Intelligence">{MENU.map(([to, name]) => <Link key={to} to={oi(to && `/${to}`)} aria-current={tab === to ? 'page' : undefined}>{name}{count[to] > 0 && <span>{count[to]}</span>}</Link>)}</nav>
        <button type="button" className="oi-btn small n-short" onClick={openShortlist}><Icon name="save" size={16} fill={saved.length > 0} />Shortlist{saved.length > 0 && ` (${saved.length})`}</button></div></header>
      {children}
      <footer className="n-foot"><div className="oi-wrap"><Logo /><p><Link className="oi-link" to={oi('/creators')}>For creators</Link></p><p>Creator discovery by OnO Creators. Data from Instagram{yt && ' and YouTube'}. {yt && <><a className="oi-link" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube terms</a> <a className="oi-link" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google privacy policy</a></>}</p></div></footer>
    </div>
  );
}

/* ---------- home ---------- */
const SAY = ['Hindi finance creators under ₹75K', 'Beauty creators in Mumbai', 'Real estate, 1 lakh+ followers'];
export function NewHome() {
  const { data, error, retry } = useOi().home;
  const six = (data?.featured || []).slice(0, 6), star = six[0], faces = data?.faces || {}, cats = data?.categories || [];
  const of = (k) => (faces[k.category]?.length && !k.includes ? faces[k.category] : (k.includes || []).map((c) => faces[c]?.[0]).filter(Boolean)).slice(0, 3);
  return (
    <main className="oi-wrap n-home">
      <section className="n-hero">
        <div>
          <h1>Find the right creator for your brand</h1>
          <p>Tell us what you need in English, Hindi or Hinglish. You see real people with real numbers.</p>
          <BriefBox />
          <div className="n-say">{SAY.map((x) => <Link key={x} to={briefPath(x)}>{x}</Link>)}</div>
          {error && <Trouble error={error} retry={retry} />}
        </div>
        <div className="n-wall">{[0, 1, 2].map((col) => <div key={col}>{six.filter((_, i) => i % 3 === col).map((c) => (
          <Link key={c.id} to={`${OI}/creator/${c.id}`} aria-label={`${c.name}, ${c.category}, ${fmt(c.followers)} followers`}><span><Face c={c} /></span><b>{c.name}</b>{fmt(c.followers)}, {c.category}</Link>))}</div>)}</div>
      </section>

      <section className="n-sec">
        <h2>Choose a category</h2>
        {data?.total > 0 && <p>{data.total.toLocaleString('en-IN')} creators from Instagram{data.youtube ? ' and YouTube' : ''}{data.updatedAt > 0 && `, last updated ${date(data.updatedAt * 1000)}`}.</p>}
        {data && !data.total && <p>The creator list is being built. The first creators appear within the hour.</p>}
        <ul className="n-cats">{cats.map((k) => <li key={k.category}><Link to={`${OI}/search?category=${encodeURIComponent(k.category)}`}><span className="n-faces" aria-hidden="true">{of(k).map((c) => <i key={c.id}><Face c={c} /></i>)}</span><b>{k.category}</b>{k.n.toLocaleString('en-IN')} creator{k.n === 1 ? '' : 's'}</Link></li>)}</ul>
      </section>

      <section className="n-sec">
        <h2>How it works</h2>
        <ol className="n-steps">
          <li><h3>Search</h3><p>Write your brief in <Link to={oi('/smart')}>Smart search</Link>, or browse everyone in <Link to={oi('/search')}>Discovery</Link>.</p></li>
          <li><h3>Choose</h3><p>Save creators to a <Link to={oi('/lists')}>list</Link> for your campaign and <Link to={oi('/compare')}>compare</Link> three side by side.</p></li>
          <li><h3>Send to OnO</h3><p>The OnO team speaks to the creators, confirms the rates and runs the campaign.</p></li>
        </ol>
      </section>

      <section className="n-score">
        {star && <Link to={`${OI}/creator/${star.id}`}><ScoreRing c={star} size={220} /><span>{star.name}, {star.category}</span></Link>}
        <div><h2>One score you can understand</h2><p>The OnO Score is out of 100 and has 7 parts. A hollow part means we do not have that information yet, so it never counts against the creator.</p>
          <ul>{SCORE_PARTS.map((p) => <li key={p.key}><span>{p.label}</span><b>{p.weight}</b></li>)}</ul></div>
      </section>
    </main>
  );
}

/* ---------- discovery: filters across the top, photos below ---------- */
export function NewDiscovery() {
  const d = useDiscovery(), { home } = useOi(), { yt, f, set, setSp, keys, plural, data, error, loading, want, total, max, list, open, setOpen, view, show } = d;
  const plus = (v) => `${fmt(+v)}+`, share = (v) => `${v}% or more`, upto = (v) => `Up to ${fmt(+v)}`, rupee = (v) => `Up to ${inr(+v)}`, check = (v) => `${v} or more`;
  const hidden = ['sub', 'gender', 'tier', 'fmax', 'views', 'er', 'auth', 'women', 'age', 'growth', 'cpv', 'cpe', 'brand'].filter((k) => f[k]).length;
  return (
    <main className="oi-wrap n-page">
      <div className="oi-head"><div><h1>Discovery</h1><p>Browse every creator and narrow the list with filters.</p></div><NameSearch key={f.q} q={f.q} find={(q) => set({ q })} /></div>
      <div className="n-filters">
        {yt && <Pick label="Platform" any="Both" value={f.platform} onChange={(v) => set({ platform: v })} options={Object.entries(PLATFORM)} />}
        <Pick label="Category" any="All" value={f.category} onChange={(v) => set({ category: v, sub: '' })} options={Object.keys(CATEGORIES)} />
        <Pick label="City" any="All India" value={f.city} onChange={(v) => set({ city: v })} options={[...new Set([...TIER1, ...TIER2, ...(f.city ? [f.city] : [])])].sort()} />
        <Pick label="Language" any="Any" value={f.language} onChange={(v) => set({ language: v })} options={LANGUAGES} />
        <Pick label="Followers" any="Any" value={f.fmin} onChange={(v) => set({ fmin: v })} options={withValue(steps([1e4, 5e4, 1e5, 25e4, 5e5, 1e6], plus), f.fmin, plus)} />
        <Pick label="Rate a post" any="Any" value={f.rate} onChange={(v) => set({ rate: v })} options={withValue(steps([1e4, 25e3, 5e4, 75e3, 1e5, 25e4], rupee), f.rate, rupee)} />
        {open && <>
          {f.category && <Pick label="Subcategory" any={`All ${f.category}`} value={f.sub} onChange={(v) => set({ sub: v })} options={CATEGORIES[f.category] || []} />}
          <Pick label="City size" any="Any" value={f.tier} onChange={(v) => set({ tier: v })} options={[['1', 'Tier 1'], ['2', 'Tier 2'], ['3', 'Tier 3']]} />
          <Pick label="Followers up to" any="Any" value={f.fmax} onChange={(v) => set({ fmax: v })} options={withValue(steps([5e4, 1e5, 5e5, 1e6], upto), f.fmax, upto)} />
          <Pick label="Typical views" any="Any" value={f.views} onChange={(v) => set({ views: v })} options={withValue(steps([1e4, 5e4, 1e5, 5e5], plus), f.views, plus)} />
          <Pick label="Engagement" any="Any" value={f.er} onChange={(v) => set({ er: v })} options={withValue(steps([1, 2, 3, 4, 6], share), f.er, share)} />
          <Pick label="Real followers (no fakes)" any="Any" value={f.auth} onChange={(v) => set({ auth: v })} options={withValue([[70, 'Good (70+)'], [80, 'Very good (80+)'], [90, 'Best (90+)']].map(([v, t]) => [String(v), t]), f.auth, (v) => `${v} or more`)} />
          <Pick label="Creator" any="Anyone" value={f.gender} onChange={(v) => set({ gender: v })} options={[['f', 'Women creators'], ['m', 'Men creators']]} />
          <Pick label="Women in audience" any="Any" value={f.women} onChange={(v) => set({ women: v })} options={withValue(steps([50, 65, 75], share), f.women, share)} />
          <ExtraFilters f={f} set={set} />
        </>}
        <button type="button" className="oi-text" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Fewer filters' : `More filters${hidden ? ` (${hidden} on)` : ''}`}</button>
      </div>
      <div className="oi-bar">
        <h2 aria-live="polite">{!data ? (error ? 'Could not load' : 'Looking for creators') : want && total > want ? `Best ${want} of ${plural(total)}` : plural(total)}</h2>
        {home?.data?.listed > (home?.data?.total || 0) && !keys.length && <p className="oi-listed">Our full list has <b>{home.data.listed.toLocaleString('en-IN')}</b> creators. {Number(home.data.total).toLocaleString('en-IN')} are checked and shown here{home.data.waiting ? `; ${home.data.waiting.toLocaleString('en-IN')} more are being checked and show up here by themselves` : ''}.</p>}
        <div className="oi-seg" role="group" aria-label="Show as">{[['cards', 'Photos'], ['table', 'Table']].map(([k, t]) => <button type="button" key={k} aria-pressed={view === k} onClick={() => show(k)}>{t}</button>)}</div>
        <label className="oi-sort"><span>Sort by</span><select value={f.sort} onChange={(e) => set({ sort: e.target.value })}><option value="score">OnO Score</option><option value="followers">Followers</option><option value="views">Views</option><option value="er">Engagement</option><option value="rate">Lowest rate</option>{home.data?.growth && <option value="growth">Fastest growing</option>}</select></label>
      </div>
      {keys.length > 0 && <div className="n-chips"><Chips {...{ f, set, keys }} /><button type="button" className="oi-text" onClick={() => setSp({})}>Clear all</button></div>}
      <Notes {...d} />
      <div className={loading ? 'oi-wait' : ''} aria-busy={loading}>{view === 'table' && list.length > 0 ? <Table list={list} /> : <div className="oi-grid">{list.map((c) => <Card key={c.id} c={c} />)}</div>}</div>
      {d.moreErr && <p className="oi-err">{d.moreErr}</p>}
      {data && max > list.length && <button type="button" className="oi-btn line oi-more" onClick={d.showMore} disabled={d.busy}>{d.busy ? 'Loading' : `Show ${Math.min(24, max - list.length)} more`}</button>}
    </main>
  );
}

/* ---------- profile ---------- */
export function NewProfile() {
  const { id } = useParams(), { data, error, retry } = useLoad(`/creator/${id}`), go = useNavigate(), loc = useLocation(), { contact } = useOi();
  if (error?.status === 404) return <main className="oi-wrap oi-missing"><h1>This creator is not here</h1><p>The link may be old. Search by name or category to find them.</p><Link className="oi-btn" to={oi('/search')}>Search creators</Link></main>;
  if (!data) return <main className="oi-wrap oi-missing" aria-busy={!error}>{error ? <Trouble error={error} retry={retry} /> : <p>Opening the profile</p>}</main>;
  const c = data.creator, one = nounOf(c), main = c.formats?.[c.formats?.main], range = c.rateRange, n = partsOf(c).filter((p) => p.value != null).length;
  return (
    <main className="oi-wrap n-page">
      <button type="button" className="oi-text oi-back" onClick={() => (loc.state?.from ? go(-1) : go(oi('/search')))}><Icon name="back" size={16} />Back to creators</button>
      <header className="n-id">
        <div className="n-id-photo"><Face c={c} /><PlatformMark p={c.platform} /></div>
        <div><h1>{c.name}</h1>
          <p><a className="oi-link" href={c.url} target="_blank" rel="noreferrer">{c.username ? `@${c.username}` : 'Channel'}</a> on {PLATFORM[c.platform]}. {[c.subcategory || c.category, c.language, c.city].filter(Boolean).join(', ')}.</p>
          {c.bio && <p className="oi-bio">{c.bio}</p>}
          <div className="oi-actions"><button type="button" className="oi-btn" onClick={() => contact([c])}>Get in touch</button><SaveButton c={c} text /><CompareButton c={c} big /></div></div>
        <div className="n-id-score"><ScoreRing c={c} size={132} /><p>{c.score == null ? 'Not enough posts to score' : `OnO Score, from ${n} of ${SCORE_PARTS.length} parts`}</p></div>
      </header>
      <dl className="n-facts">{[[fansOf(c), fmt(c.followers)], [`Typical views a ${one}`, fmt(c.medianViews)], main && [`Best ${one}`, fmt(main.best)], ['Engagement', c.engagement == null ? 'Likes hidden' : pct(c.engagement)], c.noPaid ? ['Paid promotion', <span className="oi-nopaid">Not for paid promotion</span>] : [`${c.rateOwn ? 'Rate' : 'Estimated rate'} a ${one}`, range ? (range[0] === range[1] ? inr(range[0]) : `${inr(range[0])} to ${inr(range[1])}`) : 'On request']].filter(Boolean).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <ProfilePanels c={c} />
      <section className="n-parts"><h2>What the score is made of</h2><ScoreList c={c} /></section>
      {c.updatedAt && <p className="oi-note">Read from {PLATFORM[c.platform]} on {date(c.updatedAt * 1000)}. Typical views are the middle value of the last {main?.n || c.posts.length} {one}s that are at least 3 days old. Engagement is likes and comments for every 100 {fansOf(c).toLowerCase()}.</p>}
      {data.similar.length > 0 && <section className="oi-alike"><h2>Similar creators</h2><div className="oi-grid four">{data.similar.map((x) => <Card key={x.id} c={x} />)}</div></section>}
    </main>
  );
}

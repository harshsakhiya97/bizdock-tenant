// OnO Intelligence: the pieces every tab uses (photo, score ring, card, brief box) and the shared state.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { parseBrief } from './parse.js';
import { PLATFORM, activeKeys, call, fmt, inr, partsOf, pct, photo, OI, oi } from './data.js';

export const Ctx = createContext(null);
export const useOi = () => useContext(Ctx);
export const FONTS = 'https://fonts.googleapis.com/css2?family=Gabarito:wght@500;600;700;800&family=Instrument+Sans:wght@400;500;600;700&display=swap';
export const toQuery = (f) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v !== '' && v != null && !(k === 'sort' && v === 'score')) p.set(k, v); return p.toString(); };
// what the brand searched last in this visit: sent with the request so OnO knows the need
export const lastBrief = (v) => { try { if (v) sessionStorage.setItem('onoin_brief', v); return sessionStorage.getItem('onoin_brief') || ''; } catch { return v || ''; } };

// A brief in words opens Smart search. One exact name or handle opens Discovery, which can also read a new account live.
export const briefPath = (t) => { const f = parseBrief(t), only = activeKeys(f); return only.length === 1 && f.q ? `${OI}/search?${toQuery({ q: f.q })}` : `${OI}/smart?brief=${encodeURIComponent(t.trim())}`; };

/* ---------- small pieces ---------- */
// The creator's own profile photo. If it does not load: their initials, never somebody else's face.
const TINT = [['#d9f99d', '#285c14'], ['#a7f3d0', '#0b5a42'], ['#bfdbfe', '#1f3f94'], ['#fde68a', '#7a4a06'], ['#ddd6fe', '#4a2f9c'], ['#fecdd3', '#8f2540']];
export function Face({ c }) {
  const [bad, setBad] = useState(false), src = photo(c), [bg, ink] = TINT[c.id % TINT.length];
  useEffect(() => setBad(false), [src]);
  if (src && !bad) return <img className="oi-pt" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
  return <span className="oi-pt oi-initials" style={{ background: bg, color: ink }} aria-hidden="true"><svg viewBox="0 0 100 100"><text x="50" y="53" textAnchor="middle" dominantBaseline="middle">{[...String(c.name || c.username).replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2)].map((w) => [...w][0]).join('').toUpperCase()}</text></svg></span>;
}
export const Trouble = ({ error, retry }) => <div className="oi-loose" role="alert"><p>{error.message}</p><button type="button" onClick={retry}>Try again</button></div>;
export const fansOf = (c) => (c.platform === 'youtube' ? 'Subscribers' : 'Followers');
const PATHS = {
  search: 'M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15ZM16 16l5 5', mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5 11a7 7 0 0 0 14 0M12 18v3', save: 'M6 4h12v17l-6-4.5L6 21Z', stop: 'M7 7h10v10H7Z',
  close: 'M5 5l14 14M19 5L5 19', filter: 'M4 7h16M7 12h10M10 17h4', back: 'M14 5l-7 7 7 7', check: 'M5 12.5l4.5 4.5L19 7.5', alert: 'M12 4l9 16H3ZM12 10v4M12 17v.5', compare: 'M8 4v16M16 4v16M3 8h5M16 8h5M3 13h5M16 13h5', plus: 'M12 5v14M5 12h14',
  home: 'M4 11.5 12 4l8 7.5V20h-5.5v-5h-5v5H4Z', grid: 'M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM13 13h7v7h-7Z', spark: 'M12 3l2.2 6.3L20.5 12l-6.3 2.7L12 21l-2.2-6.3L3.5 12l6.3-2.7Z', tag: 'M4 4h8l8 8-8 8-8-8ZM8.5 8.5v.01',
};
export const Icon = ({ name, size = 20, fill }) => <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
export const PlatformMark = ({ p }) => (
  <span className={`oi-plat ${p}`} role="img" aria-label={PLATFORM[p]}>
    {p === 'instagram'
      ? <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="3" y="3" width="18" height="18" rx="5.5" /><circle cx="12" cy="12" r="4.2" /><circle cx="17.3" cy="6.7" r=".6" fill="currentColor" /></svg>
      : <svg viewBox="0 0 24 24" width="17" height="17"><rect x="1.5" y="5" width="21" height="14" rx="4.5" fill="currentColor" /><path d="M10 9l5.4 3L10 15Z" fill="#fff" /></svg>}
  </span>
);

// The O of OnO is the score: 7 arcs sized by weight. A filled arc shows how good that part is, a hollow arc is not counted yet.
export function ScoreRing({ c, size = 48, light }) {
  const parts = partsOf(c), R = 42, C = 2 * Math.PI * R, gap = 5;
  let at = 0;
  return (
    <span className={`oi-ring ${light ? 'light' : ''}`} style={{ width: size, height: size }} role="img" aria-label={c.score == null ? 'No OnO Score yet' : `OnO Score ${c.score} out of 100`}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-90 50 50)" fill="none" strokeWidth="11">
        {parts.map((p) => {
          const len = (p.weight / 100) * C - gap, off = -at; at += (p.weight / 100) * C;
          return <g key={p.key}><circle cx="50" cy="50" r={R} className="track" strokeDasharray={`${len} ${C}`} strokeDashoffset={off} />
            {c.score != null && p.value != null && <circle cx="50" cy="50" r={R} className="val" strokeDasharray={`${Math.max(1, (len * p.value) / 100)} ${C}`} strokeDashoffset={off} />}</g>;
        })}
      </g></svg>
      <b style={{ fontSize: size * 0.32 }}>{c.score ?? '?'}</b>
    </span>
  );
}
export const Logo = () => <Link to={oi()} className="oi-logo"><svg viewBox="0 0 66 32" width="58" height="28" aria-hidden="true"><g fill="none" strokeWidth="6"><circle cx="15" cy="16" r="11.5" stroke="currentColor" /><path d="M31 27V17a5 5 0 0 1 10 0v10" stroke="currentColor" strokeWidth="5" /><circle cx="52" cy="17" r="8" stroke="#84cc16" strokeWidth="5" /></g></svg><span>OnO Intelligence</span></Link>;

export function SaveButton({ c, text }) {
  const { saved, toggle } = useOi(), on = saved.includes(c.id);
  return <button type="button" className={`${text ? 'oi-btn line' : 'oi-save'} ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${on ? 'Remove from cart' : 'Add to cart'}: ${c.name}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(c.id); }}><Icon name="save" size={18} fill={on} />{text && (on ? 'In cart' : 'Add to cart')}</button>;
}
export function SaveText({ c }) {
  const { saved, toggle } = useOi(), on = saved.includes(c.id);
  return <button type="button" className="oi-text" aria-pressed={on} aria-label={`${on ? 'Remove from cart' : 'Add to cart'}: ${c.name}`} onClick={() => toggle(c.id)}>{on ? 'In cart' : 'Add to cart'}</button>;
}
export const Who = ({ c }) => <Link className="oi-who" to={`${OI}/creator/${c.id}`} state={{ from: 'search' }}><span className="oi-face"><Face c={c} /></span><span><b>{c.name}</b>{[c.subcategory || c.category, c.city].filter(Boolean).join(', ')}</span></Link>;
export function CompareButton({ c, big }) {
  const { compare, toggleCompare } = useOi(), on = compare.includes(c.id), full = !on && compare.length >= 3;
  return <button type="button" className={big ? `oi-btn line ${on ? 'on' : ''}` : 'oi-text'} aria-pressed={on} disabled={full} title={full ? 'You can compare 3 creators. Remove one first.' : undefined} aria-label={`${on ? 'Remove from compare' : 'Compare'}: ${c.name}`} onClick={() => toggleCompare(c.id)}>{big && <Icon name="compare" size={18} />}{on ? (big ? 'In compare' : 'Added') : 'Compare'}</button>;
}
export function Card({ c, rank }) {
  return (
    <article className="oi-card">
      <div className="oi-photo">
        <Link to={`${OI}/creator/${c.id}`} aria-label={`Open ${c.name}`} state={{ from: 'search' }}><Face c={c} /></Link>
        <PlatformMark p={c.platform} /><SaveButton c={c} /><div className="oi-photo-score"><ScoreRing c={c} size={50} light /></div>
      </div>
      <Link to={`${OI}/creator/${c.id}`} className="oi-card-body" tabIndex={-1} state={{ from: 'search' }}>
        <h3>{c.name}</h3>
        <p>{[c.subcategory || c.category, c.city].filter(Boolean).join(', ')}</p>
        <dl><div><dt>{fansOf(c)}</dt><dd>{fmt(c.followers)}</dd></div><div><dt>Views</dt><dd>{fmt(c.medianViews)}</dd></div><div><dt>Engagement</dt><dd>{c.engagement == null ? 'Hidden' : pct(c.engagement)}</dd></div></dl>
        <p className="oi-rate">{c.noPaid ? <span className="oi-nopaid">Public figure, not for paid promotion</span> : c.rate ? <>{c.rateOwn ? '' : 'About '}<b>{inr(c.rate)}</b> a post</> : 'Rate on request'}</p>
      </Link>
    </article>
  );
}

/* ---------- brief box: type or speak ---------- */
// Voice: the browser records (up to 30 seconds), the server writes it down. Works in Chrome, Edge, Safari and Firefox.
const MAX_VOICE = 30;
const pickMime = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
const toB64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(blob); });
export function useVoiceSearch(onText) {
  const [state, setState] = useState('idle'), [sec, setSec] = useState(0), [level, setLevel] = useState(0), [err, setErr] = useState(''), ref = useRef({});
  const end = () => { const r = ref.current; clearInterval(r.timer); cancelAnimationFrame(r.raf); r.stream?.getTracks().forEach((t) => t.stop()); r.ctx?.close().catch(() => {}); };
  useEffect(() => () => { ref.current.cancel = true; try { ref.current.rec?.stop(); } catch {} end(); }, []);
  const stop = () => { try { ref.current.rec?.state === 'recording' && ref.current.rec.stop(); } catch {} };
  const start = async () => {
    setErr('');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return setErr('This browser cannot record. Please type your brief.');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { return setErr(e?.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it from the lock icon next to the address, then try again.' : 'No microphone found. Please type your brief.'); }
    const mime = pickMime(), rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : undefined), chunks = [];
    ref.current = { stream, rec };
    rec.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    rec.onstop = async () => {
      const heard = ref.current.heard; end();
      if (ref.current.cancel) return;
      const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
      if (blob.size < 1200 || !heard) { setState('idle'); return setErr('I could not hear you. Speak a little closer to the microphone.'); }
      setState('writing');
      try { const r = await call('/voice', { body: { audio: await toB64(blob), mime: blob.type } }); if (r.text) onText(r.text); else setErr('I could not catch the words. Please try again or type.'); }
      catch (e) { setErr(e.message || 'Voice search failed. Please type your brief.'); }
      setState('idle');
    };
    try { // level meter, so people see the mic is hearing them
      const ctx = new (window.AudioContext || window.webkitAudioContext)(), an = ctx.createAnalyser(), buf = new Uint8Array(128);
      an.fftSize = 256; ctx.createMediaStreamSource(stream).connect(an); ref.current.ctx = ctx;
      const tick = () => { an.getByteTimeDomainData(buf); let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v - 128)); const l = Math.min(1, p / 50); if (l > 0.12) ref.current.heard = true; setLevel(l); ref.current.raf = requestAnimationFrame(tick); };
      tick();
    } catch { ref.current.heard = true; }
    const t0 = Date.now(); setSec(0);
    ref.current.timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); setSec(s); if (s >= MAX_VOICE) stop(); }, 250);
    rec.start(500); setState('recording');
  };
  return { state, sec, level, err, setErr, start, stop };
}
export function BriefBox({ initial = '', compact, onText }) {
  const go = useNavigate();
  const [text, setText] = useState(initial), [err, setErr] = useState('');
  useEffect(() => { setText(initial); }, [initial]);
  useEffect(() => { onText?.(text); }, [text]);
  const submit = (t = text) => { if (!t.trim()) return setErr('Write who you need, or pick an example below.'); setErr(''); go(briefPath(t)); };
  const v = useVoiceSearch((t) => { setText(t); submit(t); }), rec = v.state === 'recording', busy = v.state === 'writing';
  const shown = err || v.err;
  return (
    <form className={`oi-brief ${compact ? 'compact' : ''}`} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="oi-brief-in">
        <textarea rows={compact ? 1 : 2} value={text} aria-label="Who are you looking for?" readOnly={rec || busy} placeholder={rec ? `Listening... ${v.sec}s. Tap the mic again when you finish` : busy ? 'Writing down what you said' : 'Hindi finance creators, 100K+ followers, or an exact @handle'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        <button type="button" className={`oi-mic ${rec ? 'on' : ''}`} disabled={busy} onClick={() => { setErr(''); rec ? v.stop() : v.start(); }} aria-label={rec ? 'Stop and search' : busy ? 'Writing down' : 'Speak your brief'} style={rec ? { boxShadow: `0 0 0 ${2 + Math.round(v.level * 10)}px rgba(150, 214, 60, .45)` } : undefined}>{busy ? <span className="oi-dots" aria-hidden="true">...</span> : <Icon name={rec ? 'stop' : 'mic'} />}</button>
        <button className="oi-btn" aria-label="Find creators" disabled={rec || busy}><Icon name="search" size={18} /><span>Find creators</span></button>
      </div>
      {shown && <p className="oi-err" role="alert">{shown}</p>}
    </form>
  );
}

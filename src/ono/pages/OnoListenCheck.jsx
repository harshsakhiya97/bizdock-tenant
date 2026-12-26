// Fact check (server/onoin-check.js): the facts of a report, or of any news or post, compared with other publishers.
// The result comes from counting separate publishers, and every result shows its links.
import { useState } from 'react';
import { PLAT, Wait, day, useData } from './OnoListen.jsx';
import { api, mode } from '../api.js';

const RESULT = { confirmed: ['Confirmed', 'green'], few: ['Few sources', 'amber'], disputed: ['Disputed', 'hot'], false: ['Called false', 'red'], none: ['Not confirmed', ''] };
const ORDER = ['false', 'disputed', 'none', 'few', 'confirmed'];
const count = (f) => ['confirmed', 'few', 'disputed', 'false', 'none'].map((k) => [k, f.filter((x) => x.result === k).length]).filter(([, n]) => n);
const names = (l) => (l.length > 5 ? `${l.slice(0, 5).join(', ')} and ${l.length - 5} more` : l.join(', '));
const line = (f) => {
  if (f.result === 'false') return `A fact-check desk says this is false: ${names(f.against)}.`;
  if (f.result === 'disputed') return `${f.against.length} publisher${f.against.length === 1 ? '' : 's'} say${f.against.length === 1 ? 's' : ''} something different: ${names(f.against)}.${f.publishers.length ? ` Reported by ${names(f.publishers)}.` : ''}`;
  if (f.near && f.publishers.length < 3) return `${f.publishers.length ? `Reported with the same number by ${f.publishers.length}: ${names(f.publishers)}. ` : ''}${f.near} headline${f.near === 1 ? '' : 's'} report${f.near === 1 ? 's' : ''} the event, but not this number. Check the number.`;
  if (f.publishers.length) return `Reported by ${f.publishers.length} separate publisher${f.publishers.length === 1 ? '' : 's'}: ${names(f.publishers)}.`;
  return f.links.length ? 'Only social media posts say this. No news publisher was found.' : 'No news publisher was found for this.';
};
function Links({ rows }) {
  const [all, setAll] = useState(false), list = all ? rows : rows.slice(0, 3);
  if (!rows.length) return null;
  return <ul className="fc-links">{list.map((e, i) => <li key={i}>{e.v === 'against' && <span className="badge hot">Says different</span>}{e.v === 'near' && <span className="badge">Not the same number</span>}{e.kind === 'checker' && <span className="badge blue">Fact-check desk</span>}<b>{e.who || (e.kind === 'post' ? `A post on ${PLAT[e.source] || 'social media'}` : 'News')}</b>{e.at ? <span className="small muted"> {day(Number(e.at))}</span> : null}<br />{e.url ? <a href={e.url} target="_blank" rel="noreferrer">{e.title}</a> : e.title}</li>)}
    {rows.length > 3 && <li className="no-print"><button type="button" className="ol-link small" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length} sources`}</button></li>}</ul>;
}
function Facts({ c }) {
  const facts = [...(c.result?.facts || [])].sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result)), num = c.result?.numbers;
  return <>
    {facts.length > 0 ? <p className="fc-sum">{count(facts).map(([k, n]) => <span key={k} className={`badge ${RESULT[k][1]}`}>{n} {RESULT[k][0].toLowerCase()}</span>)}</p> : <p className="muted">There is no fact here that news can confirm or deny. It is only opinion, mood or counts.</p>}
    {facts.map((f, i) => <article key={i} className="ol-post"><p><span className={`badge ${RESULT[f.result][1]}`}>{RESULT[f.result][0]}</span> <b>{f.fact}</b></p><p>{line(f)}{f.why && ` ${f.why}`}</p><Links rows={f.links} /></article>)}
    {num?.n > 0 && <article className="ol-post"><p><span className={`badge ${num.bad.length ? 'hot' : 'green'}`}>{num.bad.length ? 'Numbers to check' : 'Numbers match'}</span> <b>{num.bad.length ? `${num.bad.length} of the ${num.n} numbers in this report ${num.bad.length === 1 ? 'is' : 'are'} not in our counts or posts` : `All ${num.n} numbers in this report are in our counts or posts`}</b></p>{num.bad.length > 0 && <ul>{num.bad.map((b, i) => <li key={i}><b>{b.number}</b> in: {b.line}</li>)}</ul>}</article>}
  </>;
}
const How = () => <p className="small muted fc-how"><b>Confirmed</b>: 3 or more separate news publishers report it and none says different. <b>Few sources</b>: 1 or 2 publishers. <b>Disputed</b>: a publisher says something different. <b>Called false</b>: a fact-check desk says so. <b>Not confirmed</b>: no publisher found. Headlines are compared by AI, so open the links before you use an important fact.</p>;
const BUSY = ['waiting', 'working'];

/* ---------- in a report ---------- */
export function ReportCheck({ id, check: c, base, reload }) {
  const [msg, setMsg] = useState(''), start = async () => { setMsg(''); try { await api(`${base}/listen/checks`, { method: 'POST', body: { report: id } }); reload(); } catch (e) { setMsg(e.message); } };
  const again = !mode.readOnly && !BUSY.includes(c?.status) && <button type="button" className="btn btn-sm no-print" onClick={start}>{c ? 'Check again' : 'Check the facts'}</button>;
  return <section><div className="ol-head-row"><div><h3>Fact check</h3><p className="small muted">{!c ? 'This report is not checked yet.' : BUSY.includes(c.status) ? 'Checking the facts with other news publishers. This takes a minute or two.' : c.status === 'failed' ? `The check is not finished. ${c.error || ''}` : `Checked with other news publishers and fact-check desks, ${day(c.at)}.`}</p></div>{again}</div>
    {msg && <div className="alert error">{msg}</div>}{c?.status === 'done' && <><Facts c={c} /><How /></>}</section>;
}
// one short line for the list of reports
export function CheckTag({ c }) {
  if (!c) return <span className="small muted">Not checked</span>;
  if (c.status !== 'done') return <span className="small muted">{c.status === 'failed' ? 'Tried again soon' : 'Checking'}</span>;
  if (!c.total) return <span className="small muted">No facts to check</span>;
  const bad = c.disputed + c.false;
  return <><span className={`badge ${bad ? 'hot' : c.confirmed === c.total ? 'green' : 'amber'}`}>{c.confirmed} of {c.total} confirmed</span>{bad > 0 && <span className="badge hot">{bad} disputed</span>}</>;
}

/* ---------- the Fact check tab: any news, any source ---------- */
export function Checks({ base, w }) {
  const { d, err, load } = useData(`${base}/listen/checks?watch=${w.id}`, 8000), [text, setText] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const send = async (e) => { e.preventDefault(); setBusy(true); setMsg(''); try { await api(`${base}/listen/checks`, { method: 'POST', body: { watch: w.id, text } }); setText(''); load(); } catch (x) { setMsg(x.message); } setBusy(false); };
  return <>
    <form className="card ol-form" onSubmit={send}><h3>Fact check</h3><p className="muted">Paste a headline, a news text or a forwarded message. It is compared with news publishers and fact-check desks. To check a collected post, open Posts and press Fact check on it.</p>
      <label>Text to check <textarea name="text" rows={3} maxLength={1500} required value={text} onChange={(e) => setText(e.target.value)} /></label>{msg && <div className="alert error">{msg}</div>}<div><button className="btn btn-primary btn-sm" disabled={busy || text.trim().length < 15}>{busy ? 'Starting' : 'Check it'}</button></div></form>
    {!d ? <Wait err={err} /> : d.checks.length ? <>{d.checks.map((c) => <section key={c.id} className="card"><p className="small muted">{c.item ? 'A collected post' : 'Pasted text'}, {day(c.created_at)}{c.created_by && `, by ${c.created_by}`}</p><p className="fc-text">{c.text.length > 400 ? `${c.text.slice(0, 400)}…` : c.text}</p>{BUSY.includes(c.status) ? <p className="muted">Checking. This takes a minute or two.</p> : c.status === 'failed' ? <div className="alert warn">{c.error}</div> : <Facts c={c} />}</section>)}<How /></> : <section className="card"><p className="muted">Nothing checked by hand yet. The facts of every report are checked by themselves: open a report to see them.</p></section>}
  </>;
}
// on a collected post
export function CheckPost({ id, base }) {
  const [s, setS] = useState('');
  return s ? <span className="small muted" role="status">{s}</span> : <button type="button" className="btn btn-sm" onClick={() => api(`${base}/listen/checks`, { method: 'POST', body: { item: id } }).then(() => setS('Checking. See the Fact check tab.')).catch((e) => setS(e.message))}>Fact check</button>;
}

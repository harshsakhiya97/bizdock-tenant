// Creators & Data and Category Rates, as in the old OnO team panel.
import Iclub from './OnoIclub.jsx';
import { useEffect, useState } from 'react';
import { api } from '../api.js';

const when = (s) => (s ? new Date(`${String(s).replace(' ', 'T')}Z`).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const short = (v) => (v == null ? '-' : v >= 1e5 ? `${+(v / 1e5).toFixed(1)} L` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : v);

const JOB = { oi_find: 'Find creators', oi_tag: 'Sort by category', oi_ig: 'Read Instagram', oi_cm: 'Read Instagram (fast)', oi_yt: 'Read YouTube', oi_audience: 'Read audience', oi_score: 'Score', oi_gender: 'Creator gender' };
const jobText = (j) => { if (j.error) return j.error; let r = {}; try { r = JSON.parse(j.result || '{}'); } catch {} return r.error || (r.limited ? 'Instagram hourly limit reached, continues later' : ['n', 'done', 'synced', 'read', 'scored'].filter((k) => typeof r[k] === 'number').map((k) => `${r[k]} ${{ n: 'found', done: 'sorted', synced: 'read', read: 'with audience', scored: 'scored' }[k]}`).join(', ')) || j.progress || ''; };
export function Data({ adm, isAdmin, boss }) {
  const [d, setD] = useState(null), [msg, setMsg] = useState('');
  const load = () => api(`${adm}/status`).then(setD).catch((e) => setMsg(e.message));
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  if (!d) return msg ? <div className="alert error">{msg}</div> : <div className="spinner" />;
  // every account we have, also the ones not read yet or left out as a brand or media page (only deleted accounts are not counted)
  const all = (p) => d.by.filter((x) => x.platform === p && x.status !== 'gone').reduce((s, x) => s + Number(x.n), 0);
  const live = (p) => d.live.find((x) => x.platform === p)?.n || 0, sum = (k) => d.by.filter((x) => x.status === 'ok').reduce((s, x) => s + x[k], 0), total = live('ig') + (d.youtube ? live('yt') : 0), known = d.tiers.filter((t) => t.tier).reduce((s, t) => s + t.n, 0);
  const run = async () => { setMsg(''); try { await api(`${adm}/run`, { method: 'POST' }); setMsg(d.limitUntil > 0 ? 'Started what is possible now. The rest waits for Meta.' : 'Started. New numbers appear here in a few minutes.'); load(); } catch (e) { setMsg(e.message); } };
  const tube = async () => { setMsg(''); try { await api(`${adm}/settings`, { method: 'PUT', body: { youtube: !d.youtube } }); setMsg(d.youtube ? 'YouTube is off. Only Instagram creators show on the site.' : 'YouTube is on. Its creators show on the site again.'); load(); } catch (e) { setMsg(e.message); } };
  const theme = async (on) => { setMsg(''); setD({ ...d, look: on ? 'new' : 'now' }); try { await api(`${adm}/settings`, { method: 'PUT', body: { look: on ? 'new' : 'now' } }); setMsg(on ? 'The site now shows the new theme to everybody.' : 'The site shows the current theme again.'); } catch (e) { setMsg(e.message); } load(); };
  const power = async () => { try { await api(`${adm}/settings`, { method: 'PUT', body: { enabled: !d.enabled } }); load(); } catch (e) { setMsg(e.message); } };
  return <>
    {msg && <div className="alert info">{msg}</div>}
    {!d.connections.search && <div className="alert warn">Instagram creator search is off. Add the Meta Creator Discovery token and brand account ID in the database settings. Until then new Instagram creators are not found.</div>}
    {!d.connections.reels && <div className="alert warn">The Meta (Instagram) token is missing in System Connections, so Instagram posts cannot be read.</div>}
    {d.limitUntil > 0 && <div className="alert info">Meta's hourly limit is used up. Reading starts again by itself at about {new Date(d.limitUntil * 1000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}. Nothing to do here.</div>}
    {Object.entries({ Instagram: d.errors.ig, 'Creator gender': d.errors.gender, YouTube: d.errors.yt, Audience: d.errors.audience, 'Instagram creator marketplace': d.errors.marketplace }).filter(([, v]) => v).map(([k, v]) => <div key={k} className="alert error"><b>{k}:</b> {v}</div>)}
    <div className="stat-grid four">{[['Live on the site', total], ['Instagram', live('ig')], ...(d.youtube ? [['YouTube', live('yt')]] : []), ['With audience data', sum('audience')], ...(d.unread != null ? [['Waiting to be read', d.unread], ['Too few reels to list', d.few]] : []), ['Total Instagram in the list', all('ig')], ...(d.youtube ? [['Total YouTube in the list', all('yt')]] : [])].map(([k, v]) => <div key={k} className="card stat"><div className="stat-label">{k}</div><div className="stat-value">{v.toLocaleString('en-IN')}</div></div>)}</div>
    <section className="card"><div className="page-head"><div><h3>Data work</h3><p className="muted">Runs by itself every 5 minutes. Each creator is read again after 7 days. {d.youtube ? 'Instagram and YouTube are on.' : 'Instagram only: YouTube is switched off.'}</p>{d.meta && <p className="muted">Meta's hourly limit at {new Date(d.meta.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}: calls {d.meta.calls}%, time {d.meta.time}%, processing {d.meta.cpu}% used.{d.meta.hit && ` Meta answered: ${d.meta.hit}`} We stop at 85%.</p>}</div><div><button className="btn btn-primary btn-sm" onClick={run}>Run now</button> <button className="btn btn-sm" onClick={tube}>{d.youtube ? 'Switch YouTube off' : 'Switch YouTube on'}</button> {isAdmin && <><button className="btn btn-sm" onClick={power}>{d.enabled ? 'Pause' : 'Switch on'}</button> <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', margin: '0 6px 0 10px' }}><input type="checkbox" style={{ width: 18, height: 18, margin: 0 }} checked={d.look === 'new'} disabled={!d.look} onChange={(e) => theme(e.target.checked)} />New theme</label> <a href={`${import.meta.env.BASE_URL}ono-in?look=new`} target="_blank" rel="noreferrer">Preview</a></>}</div></div>
      <table className="table"><thead><tr><th>Step</th><th>Status</th><th>Result</th><th>Time</th></tr></thead><tbody>{d.jobs.map((j) => <tr key={j.id}><td>{JOB[j.type]}</td><td>{j.status}</td><td>{jobText(j)}</td><td>{when(j.finished_at || j.created_at)}</td></tr>)}</tbody></table></section>
    <section className="card"><h3>City coverage</h3><p>City is known for {known.toLocaleString('en-IN')} of {total.toLocaleString('en-IN')} creators{known > 0 && <>: {d.tiers.filter((t) => t.tier).map((t) => `tier ${t.tier} ${Math.round((t.n / known) * 100)}%`).join(', ')}</>}. Use only these numbers in the tender.</p>{d.coverage && <table className="table"><tbody>
      <tr><td>Creators who live in a tier 2 or 3 city</td><td><b>{d.coverage.known ? Math.round((d.coverage.small / d.coverage.known) * 100) : 0}%</b></td><td className="muted small">{d.coverage.small} of {d.coverage.known} whose city is known</td></tr>
      <tr><td>Creators whose audience lives mostly in tier 2 or 3 cities</td><td><b>{d.coverage.audN ? Math.round((d.coverage.audSmall / d.coverage.audN) * 100) : 0}%</b></td><td className="muted small">{d.coverage.audSmall} of {d.coverage.audN} with audience data from Instagram</td></tr>
      <tr><td>Tier 2 cities reached (creator or audience there)</td><td><b>{d.coverage.tier2Cities} of {d.coverage.tier2Total}</b></td><td className="muted small">Our list of tier 2 cities</td></tr></tbody></table>}</section>
    {boss && <Iclub adm={adm} />}
    <Import adm={adm} />
    <Remove adm={adm} />
  </>;
}
// Add many creators at once: one on each line, "username, followers, category, city". Only the username is needed.
function Import({ adm }) {
  const [text, setText] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const rows = text.split('\n').map((l) => l.split(/[,\t]/).map((x) => x.trim())).filter((x) => x[0]).map(([username, followers, category, city]) => ({ username, followers, category, city }));
  const go = async (e) => { e.preventDefault(); setBusy(true); setMsg(''); try { const r = await api(`${adm}/creators/import`, { method: 'POST', body: { rows } }); setMsg(`${r.added} new creators added, ${r.known} were already here${r.bad ? `, ${r.bad} lines could not be read` : ''}. They show on the site after their Instagram numbers are read (a few hours, as Meta allows).`); setText(''); } catch (x) { setMsg(x.message); } setBusy(false); };
  return <section className="card"><h3>Add creators from a list</h3><p className="muted">Paste one creator on each line: <b>username, followers, category, city</b>. Only the username is needed; a profile link also works. Copy from Google or Excel.</p>
    <form onSubmit={go}><textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'foodwithpooja, 250000, Food, Indore\nhttps://www.instagram.com/marathi_finance/'} aria-label="Creators, one on each line" />
      <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} disabled={busy || !rows.length}>{busy ? 'Adding' : `Add ${rows.length || ''} creators`}</button></form>{msg && <p className="small" role="status">{msg}</p>}</section>;
}
function Remove({ adm }) {
  const [v, setV] = useState(''), [msg, setMsg] = useState('');
  const go = async (e) => { e.preventDefault(); const id = v.match(/(\d+)\/?$/)?.[1]; if (!id) return setMsg('Paste the profile link, for example .../ono-in/creator/125'); try { await api(`${adm}/creators/${id}/hide`, { method: 'POST', body: {} }); setMsg('Removed from the site.'); setV(''); } catch (x) { setMsg(x.message); } };
  return <section className="card"><h3>Remove a creator</h3><form onSubmit={go}><label>Profile link on this site <input value={v} onChange={(e) => setV(e.target.value)} placeholder=".../ono-in/creator/125" /></label><button className="btn btn-sm" style={{ marginTop: 10 }}>Remove from site</button></form>{msg && <p className="small" role="status">{msg}</p>}</section>;
}
export function Setup({ adm, isAdmin }) {
  const [d, setD] = useState(null), [cpv, setCpv] = useState({}), [shared, setShared] = useState([]), [msg, setMsg] = useState('');
  useEffect(() => { api(`${adm}/status`).then((x) => { setD(x); setCpv(x.cpv); setShared(x.shared || []); }).catch((e) => setMsg(e.message)); }, []);
  const save = async (body, ok) => { setMsg(''); try { await api(`${adm}/settings`, { method: 'PUT', body }); setMsg(ok); } catch (e) { setMsg(e.message); } };
  if (!d) return msg ? <div className="alert error">{msg}</div> : <div className="spinner" />;
  return <>
    {msg && <div className="alert info" role="status">{msg}</div>}
    <section className="card"><h3>Rupees for one view</h3><p className="muted">Estimated rate = typical views x this number.{d.cpvDefault && ' These are starting values. Replace them with OnO\'s own numbers.'}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>{Object.keys(cpv).map((k) => <label key={k}>{k}<input type="number" step="0.01" min="0.01" value={cpv[k]} onChange={(e) => setCpv({ ...cpv, [k]: e.target.value })} /></label>)}</div>
      <button className="btn btn-primary btn-sm" style={{ marginTop: 14 }} onClick={() => save({ cpv }, 'Saved. Rates and scores update in a few minutes.')}>Save rates</button></section>
    {isAdmin && <section className="card"><h3>Who sees the leads</h3><p className="muted">The admin always does. Tick a company to show the lead inbox in its login too.</p>{d.companies.map((c) => <label key={c.id} className="check"><input type="checkbox" checked={shared.includes(c.id)} onChange={(e) => setShared(e.target.checked ? [...shared, c.id] : shared.filter((x) => x !== c.id))} />{c.name}</label>)}<button className="btn btn-primary btn-sm" onClick={() => save({ shared }, 'Saved.')}>Save access</button></section>}
  </>;
}

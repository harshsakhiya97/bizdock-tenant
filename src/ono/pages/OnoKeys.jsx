// OnO Intelligence > Integrations: OnO's own API keys. A saved key is used for all OnO work;
// an empty one means the key moved from the old system is used. Saved keys are shown masked; Copy puts the full key on the clipboard.
import { useEffect, useState } from 'react';
import { api } from '../api.js';

const USING = {
  onO: ['ok', "OnO's own key is in use"],
  aiemp: ['soft', "Using the key moved from the old system"],
  none: ['off', 'Not set anywhere: this part is off'],
};

function Row({ k, adm, onSaved }) {
  const [v, setV] = useState(''), [busy, setBusy] = useState(''), [msg, setMsg] = useState(null);
  const [tone, label] = USING[k.using];
  const act = async (what) => {
    setBusy(what); setMsg(null);
    try {
      if (what === 'copy') { const r = await api(`${adm}/keys/copy`, { method: 'POST', body: { key: k.key } }); await navigator.clipboard.writeText(r.value); setMsg(['info', 'Copied the full key. Paste it only where it is needed, never in a chat.']); }
      else if (what === 'test') { const r = await api(`${adm}/keys/test`, { method: 'POST', body: { key: k.key, value: v } }); setMsg(['info', r.message]); }
      else {
        const r = await api(`${adm}/keys`, { method: 'POST', body: { values: { [k.key]: what === 'remove' ? '-' : v } } });
        setV(''); onSaved(r.keys); setMsg(['info', what === 'remove' ? "Removed. The key moved from the old system is used now." : 'Saved. OnO uses this key from the next step (within a few minutes).']);
      }
    } catch (e) { setMsg(['error', e.message]); }
    setBusy('');
  };
  return <li className="ok-row">
    <div className="ok-head"><div><b>{k.label}</b><p className="small muted">{k.use}</p></div><span className={`ok-pill ${tone}`}>{label}</span></div>
    {k.set && <p className="small ok-saved">Saved here: <code>{k.shown}</code>{!k.text && <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => act('copy')} title="Copies the full key, it is not shown on screen">{busy === 'copy' ? 'Copying' : 'Copy full key'}</button>}</p>}
    <div className="ok-form">
      <input type={k.text ? 'text' : 'password'} autoComplete="off" spellCheck="false" value={v} onChange={(e) => setV(e.target.value)} placeholder={k.set ? 'Paste a new value to replace it' : 'Paste here. Empty = the key from the old system'} aria-label={k.label} />
      <button type="button" className="btn btn-primary btn-sm" disabled={!v.trim() || !!busy} onClick={() => act('save')}>{busy === 'save' ? 'Saving' : 'Save'}</button>
      {!k.text && <button type="button" className="btn btn-sm" disabled={(!v.trim() && !k.set) || !!busy} onClick={() => act('test')}>{busy === 'test' ? 'Testing' : 'Test'}</button>}
      {k.set && <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => act('remove')}>Remove</button>}
    </div>
    <p className="small muted">Where to get it: {k.how}</p>
    {msg && <div className={`alert ${msg[0]}`} role="status">{msg[1]}</div>}
  </li>;
}

export default function OnoKeys({ adm }) {
  const [keys, setKeys] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api(`${adm}/keys`).then((r) => setKeys(r.keys)).catch((e) => setErr(e.message)); }, [adm]);
  if (err) return <div className="alert error">{err}</div>;
  if (!keys) return <p className="muted">Loading</p>;
  const own = keys.filter((k) => k.set).length;
  return <div className="ok">
    <section className="card"><h3>Your own API keys</h3>
      <p>OnO Intelligence uses these services. Save OnO's own key here and all OnO work (creators, Listening, AI reading) uses it, and its cost goes to OnO's account. Leave one empty and the key moved from the old system is used.</p>
      <p className="small muted">{own ? `${own} of ${keys.length} saved here.` : 'Nothing saved here yet: everything uses the keys from the old system.'} Keys are kept on the server and only shown masked. Never send a key in chat or email.</p></section>
    <ul className="ok-list">{keys.map((k) => <Row key={k.key} k={k} adm={adm} onSaved={setKeys} />)}</ul>
  </div>;
}

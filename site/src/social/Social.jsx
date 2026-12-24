// /ono-social: Listening for people without a login. It asks for a PIN, then shows the CRM's Listening pages only for reading.
// The PIN is checked by the server (ono-api, server/social.js). It is asked again each time the page is opened in a new tab.
import { useEffect, useState } from 'react';
import { Shadow } from '../../../src/ono/Shadow.tsx';
import { api, mode } from '../../../src/ono/api.js';
import Listen from '../../../src/ono/pages/OnoListen.jsx';
import { FONTS, Logo } from '../onoin/ui.jsx';
import './social.css';

const KEY = 'ono_social';
const read = () => { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } };
const keep = (t) => { try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* private window: the PIN is asked again after a reload */ } };
// the token begins with the time it ends
const alive = (t) => Number(t.split('.')[0]) > Date.now() / 1000;


mode.readOnly = true;
mode.login = async () => read() || mode.token;

function Pin({ done, note }) {
  const [pin, setPin] = useState(''), [show, setShow] = useState(false), [err, setErr] = useState(note), [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    if (!pin.trim() || busy) return;
    setBusy(true); setErr('');
    try { done((await api('/oi-social/open', { method: 'POST', body: { pin: pin.trim() } })).token); }
    catch (x) { setErr(x.message); setPin(''); setBusy(false); }
  };
  return (
    <main className="ons-gate">
      <form onSubmit={send}>
        <Logo />
        <h1>Listening</h1>
        <p>What people say in public: news, YouTube, Instagram, X and more.</p>
        <label htmlFor="ons-pin">Enter the PIN to open this page</label>
        <div className="ons-in">
          <input id="ons-pin" autoFocus type={show ? 'text' : 'password'} value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={60} aria-invalid={!!err} aria-describedby={err ? 'ons-err' : undefined} />
          <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
        </div>
        {err && <p id="ons-err" className="ons-err" role="alert">{err}</p>}
        <button className="ons-go" disabled={busy || !pin.trim()}>{busy ? 'Checking' : 'Open'}</button>
      </form>
    </main>
  );
}

export default function Social() {
  const [open, setOpen] = useState(() => alive(read())), [note, setNote] = useState('');
  useEffect(() => {
    const title = document.title, font = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: FONTS }), robots = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex, nofollow' });
    document.title = 'Listening | OnO Intelligence';
    document.head.append(font, robots);
    mode.expired = () => { if (!read() && !mode.token) return; keep(''); mode.token = ''; setNote('Please enter the PIN again.'); setOpen(false); };
    return () => { document.title = title; font.remove(); robots.remove(); mode.expired = undefined; };
  }, []);
  const lock = () => { keep(''); mode.token = ''; setNote(''); setOpen(false); };
  if (!open) return <div className="ons"><Pin note={note} done={(t) => { keep(t); mode.token = t; setOpen(true); }} /></div>;
  return (
    <div className="ons">
      <header className="ons-top"><Logo /><button type="button" onClick={lock}>Lock</button></header>
      <main className="ons-page"><h1>Listening</h1><p>What people say in public: news, YouTube, Instagram, X and more.</p><Shadow><Listen base="/oi-social" /></Shadow></main>
    </div>
  );
}

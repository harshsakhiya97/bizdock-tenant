// The creator site's server (edge function ono-api), with the CRM's login. The server checks the person's access on every call.
// The same pages are also on the site at /ono-social, opened with a PIN: there `mode.login` gives the PIN's token (site/src/social).
const BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ono-api`;
export const media = (u) => (u && u.startsWith('/api/') ? `${BASE}${u.slice(4)}` : u);

// readOnly: only looking, no button that changes something
export const mode = { readOnly: false, login: async () => '', token: '' };

export async function api(path, { method = 'GET', body } = {}) {
  const token = await mode.login();
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers: { 'Content-Type': 'application/json', 'x-region': 'ap-south-1', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Server is not reachable. Please check your internet and try again.');
  }
  const d = await res.json().catch(() => ({}));
  if (res.status === 401) mode.expired?.();
  if (!res.ok) throw Object.assign(new Error(d.error || `Error ${res.status}`), { status: res.status });
  return d;
}

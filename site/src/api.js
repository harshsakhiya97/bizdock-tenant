// The creator site's server: the edge function ono-api (bizdock repo, supabase/functions/ono-api).
const BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ono-api`;
export const apiUrl = (path) => `${BASE}${path}`;
// photos come back as "/api/..." links
export const media = (u) => (u && u.startsWith('/api/') ? `${BASE}${u.slice(4)}` : u);
// run it in Mumbai, next to the database
export const regionHeaders = () => ({ 'x-region': 'ap-south-1' });

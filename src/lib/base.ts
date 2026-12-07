/**
 * The folder the app runs under: the build's folder (e.g. /amiett-kumar/) when opened there, or the site root when the
 * same files are served on the client's own domain (e.g. crm.manifestanything.co.in → this folder).
 */
const built = import.meta.env.BASE_URL // always ends with /
export const APP_BASE = built !== '/' && !window.location.pathname.startsWith(built.replace(/\/$/, '')) ? '/' : built

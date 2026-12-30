/**
 * The folder the app runs under. The build is for /ono-in/admin/ (pride.viralsakhiya.com); the same files are also served
 * at discovery.onocreators.com/admin/, whose root is the /ono-in folder. Elsewhere (a domain of its own): the site root.
 */
const built = import.meta.env.BASE_URL // always ends with /
const path = `${window.location.pathname}/`
/** the build's last folder: /ono-in/admin/ → /admin/ */
const last = `/${built.split('/').filter(Boolean).pop() ?? ''}/`
export const APP_BASE = built === '/' || path.startsWith(built) ? built : path.startsWith(last) ? last : '/'

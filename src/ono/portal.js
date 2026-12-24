// The creator pages live in a shadow root (Shadow.tsx) so their styles and the CRM's never mix: their pop-ups open there too.
let root = null;
export const setPortalRoot = (el) => { root = el; };
export const portalRoot = () => root || document.body;

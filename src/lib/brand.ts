/**
 * The AI calling service's own name is never shown to the workspace: it's "AI Calling" everywhere. Messages that come
 * from the server or were saved on old calls / workflow logs go through this before they're shown.
 */
export const hideVendor = (text: string | null | undefined): string =>
  String(text ?? '')
    .replace(/(?:https?:\/\/)?(?:app\.)?hello\s?rix\.ai\S*/gi, 'the AI calling dashboard')
    .replace(/\bthe hello\s?rix\b/gi, 'the AI calling')
    .replace(/\bhello\s?rix['’]s\b/gi, 'the AI calling service’s')
    .replace(/\bhello\s?rix\b/gi, 'AI calling')

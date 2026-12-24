// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function api(path: string, opts?: { method?: string; body?: unknown }): Promise<any>
export function media(u: string | null | undefined): string | null | undefined
export const mode: { readOnly: boolean; login: () => Promise<string>; expired?: () => void }

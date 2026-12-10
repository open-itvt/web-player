const env = import.meta.env as Record<string, string | boolean | undefined>

export const API_BASE = (env.VITE_API_BASE as string | undefined) ?? 'https://api.itvt.xyz'
export const STREAM_BASE = (env.VITE_STREAM_BASE as string | undefined) ?? 'https://video-itv.itvt.xyz/live'
export const DEFAULT_CHANNEL = 'itvt'
/** ?src=<m3u8> jest dozwolone tylko w dev albo gdy zbudowano z VITE_ALLOW_SRC=1 (nie w produkcji). */
export const ALLOW_SRC = Boolean(env.DEV) || env.VITE_ALLOW_SRC === '1'

export const streamUrl = (slug: string): string => `${STREAM_BASE}/${encodeURIComponent(slug)}/index.m3u8`

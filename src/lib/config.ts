const env = import.meta.env as Record<string, string | boolean | undefined>

/**
 * Zapytania o kanały i EPG idą na ten sam adres co strona (`/api/channels`, `/api/epg`):
 * api.itvt.xyz i epg.itvt.xyz nie wysyłają nagłówków CORS, więc przeglądarka blokuje bezpośrednie
 * wywołania z player-itv.itvt.xyz. Przekierowuje je serwer (rewrites w vercel.json, w dev proxy w vite.config.ts).
 * Ustaw VITE_API_BASE (np. https://api.itvt.xyz), jeśli backend doda CORS albo player stoi gdzie indziej.
 */
export const API_BASE = (env.VITE_API_BASE as string | undefined) ?? ''
export const STREAM_BASE = (env.VITE_STREAM_BASE as string | undefined) ?? 'https://video-itv.itvt.xyz/live'
export const DEFAULT_CHANNEL = 'itvt'
/** ?src=<m3u8> jest dozwolone tylko w dev albo gdy zbudowano z VITE_ALLOW_SRC=1 (nie w produkcji). */
export const ALLOW_SRC = Boolean(env.DEV) || env.VITE_ALLOW_SRC === '1'

/** Master playlista ze wszystkimi jakościami (720p / 480p / 240p). */
export const streamUrl = (slug: string): string => `${STREAM_BASE}/${encodeURIComponent(slug)}/master.m3u8`
/** Playlista pojedynczej jakości (720p) — zapas, gdy kanał nie ma jeszcze mastera. */
export const streamUrlSingle = (slug: string): string => `${STREAM_BASE}/${encodeURIComponent(slug)}/index.m3u8`

/** Publiczny proxy z nagraniami VOD (CORS: *): /vod/<slug>/master.m3u8, /vod/<slug>/thumb.jpg. */
export const VOD_BASE = (env.VITE_VOD_BASE as string | undefined) ?? 'https://assets-vod.itvt.xyz'

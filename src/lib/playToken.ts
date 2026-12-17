import { VOD_BASE } from './config'

/**
 * Adres odtwarzania nagrania dostarczany przez aplikację (wydaje go serwer):
 *   https://assets-vod.itvt.xyz/vod/<slug>/master.m3u8                         — publiczny
 *   https://assets-vod.itvt.xyz/vod/<slug>/t/<payload>.<podpis>/master.m3u8     — podpisany (Exclusive)
 * Player NIE weryfikuje podpisu (nie ma klucza) — robi to Worker proxy. Tu tylko sprawdzamy, że adres
 * wskazuje nasz proxy (żeby player nie był otwartym proxy) i czytamy czas wygaśnięcia.
 */
export interface PlayUrlInfo {
  slug: string
  /** UNIX s; null dla adresu publicznego */
  exp: number | null
  url: string
}

const SIGNED = /^\/vod\/([A-Za-z0-9_.-]+)\/t\/([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\/master\.m3u8$/
const PUBLIC = /^\/vod\/([A-Za-z0-9_.-]+)\/master\.m3u8$/

function b64urlJson(part: string): unknown {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)
  return JSON.parse(atob(b64))
}

export function parsePlayUrl(raw: string, base: string = VOD_BASE): PlayUrlInfo | null {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  const origin = new URL(base)
  if (u.origin !== origin.origin || u.username || u.password || u.search || u.hash) return null

  const pub = PUBLIC.exec(u.pathname)
  if (pub) return { slug: pub[1], exp: null, url: u.toString() }

  const sig = SIGNED.exec(u.pathname)
  if (!sig) return null
  try {
    const payload = b64urlJson(sig[2]) as { s?: unknown; exp?: unknown }
    if (payload.s !== sig[1] || typeof payload.exp !== 'number') return null
    return { slug: sig[1], exp: payload.exp, url: u.toString() }
  } catch {
    return null
  }
}

/** Z samego tokenu (<payload>.<podpis>) buduje adres odtwarzania; slug bierze z claimu `s`. */
export function urlFromToken(token: string, base: string = VOD_BASE): string | null {
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(token)
  if (!m) return null
  try {
    const { s } = b64urlJson(m[1]) as { s?: unknown }
    if (typeof s !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(s)) return null
    const url = `${new URL(base).origin}/vod/${s}/t/${token}/master.m3u8`
    return parsePlayUrl(url, base) ? url : null
  } catch {
    return null
  }
}

/** Ile sekund do wygaśnięcia (ujemne = po terminie); null dla adresu bez terminu. */
export const secondsLeft = (info: PlayUrlInfo, now = Date.now()): number | null =>
  info.exp === null ? null : info.exp - now / 1000

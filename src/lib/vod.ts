import { API_BASE, VOD_BASE } from './config'
import { parsePlayUrl, urlFromToken } from './playToken'

/** Skąd pochodzi nagranie: własny proxy VOD (HLS), Odysee (embed) albo coś innego (link). */
export type VodKind = 'proxy' | 'odysee' | 'other'

export interface VodItem {
  id: string
  /** nazwa z API (dla proxy: slug katalogu, np. test_vod) */
  name: string
  title: string
  description?: string
  /** sekundy; 0 = transmisja bez nagrania */
  duration: number
  releaseTime: number
  url: string
  /** miniatura (adres względny /api/thumb/…, publiczna także dla zapowiedzi Exclusive) */
  thumbnail?: string
  kind: VodKind
  /** slug w proxy VOD (tylko kind === 'proxy'); brak w „zapowiedzi” Exclusive dla klientów bez tokenu */
  slug?: string
  /** gotowy adres odtwarzania z tokenem — serwer dopisuje go pozycjom tylko uprawnionym klientom */
  playUrl?: string
  /** treść Exclusive: do `publicAt` (UNIX s) dostępna tylko z tokenem od serwera */
  exclusive?: { publicAt: number }
}

export const vodHlsUrl = (slug: string): string => `${VOD_BASE}/vod/${encodeURIComponent(slug)}/master.m3u8`
export const vodThumbUrl = (slug: string): string => `${VOD_BASE}/vod/${encodeURIComponent(slug)}/thumb.jpg`

/** https://odysee.com/$/embed/<name>/<claimId> — ten sam embed co w iVOD. */
export const odyseeEmbedUrl = (item: Pick<VodItem, 'name' | 'id'>): string =>
  `https://odysee.com/$/embed/${encodeURIComponent(item.name)}/${encodeURIComponent(item.id)}`

function classify(url: string, name: string): { kind: VodKind; slug?: string } {
  try {
    const u = new URL(url)
    const vodHost = new URL(VOD_BASE).host
    if (u.host === vodHost) {
      // https://assets-vod.itvt.xyz/player?v=<slug>  albo  /vod/<slug>/...
      const v = u.searchParams.get('v') ?? u.pathname.match(/^\/vod\/([^/]+)/)?.[1]
      return { kind: 'proxy', slug: v || name }
    }
    if (u.host.endsWith('odysee.com')) return { kind: 'odysee' }
  } catch {
    /* zły adres -> other */
  }
  return { kind: 'other' }
}

/** Akceptuje { items: [...] } i gołą tablicę. */
export function parseVod(json: unknown): VodItem[] {
  const root = json as { items?: unknown } | null
  const list = Array.isArray(json) ? json : Array.isArray(root?.items) ? (root!.items as unknown[]) : []
  const out: VodItem[] = []
  for (const it of list) {
    if (!it || typeof it !== 'object') continue
    const o = it as Record<string, unknown>
    const id = typeof o.id === 'string' ? o.id : ''
    const name = typeof o.name === 'string' ? o.name : ''
    if (!id && !name) continue
    const url = typeof o.url === 'string' ? o.url : ''
    const ex = o.exclusive
    const publicAt = ex && typeof ex === 'object' ? (ex as { publicAt?: unknown }).publicAt : o.publicAt
    const exclusive = ex && typeof publicAt === 'number' ? { publicAt } : undefined
    const cls = classify(url, name || id)
    // serwer dopisuje `token: {value, expiresAt}` (albo `hlsUrl`) tylko klientom, którym wolno oglądać
    const tk = o.token
    const tokenValue = typeof tk === 'string' ? tk : tk && typeof tk === 'object' ? (tk as { value?: unknown }).value : undefined
    const playUrl =
      (typeof o.hlsUrl === 'string' ? parsePlayUrl(o.hlsUrl)?.url : undefined) ??
      (typeof tokenValue === 'string' ? urlFromToken(tokenValue) ?? undefined : undefined)
    out.push({
      id: id || name,
      name: name || id,
      title: typeof o.title === 'string' && o.title ? o.title : name || id,
      description: typeof o.description === 'string' && o.description ? o.description : undefined,
      duration: typeof o.duration === 'number' ? o.duration : 0,
      releaseTime: typeof o.releaseTime === 'number' ? o.releaseTime : 0,
      url,
      thumbnail: typeof o.thumbnail === 'string' ? o.thumbnail : undefined,
      playUrl,
      ...(exclusive && !url ? { kind: 'proxy' as const } : cls), // zapowiedź Exclusive: bez adresu, bez sluga
      exclusive,
    })
  }
  return out
}

/** Czy treść Exclusive jest jeszcze zamknięta (przed `publicAt`). */
export const isLocked = (item: Pick<VodItem, 'exclusive'>, now = Date.now() + serverSkewMs): boolean =>
  !!item.exclusive && item.exclusive.publicAt * 1000 > now

/** Różnica serwer − przeglądarka (ms), z pola `serverTime` listy v=3; zegar użytkownika nie decyduje o odblokowaniu. */
export let serverSkewMs = 0
export const applyServerTime = (serverTime: unknown, now = Date.now()): void => {
  if (typeof serverTime === 'number' && Number.isFinite(serverTime)) serverSkewMs = serverTime * 1000 - now
}

/**
 * /vod/<key>: najpierw po id z API ("test-vod"), potem po nazwie ("test_vod").
 * Gdy API nic nie wie o kluczu, traktujemy go jak slug w proxy — wtedy /vod/test_vod działa bez listy.
 */
export function resolveVod(items: VodItem[] | null, key: string): VodItem {
  const k = key.toLowerCase()
  const hit = items?.find((v) => v.id.toLowerCase() === k) ?? items?.find((v) => v.name.toLowerCase() === k)
  return hit ?? { id: key, name: key, title: key, duration: 0, releaseTime: 0, url: '', kind: 'proxy', slug: key }
}

export async function fetchVodList(signal?: AbortSignal): Promise<VodItem[] | null> {
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 8000)
    signal?.addEventListener('abort', () => ctl.abort(), { once: true })
    // v=3: pozycje Exclusive jako zapowiedzi (bez adresu) + serverTime; bez nagłówka Authorization — player nie ma tokenu instalacji
    const res = await fetch(`${API_BASE}/api/vod?v=3`, { signal: ctl.signal, headers: { Accept: 'application/json' } })
    clearTimeout(t)
    if (!res.ok) return null
    const json = await res.json()
    applyServerTime((json as { serverTime?: unknown } | null)?.serverTime)
    return parseVod(json)
  } catch {
    return null
  }
}

import { API_BASE, VOD_BASE } from './config'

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
  kind: VodKind
  /** slug w proxy VOD (tylko kind === 'proxy') */
  slug?: string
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
    out.push({
      id: id || name,
      name: name || id,
      title: typeof o.title === 'string' && o.title ? o.title : name || id,
      description: typeof o.description === 'string' && o.description ? o.description : undefined,
      duration: typeof o.duration === 'number' ? o.duration : 0,
      releaseTime: typeof o.releaseTime === 'number' ? o.releaseTime : 0,
      url,
      ...classify(url, name || id),
    })
  }
  return out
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
    const res = await fetch(`${API_BASE}/api/vod`, { signal: ctl.signal, headers: { Accept: 'application/json' } })
    clearTimeout(t)
    if (!res.ok) return null
    return parseVod(await res.json())
  } catch {
    return null
  }
}

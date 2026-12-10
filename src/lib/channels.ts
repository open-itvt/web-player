import { API_BASE } from './config'

export interface Channel {
  slug: string
  name: string
  description?: string
  /** adres HLS z API, jeśli podany; inaczej budujemy go ze sluga */
  streamUrl?: string
  logo?: string
  /** wszystkie klucze, po których kanał da się znaleźć (id, slug, nazwa) — małymi literami */
  keys: string[]
}

const mk = (c: Omit<Channel, 'keys'> & { id?: string }): Channel => {
  const keys = new Set<string>()
  for (const k of [c.id, c.slug, c.name, slugify(c.name)]) if (k) keys.add(k.toLowerCase())
  const { id: _id, ...rest } = c
  void _id
  return { ...rest, keys: [...keys] }
}

export const FALLBACK_CHANNELS: Channel[] = [
  mk({ slug: 'itvt', name: 'iTVT', description: '24/7 Broadcast everything' }),
  mk({ slug: 'o-stream', name: 'Oliwier Stream', description: 'Live stream of Oliwier' }),
]

function str(o: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = o[k]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return undefined
}

export function slugify(text: string): string {
  if (text === 'Oliwier Stream') return 'o-stream'
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Akceptuje [..], {channels:[..]} i {data:[..]}. Zwraca [] gdy kształt jest nieznany. */
export function parseChannels(json: unknown): Channel[] {
  let list: unknown = json
  if (list && typeof list === 'object' && !Array.isArray(list)) {
    const o = list as Record<string, unknown>
    list = o.channels ?? o.data
  }
  if (!Array.isArray(list)) return []
  const out: Channel[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const name = str(o, ['channelName', 'name', 'title', 'displayName'])
    const slug = str(o, ['slugName', 'slug', 'channelSlug', 'id']) ?? (name ? slugify(name) : undefined)
    if (!slug) continue
    const description = str(o, ['description', 'desc'])
    const streamUrl = str(o, ['streamUrl', 'hlsUrl', 'stream', 'playlist', 'url'])
    const logo = str(o, ['logo', 'icon', 'thumbnail', 'image'])
    out.push(mk({ id: str(o, ['id', 'channelId']), slug, name: name ?? slug, description, streamUrl: streamUrl && /^https?:\/\//.test(streamUrl) ? streamUrl : undefined, logo }))
  }
  return out
}

/** Lista z API albo null (błąd / pusta / nieznany kształt) — wtedy wołający decyduje o zapasie. */
export async function fetchChannels(signal?: AbortSignal): Promise<Channel[] | null> {
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 6000)
    signal?.addEventListener('abort', () => ctl.abort(), { once: true })
    const res = await fetch(`${API_BASE}/api/channels`, { signal: ctl.signal, headers: { Accept: 'application/json' } })
    clearTimeout(t)
    if (!res.ok) return null
    const list = parseChannels(await res.json())
    return list.length ? list : null
  } catch {
    return null
  }
}

/** Dopasowanie klucza z URL (slug/id/nazwa, bez względu na wielkość liter); brak => ostatni => pierwszy z API. */
export function resolveChannel(channels: Channel[], key: string | null, last: string | null): { channel: Channel; matched: boolean } {
  const find = (k: string | null) => (k ? channels.find((c) => c.keys.includes(k.toLowerCase())) : undefined)
  const hit = find(key)
  if (hit) return { channel: hit, matched: true }
  return { channel: find(last) ?? channels[0], matched: false }
}

const CACHE_KEY = 'itv-player:channels:v1'
export function loadCachedChannels(): Channel[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    const list = raw ? (JSON.parse(raw) as Channel[]) : null
    return Array.isArray(list) && list.length ? list : null
  } catch {
    return null
  }
}
export function cacheChannels(list: Channel[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(list))
  } catch {
    /* ignore */
  }
}

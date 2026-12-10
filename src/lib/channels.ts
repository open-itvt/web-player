import { API_BASE } from './config'

export interface Channel {
  slug: string
  name: string
  description?: string
}

export const FALLBACK_CHANNELS: Channel[] = [
  { slug: 'itvt', name: 'iTVT', description: '24/7 Broadcast everything' },
  { slug: 'o-stream', name: 'Oliwier Stream', description: 'Live stream of Oliwier' },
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
    out.push({ slug, name: name ?? slug, description })
  }
  return out
}

export async function fetchChannels(signal?: AbortSignal): Promise<Channel[]> {
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 6000)
    signal?.addEventListener('abort', () => ctl.abort(), { once: true })
    const res = await fetch(`${API_BASE}/api/channels`, { signal: ctl.signal, headers: { Accept: 'application/json' } })
    clearTimeout(t)
    if (!res.ok) throw new Error(String(res.status))
    const list = parseChannels(await res.json())
    return list.length ? list : FALLBACK_CHANNELS
  } catch {
    return FALLBACK_CHANNELS
  }
}

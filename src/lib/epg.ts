import { API_BASE } from './config'
import { slugify } from './channels'

export interface Programme {
  start: number
  end: number
  title: string
  description?: string
  virtual: boolean
}

export type EpgMap = Record<string, Programme[]>

export function parseEpg(json: unknown): EpgMap {
  const out: EpgMap = {}
  const root = json as { channels?: unknown } | null
  const list = Array.isArray(root?.channels) ? (root!.channels as unknown[]) : Array.isArray(json) ? (json as unknown[]) : []
  for (const ch of list) {
    if (!ch || typeof ch !== 'object') continue
    const c = ch as Record<string, unknown>
    const name = typeof c.name === 'string' ? c.name : typeof c.id === 'string' ? c.id : ''
    if (!name) continue
    const slug = typeof c.id === 'string' && !c.name ? c.id : slugify(name)
    const items = Array.isArray(c.epg) ? (c.epg as Record<string, unknown>[]) : []
    const progs: Programme[] = []
    for (const p of items) {
      const start = Date.parse(String(p.start))
      const end = Date.parse(String(p.end))
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
      progs.push({
        start,
        end,
        title: typeof p.title === 'string' && p.title ? p.title : name,
        description: typeof p.description === 'string' ? p.description : undefined,
        virtual: p._virtual === true,
      })
    }
    progs.sort((a, b) => a.start - b.start)
    out[slug] = progs
  }
  return out
}

export function nowAndNext(progs: Programme[] | undefined, now = Date.now()) {
  const list = progs ?? []
  const current = list.find((p) => p.start <= now && p.end > now)
  const next = list.find((p) => p.start > now)
  return { current, next }
}

export async function fetchEpg(signal?: AbortSignal): Promise<EpgMap> {
  try {
    const res = await fetch(`${API_BASE}/api/epg`, { signal, headers: { Accept: 'application/json' } })
    if (!res.ok) return {}
    return parseEpg(await res.json())
  } catch {
    return {}
  }
}

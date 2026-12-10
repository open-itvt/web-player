export type QualityPref = 'auto' | 720 | 480 | 240

export interface Prefs {
  volume: number
  muted: boolean
  quality: QualityPref
  lowLatency: boolean
  dataSaver: boolean
  captions: string | null
  stats: boolean
  lastChannel: string | null
}

export const DEFAULT_PREFS: Prefs = {
  volume: 0.8,
  muted: false,
  quality: 'auto',
  lowLatency: true,
  dataSaver: false,
  captions: null,
  stats: false,
  lastChannel: null,
}

const KEY = 'itv-player:prefs:v1'

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const p = JSON.parse(raw) as Partial<Prefs>
    return { ...DEFAULT_PREFS, ...p }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* storage blocked (iframe / private mode) */
  }
}

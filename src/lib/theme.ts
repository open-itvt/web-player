/**
 * Kolor akcentu z parametru ?accent=RRGGBB (np. czerwony iVOD: A81414).
 * Domyślnie niebieski iTVT. Pochodne (jaśniejszy akcent, tło zaznaczenia, kolor tekstu akcentu)
 * liczone są tak, by zostały czytelne na ciemnym tle.
 */
const HEX = /^[0-9a-f]{6}$/i

const mix = (rgb: number[], t: number): string =>
  '#' + rgb.map((v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, '0')).join('')

export function accentVars(hex: string): Record<string, string> | null {
  const h = hex.replace(/^#/, '')
  if (!HEX.test(h)) return null
  const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  return {
    '--accent-strong': `#${h}`,
    '--accent': mix(rgb, 0.2),
    '--accent-soft': `rgba(${rgb.join(', ')}, 0.2)`,
    '--accent-text': mix(rgb, 0.5),
    '--accent-text-2': mix(rgb, 0.65),
  }
}

export function applyAccentFromUrl(search: string, root: HTMLElement = document.documentElement): void {
  const v = new URLSearchParams(search).get('accent')
  const vars = v ? accentVars(v) : null
  if (!vars) return
  for (const [k, val] of Object.entries(vars)) root.style.setProperty(k, val)
}

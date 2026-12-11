const two = (n: number) => String(n).padStart(2, '0')

/** Data programu: „20.06”; gdy inny rok niż „teraz” — „01.01.27”. Czas lokalny widza (jak godziny). */
export function formatDay(ts: number, now = Date.now()): string {
  const d = new Date(ts)
  const base = `${two(d.getDate())}.${two(d.getMonth() + 1)}`
  return d.getFullYear() === new Date(now).getFullYear() ? base : `${base}.${two(d.getFullYear() % 100)}`
}

export const formatTime = (ts: number): string => new Date(ts).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })

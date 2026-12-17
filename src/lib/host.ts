/**
 * Kto może przekazać playerowi adres odtwarzania z tokenem (Exclusive)?
 *  - strona najwyższego poziomu (natywna aplikacja ładuje player w WebView): tak
 *  - osadzony w ramce: tylko gdy rodzic to zaufany host (aplikacja desktopowa: Tauri / desktop-app.itvt.xyz)
 * To higiena, nie główne zabezpieczenie — kluczowy jest sam token podpisany przez serwer.
 */
const env = import.meta.env as Record<string, string | boolean | undefined>

export const TRUSTED_HOSTS: string[] = (
  (env.VITE_TRUSTED_HOSTS as string | undefined) ?? 'tauri://localhost,http://tauri.localhost,https://desktop-app.itvt.xyz'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

export interface HostContext {
  topLevel: boolean
  /** origins przodków ramki (location.ancestorOrigins) albo pusta lista, gdy przeglądarka ich nie udostępnia */
  ancestors: string[]
  referrerOrigin: string | null
}

export function readHostContext(win: Window = window): HostContext {
  const ao = (win.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins
  let referrerOrigin: string | null = null
  try {
    referrerOrigin = win.document.referrer ? new URL(win.document.referrer).origin : null
  } catch {
    referrerOrigin = null
  }
  return { topLevel: win.parent === win, ancestors: ao ? Array.from(ao) : [], referrerOrigin }
}

/** Czy ta strona została otwarta przez zaufanego hosta? Brak informacji o rodzicu = odmowa. */
export function isTrustedHost(ctx: HostContext = readHostContext(), trusted: string[] = TRUSTED_HOSTS): boolean {
  if (ctx.topLevel) return true
  if (ctx.ancestors.length) return ctx.ancestors.every((o) => trusted.includes(o))
  return ctx.referrerOrigin !== null && trusted.includes(ctx.referrerOrigin)
}

/** Czy komunikat {type:'playUrl'} jest od zaufanego nadawcy? */
export function isTrustedMessage(
  e: { origin: string; source: unknown },
  win: { parent: unknown } & object = window,
  trusted: string[] = TRUSTED_HOSTS,
): boolean {
  if (e.source === win) return true // JS wstrzyknięty przez WebView aplikacji w tę samą stronę
  return e.source === win.parent && trusted.includes(e.origin)
}

/**
 * Zdarzenia dla aplikacji:
 *  - player osadzony w ramce (aplikacja desktopowa): window.parent.postMessage
 *  - natywna aplikacja z WebView (strona najwyższego poziomu, brak rodzica): kanał JavaScript `ItvApp`
 *    (Flutter: JavaScriptChannel('ItvApp'), Android: addJavascriptInterface) — dostaje JSON jako tekst
 */
export function toHost(msg: Record<string, unknown>): void {
  const payload = { source: 'itv-player', ...msg }
  if (window.parent !== window) window.parent.postMessage(payload, '*')
  const channel = (window as unknown as { ItvApp?: { postMessage?: (m: string) => void } }).ItvApp
  try {
    channel?.postMessage?.(JSON.stringify(payload))
  } catch {
    /* kanał niedostępny */
  }
}

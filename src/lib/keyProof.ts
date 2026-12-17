/**
 * Dowód posiadania urządzenia dla klucza AES-128 (Exclusive).
 * Player nie ma klucza urządzenia — prosi hosta (aplikację) o podpisane nagłówki i dopisuje je do żądania klucza:
 *   player → host: {source:'itv-player', type:'key-proof', reqId, url, slug}   (podpis: "itvt-key-v1."+slug+timestamp+nonce)
 *   host → player: {type:'keyProof', reqId, headers:{'X-App-Proof':…,'X-App-Timestamp':…,'X-App-Nonce':…}}
 * Odpowiedzi przyjmujemy tylko od zaufanego nadawcy (isTrustedMessage).
 */
import { isTrustedMessage, toHost } from './host'

export type ProofHeaders = Record<string, string>
export type ProofRequester = (url: string) => Promise<ProofHeaders | null>

const ALLOWED = new Set(['x-app-proof', 'x-app-timestamp', 'x-app-nonce', 'x-app-key'])
export const KEY_PROOF_TIMEOUT_MS = 5000

/** Przepuszcza wyłącznie znane nagłówki dowodu (host nie może dopisać np. Authorization). */
export function pickProofHeaders(h: unknown): ProofHeaders | null {
  if (!h || typeof h !== 'object') return null
  const out: ProofHeaders = {}
  for (const [k, v] of Object.entries(h as Record<string, unknown>)) {
    if (ALLOWED.has(k.toLowerCase()) && typeof v === 'string' && v.length < 2048) out[k] = v
  }
  return Object.keys(out).length ? out : null
}

const safePath = (url: string): string => {
  try {
    return new URL(url).pathname
  } catch {
    return ''
  }
}

let seq = 0

/** Prosi hosta o dowód; null, gdy host nie odpowie w czasie (żądanie klucza pójdzie bez dowodu i serwer je odrzuci). */
export const requestKeyProof: ProofRequester = (url) =>
  new Promise((resolve) => {
    const reqId = `k${Date.now().toString(36)}${++seq}`
    const done = (v: ProofHeaders | null) => {
      window.clearTimeout(timer)
      window.removeEventListener('message', on)
      resolve(v)
    }
    const on = (e: MessageEvent) => {
      const d = e.data as { type?: string; reqId?: string; headers?: unknown } | null
      if (!d || d.type !== 'keyProof' || d.reqId !== reqId || !isTrustedMessage(e)) return
      done(pickProofHeaders(d.headers))
    }
    const timer = window.setTimeout(() => done(null), KEY_PROOF_TIMEOUT_MS)
    window.addEventListener('message', on)
    // slug = temat podpisu (itvt-key-v1.<slug>…), host nie musi parsować adresu
    const slug = /^\/vod\/([^/]+)\/key$/.exec(safePath(url))?.[1]
    toHost({ type: 'key-proof', reqId, url, ...(slug ? { slug } : {}) })
  })

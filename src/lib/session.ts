import { VOD_BASE } from './config'
import { requestSessionProof, type ProofHeaders } from './keyProof'

/**
 * Sesja Exclusive: zamiast tokenu w adresie player dostaje od aplikacji jednorazowy BILET (60 s), podpisany dowodem
 * urządzenia wymienia go na sesję (`POST <VOD>/vod/<slug>/session`) i dalej gra z CZYSTEGO adresu
 * `/vod/<slug>/master.m3u8`. Sesja siedzi w ciasteczku HttpOnly Workera; desktop może dostać też token w treści
 * odpowiedzi i wysyłać go jako `Authorization: Bearer` (gdy webview blokuje ciasteczka).
 */
export const sessionAuth: { active: boolean; bearer: string | null } = { active: false, bearer: null }

/** Domyślny czas życia sesji (s), gdy serwer go nie poda (204 + ciasteczko). */
export const DEFAULT_SESSION_TTL_S = 1800

function b64urlJson(part: string): unknown {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)
  return JSON.parse(atob(b64))
}

/** Slug z claimu `s` biletu (<payload>.<podpis>); podpisu nie sprawdzamy (robi to serwer). */
export function slugFromTicket(ticket: string): string | null {
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(ticket)
  if (!m) return null
  try {
    const { s } = b64urlJson(m[1]) as { s?: unknown }
    return typeof s === 'string' && /^[A-Za-z0-9_.-]+$/.test(s) ? s : null
  } catch {
    return null
  }
}

export type SessionResult = { ok: true; expiresAt: number } | { ok: false; status: number }

export function resetSession(): void {
  sessionAuth.active = false
  sessionAuth.bearer = null
}

/** Wymienia bilet na sesję. `proof` i `fetchFn` są wstrzykiwane w testach. */
export async function openSession(
  slug: string,
  ticket: string,
  proof: (slug: string) => Promise<ProofHeaders | null> = requestSessionProof,
  fetchFn: typeof fetch = (...a) => fetch(...a),
  now: () => number = () => Date.now() / 1000,
): Promise<SessionResult> {
  const headers = await proof(slug)
  if (!headers) return { ok: false, status: 0 } // host nie podpisał: nie wysyłamy biletu bez dowodu
  try {
    const res = await fetchFn(`${VOD_BASE}/vod/${encodeURIComponent(slug)}/session`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ ticket }),
    })
    if (res.status !== 204 && res.status !== 200) return { ok: false, status: res.status }
    let expiresAt = now() + DEFAULT_SESSION_TTL_S
    sessionAuth.bearer = null
    if (res.status === 200) {
      const j = (await res.json().catch(() => null)) as { sessionToken?: unknown; expiresAt?: unknown } | null
      if (typeof j?.sessionToken === 'string') sessionAuth.bearer = j.sessionToken
      if (typeof j?.expiresAt === 'number') expiresAt = j.expiresAt
    }
    sessionAuth.active = true
    return { ok: true, expiresAt }
  } catch {
    return { ok: false, status: 0 }
  }
}

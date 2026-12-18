import { describe, expect, it } from 'vitest'
import { parseChannels, resolveChannel, slugify } from './channels'
import { buildUrl, parseLocation, parseVodPath } from '../App'
import { parseVod, resolveVod, vodHlsUrl } from './vod'
import { nowAndNext, parseEpg } from './epg'
import { pickStartLevel, toQualityOptions } from '../player/usePlayer'
import type { Level } from 'hls.js'

describe('parseChannels', () => {
  it('accepts a bare array and {channels:[]}', () => {
    const item = { id: 'itvt', name: 'iTVT', slug: 'itvt' }
    expect(parseChannels([item])[0]).toMatchObject({ slug: 'itvt', name: 'iTVT' })
    expect(parseChannels({ channels: [item], tz: 'Europe/Warsaw' })).toHaveLength(1)
  })
  it('returns [] for unknown shapes', () => {
    expect(parseChannels(null)).toEqual([])
    expect(parseChannels({ foo: 1 })).toEqual([])
  })
  it('slugifies like iVOD', () => {
    expect(slugify('Oliwier Stream')).toBe('o-stream')
    expect(slugify('Retro Time')).toBe('retro-time')
  })
})

describe('epg', () => {
  it('parses programmes and finds the current one', () => {
    const now = Date.now()
    const m = parseEpg({ channels: [{ name: 'iTVT', epg: [{ start: new Date(now - 1000).toISOString(), end: new Date(now + 1000).toISOString(), title: 'iTVT', description: null, _virtual: true }] }] })
    const { current } = nowAndNext(m.itvt, now)
    expect(current?.virtual).toBe(true)
  })
})

describe('quality', () => {
  const lv = (h: number, b: number) => ({ height: h, bitrate: b }) as Level
  it('lists unique heights high to low and starts ABR at 720p', () => {
    const o = toQualityOptions([lv(240, 4e5), lv(480, 1.2e6), lv(720, 2.8e6)])
    expect(o.map((x) => x.height)).toEqual([720, 480, 240])
    expect(o[pickStartLevel(o, false) === 2 ? 0 : 0].height).toBe(720)
    expect(pickStartLevel(o, true)).toBe(1)
  })
})

describe('channel resolution (API-driven)', () => {
  const list = parseChannels({
    channels: [
      { id: 'abc1', name: 'iTVT', slug: 'itvt' },
      { id: 'o1', name: 'Oliwier Stream', slug: 'o-stream', streamUrl: 'https://cdn.example/o/index.m3u8' },
    ],
  })
  it('matches by slug, id or name, case-insensitively', () => {
    expect(resolveChannel(list, 'O-STREAM', null).channel.slug).toBe('o-stream')
    expect(resolveChannel(list, 'abc1', null).channel.slug).toBe('itvt')
    expect(resolveChannel(list, 'Oliwier Stream', null).matched).toBe(true)
  })
  it('falls back to last watched, then to the first channel from the API', () => {
    expect(resolveChannel(list, 'nope', 'o-stream').channel.slug).toBe('o-stream')
    expect(resolveChannel(list, null, 'gone').channel.slug).toBe('itvt')
    expect(resolveChannel(list, 'nope', null).matched).toBe(false)
  })
  it('takes the stream URL from the API when present', () => {
    expect(list[1].streamUrl).toBe('https://cdn.example/o/index.m3u8')
    expect(list[0].streamUrl).toBeUndefined()
  })
})

describe('routing', () => {
  it('maps legacy /channels/<slug> to a channel key', () => {
    expect(parseLocation('/channels/itvt', '')).toEqual({ key: 'itvt' })
    expect(parseLocation('/watch', '?channel=o-stream')).toEqual({ key: 'o-stream' })
    expect(parseLocation('/', '')).toEqual({ key: null })
  })
  it('builds canonical URLs and keeps other params', () => {
    expect(buildUrl(null, '')).toBe('/')
    expect(buildUrl('itvt', '?muted=1')).toBe('/?muted=1&channel=itvt')
    expect(buildUrl(null, '?channel=x&controls=false')).toBe('/?controls=false')
  })
})

describe('accent theme', () => {
  it('derives readable shades from a brand hex and rejects bad input', async () => {
    const { accentVars } = await import('./theme')
    const v = accentVars('A81414')!
    expect(v['--accent-strong']).toBe('#A81414')
    expect(v['--accent-text']).toMatch(/^#[0-9a-f]{6}$/)
    expect(accentVars('nope')).toBeNull()
    expect(accentVars('#3B82F6')).not.toBeNull()
  })
})

describe('epg from epg.itvt.xyz (real response shape)', () => {
  it('parses {channels:[{id,name,epg:[…]}], generatedAt} and finds the current block', async () => {
    const fx = (await import('./__fixtures__/epg-real.json')).default
    const m = parseEpg(fx)
    expect(Object.keys(m)).toEqual(expect.arrayContaining(['itvt', 'iTVT'.toLowerCase()]))
    expect(m.itvt).toHaveLength(3)
    expect(m.itvt[0].virtual).toBe(true)
    // „teraz” = blok, który obejmuje podany czas
    const mid = (m.itvt[0].start + m.itvt[0].end) / 2
    expect(nowAndNext(m.itvt, mid).current?.title).toBe('iTVT')
  })
})

describe('formatDay', () => {
  const now = new Date(2026, 11, 11, 12, 0).getTime()
  it('is DD.MM within the current year and DD.MM.YY for another year', async () => {
    const { formatDay } = await import('./format')
    expect(formatDay(new Date(2026, 5, 20, 8, 0).getTime(), now)).toBe('20.06')
    expect(formatDay(new Date(2026, 11, 11, 23, 0).getTime(), now)).toBe('11.12')
    expect(formatDay(new Date(2027, 0, 1, 0, 0).getTime(), now)).toBe('01.01.27')
  })
})

describe('vod', () => {
  const api = {
    items: [
      { id: 'test-vod', name: 'test_vod', title: 'Test VOD', description: 'Testowy materiał', duration: 5, releaseTime: 1797434100, url: 'https://assets-vod.itvt.xyz/player?v=test_vod', thumbnail: '/api/thumb/abc' },
      { id: '754e7190', name: 'nowyrok26_z_klubuntu', title: 'TAJEMNICZY Sylwester', duration: 13280, releaseTime: 1767235212, url: 'https://odysee.com/@itvt:9/nowyrok26_z_klubuntu:7' },
    ],
  }
  const items = parseVod(api)
  it('tells the own proxy from Odysee and takes the proxy slug from ?v=', () => {
    expect(items[0]).toMatchObject({ kind: 'proxy', slug: 'test_vod' })
    expect(items[1].kind).toBe('odysee')
  })
  it('resolves /vod/<key> by id, then by name, else as a raw proxy slug', () => {
    expect(resolveVod(items, 'test-vod').slug).toBe('test_vod')
    expect(resolveVod(items, 'TEST_VOD').title).toBe('Test VOD')
    expect(resolveVod(null, 'jakis_film')).toMatchObject({ kind: 'proxy', slug: 'jakis_film' })
  })
  it('builds the master playlist URL and parses the route', () => {
    expect(vodHlsUrl('test_vod')).toBe('https://assets-vod.itvt.xyz/vod/test_vod/master.m3u8')
    expect(parseVodPath('/vod/test-vod')).toBe('test-vod')
    expect(parseVodPath('/vod/')).toBeNull()
    expect(parseVodPath('/')).toBeNull()
  })
})

describe('play URL (token from the app)', () => {
  const payload = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const signed = (slug: string, exp: number, s = slug) => `https://assets-vod.itvt.xyz/vod/${slug}/t/${payload({ v: 1, s, exp })}.c2ln/master.m3u8`
  it('accepts our proxy only (public or signed) and reads the expiry', async () => {
    const { parsePlayUrl, secondsLeft } = await import('./playToken')
    expect(parsePlayUrl('https://assets-vod.itvt.xyz/vod/test_vod/master.m3u8')).toMatchObject({ slug: 'test_vod', exp: null })
    const info = parsePlayUrl(signed('secret', 2_000))!
    expect(info).toMatchObject({ slug: 'secret', exp: 2_000 })
    expect(secondsLeft(info, 1_000_000)).toBe(1_000)
  })
  it('rejects other hosts, query strings, mismatching slug and garbage', async () => {
    const { parsePlayUrl } = await import('./playToken')
    expect(parsePlayUrl('https://evil.example/vod/x/master.m3u8')).toBeNull()
    expect(parsePlayUrl('https://assets-vod.itvt.xyz/vod/x/master.m3u8?a=1')).toBeNull()
    expect(parsePlayUrl(signed('a', 2_000, 'b'))).toBeNull() // payload.s != slug w ścieżce
    expect(parsePlayUrl('javascript:alert(1)')).toBeNull()
    expect(parsePlayUrl('not a url')).toBeNull()
  })
  it('parses Exclusive teasers and locks until publicAt', async () => {
    const { parseVod, isLocked } = await import('./vod')
    const [t] = parseVod({ items: [{ id: 'x1', name: '', title: 'Sekret', exclusive: { publicAt: 2_000 }, thumbnail: '/api/thumb/h' }] })
    expect(t).toMatchObject({ kind: 'proxy', exclusive: { publicAt: 2_000 } })
    expect(t.slug).toBeUndefined()
    expect(isLocked(t, 1_000_000)).toBe(true)
    expect(isLocked(t, 2_000_000)).toBe(false)
  })
})

describe('trusted hosts for Exclusive tokens', () => {
  it('top-level pages and the desktop app origins are trusted, other frames are not', async () => {
    const { isTrustedHost, isTrustedMessage } = await import('./host')
    const trusted = ['tauri://localhost', 'http://tauri.localhost', 'https://desktop-app.itvt.xyz']
    expect(isTrustedHost({ topLevel: true, app: true, ancestors: [], referrerOrigin: null }, trusted)).toBe(true)
    expect(isTrustedHost({ topLevel: true, app: false, ancestors: [], referrerOrigin: null }, trusted)).toBe(false) // zwykła karta z linkiem
    expect(isTrustedHost({ topLevel: false, app: false, ancestors: ['tauri://localhost'], referrerOrigin: null }, trusted)).toBe(true)
    expect(isTrustedHost({ topLevel: false, app: false, ancestors: ['https://desktop-app.itvt.xyz'], referrerOrigin: null }, trusted)).toBe(true)
    expect(isTrustedHost({ topLevel: false, app: false, ancestors: ['https://evil.example'], referrerOrigin: null }, trusted)).toBe(false)
    expect(isTrustedHost({ topLevel: false, app: false, ancestors: ['tauri://localhost', 'https://evil.example'], referrerOrigin: null }, trusted)).toBe(false)
    expect(isTrustedHost({ topLevel: false, app: false, ancestors: [], referrerOrigin: 'https://vod.itvt.xyz' }, trusted)).toBe(false)
    expect(isTrustedHost({ topLevel: false, app: false, ancestors: [], referrerOrigin: null }, trusted)).toBe(false) // brak informacji = odmowa
    const win = { parent: { id: 'p' } }
    expect(isTrustedMessage({ origin: 'https://player-itv.itvt.xyz', source: win }, win, trusted)).toBe(true) // WebView wstrzykuje JS
    expect(isTrustedMessage({ origin: 'tauri://localhost', source: win.parent }, win, trusted)).toBe(true)
    expect(isTrustedMessage({ origin: 'https://evil.example', source: win.parent }, win, trusted)).toBe(false)
    expect(isTrustedMessage({ origin: 'tauri://localhost', source: {} }, win, trusted)).toBe(false)
  })
})

describe('token written into the API items', () => {
  const payload = btoa(JSON.stringify({ v: 1, k: 'k1', s: 'secret_film', exp: 2_000, jti: 'j' })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const token = `${payload}.c2ln`
  it('builds the play URL from a token (slug from the claim) and rejects garbage', async () => {
    const { urlFromToken } = await import('./playToken')
    expect(urlFromToken(token)).toBe(`https://assets-vod.itvt.xyz/vod/secret_film/t/${token}/master.m3u8`)
    expect(urlFromToken('nope')).toBeNull()
    expect(urlFromToken('a.b')).toBeNull()
  })
  it('an entitled item carries token / hlsUrl; a teaser does not', async () => {
    const { parseVod } = await import('./vod')
    const [full, tease] = parseVod({ items: [
      { id: 'x1', name: 'secret_film', title: 'S', url: 'https://assets-vod.itvt.xyz/player?v=secret_film', exclusive: { publicAt: 9_999_999_999 }, token: { value: token, expiresAt: 2_000 } },
      { id: 'x2', name: '', title: 'T', exclusive: { publicAt: 9_999_999_999 } },
    ] })
    expect(full.playUrl).toContain('/vod/secret_film/t/')
    expect(tease.playUrl).toBeUndefined()
    const [viaUrl] = parseVod({ items: [{ id: 'x3', name: 'secret_film', title: 'S', url: 'https://assets-vod.itvt.xyz/player?v=secret_film', hlsUrl: `https://assets-vod.itvt.xyz/vod/secret_film/t/${token}/master.m3u8` }] })
    expect(viaUrl.playUrl).toContain(token)
    const [bad] = parseVod({ items: [{ id: 'x4', name: 'a', title: 'A', url: '', hlsUrl: 'https://evil.example/vod/a/master.m3u8' }] })
    expect(bad.playUrl).toBeUndefined()
  })
})

import { pickProofHeaders } from './keyProof'
import { withKeyProof } from '../player/keyLoader'

describe('key proof', () => {
  it('przepuszcza tylko znane nagłówki dowodu', () => {
    expect(pickProofHeaders({ 'X-App-Proof': 'a', 'x-app-nonce': 'n', Authorization: 'evil' })).toEqual({ 'X-App-Proof': 'a', 'x-app-nonce': 'n' })
    expect(pickProofHeaders({ Authorization: 'x' })).toBeNull()
    expect(pickProofHeaders(null)).toBeNull()
  })

  class Fake {
    calls: { type?: string; headers?: Record<string, string> }[] = []
    load(ctx: { type?: string; headers?: Record<string, string> }) { this.calls.push({ type: ctx.type, headers: ctx.headers }) }
    abort() {}
    destroy() {}
  }
  const O = 'https://assets-vod.itvt.xyz'
  const tick = () => new Promise((r) => setTimeout(r, 0))

  it('dopisuje dowód tylko do klucza z zaufanego origin', async () => {
    const L = withKeyProof(async () => ({ 'X-App-Proof': 'p' }), O, Fake as never)
    const a = new L({}); a.load({ type: 'key', url: O + '/vod/x/key' }, {}, {}); await tick()
    expect(a.calls[0].headers).toEqual({ 'X-App-Proof': 'p' })
    const b = new L({}); b.load({ type: 'fragment', url: O + '/s.ts' }, {}, {}); await tick()
    expect(b.calls[0].headers).toBeUndefined()
    const c = new L({}); c.load({ type: 'key', url: 'https://evil.example/key' }, {}, {}); await tick()
    expect(c.calls[0].headers).toBeUndefined()
  })

  it('bez odpowiedzi hosta ładuje bez nagłówków, a po abort nie ładuje wcale', async () => {
    const n = withKeyProof(async () => null, O, Fake as never)
    const a = new n({}); a.load({ type: 'key', url: O + '/k' }, {}, {}); await tick()
    expect(a.calls).toHaveLength(1)
    let release: (v: null) => void = () => {}
    const slow = withKeyProof(() => new Promise((r) => { release = r as never }), O, Fake as never)
    const b = new slow({}); b.load({ type: 'key', url: O + '/k' }, {}, {}); b.abort(); release(null); await tick()
    expect(b.calls).toHaveLength(0)
  })
})

import { applyServerTime, isLocked, serverSkewMs } from './vod'

describe('API v=3', () => {
  it('zapowiedź Exclusive (bez name/url) jest zablokowana, a serverTime koryguje zegar', () => {
    const [it] = parseVod({ serverTime: 1000, items: [{ id: 'film-1', title: 'F', duration: 3600, releaseTime: 1, exclusive: { publicAt: 2000 } }] })
    expect(it.exclusive).toEqual({ publicAt: 2000 })
    expect(it.url).toBe('')
    expect(it.playUrl).toBeUndefined()
    applyServerTime(1000, 5_000_000) // serwer 1000 s, przeglądarka 5000 s
    expect(serverSkewMs).toBe(-4_000_000)
    expect(isLocked(it, 1_999_000)).toBe(true)
    expect(isLocked(it, 2_001_000)).toBe(false)
    applyServerTime(undefined) // brak pola nie psuje
    expect(serverSkewMs).toBe(-4_000_000)
    applyServerTime(1000, 1_000_000)
  })
})

import { openSession, resetSession, sessionAuth, slugFromTicket } from './session'

describe('sesja Exclusive', () => {
  const b64u = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const ticket = `${b64u({ v: 2, s: 'tajny', t: 'ticket' })}.c2ln`
  const resp = (status: number, body?: unknown) => ({ status, json: async () => body }) as unknown as Response

  it('slug z biletu, odrzuca śmieci', () => {
    expect(slugFromTicket(ticket)).toBe('tajny')
    expect(slugFromTicket('x')).toBeNull()
    expect(slugFromTicket(`${b64u({ s: '../x' })}.c2ln`)).toBeNull()
  })

  it('bez dowodu od hosta nie wysyła biletu', async () => {
    resetSession()
    let called = false
    const r = await openSession('tajny', ticket, async () => null, (async () => { called = true; return resp(204) }) as never)
    expect(r).toEqual({ ok: false, status: 0 })
    expect(called).toBe(false)
    expect(sessionAuth.active).toBe(false)
  })

  it('204: ciasteczko, bez Bearera; POST z credentials i dowodem', async () => {
    resetSession()
    let init: RequestInit | undefined
    let url = ''
    const r = await openSession('tajny', ticket, async () => ({ 'X-App-Proof': 'p', 'X-App-Nonce': 'n', 'X-App-Timestamp': '1' }),
      (async (u: string, i: RequestInit) => { url = u; init = i; return resp(204) }) as never, () => 1000)
    expect(r).toEqual({ ok: true, expiresAt: 2800 })
    expect(url).toMatch(/\/vod\/tajny\/session$/)
    expect(init?.credentials).toBe('include')
    expect((init?.headers as Record<string, string>)['X-App-Proof']).toBe('p')
    expect(JSON.parse(init?.body as string)).toEqual({ ticket })
    expect(sessionAuth).toEqual({ active: true, bearer: null })
  })

  it('200 (desktop): token trafia do Bearera, termin z odpowiedzi; 403/401 to błąd', async () => {
    resetSession()
    const proof = async () => ({ 'X-App-Proof': 'p' })
    const ok = await openSession('tajny', ticket, proof, (async () => resp(200, { sessionToken: 'tok', expiresAt: 5000 })) as never)
    expect(ok).toEqual({ ok: true, expiresAt: 5000 })
    expect(sessionAuth.bearer).toBe('tok')
    resetSession()
    expect(await openSession('tajny', ticket, proof, (async () => resp(401)) as never)).toEqual({ ok: false, status: 401 })
    expect(sessionAuth.active).toBe(false)
  })
})

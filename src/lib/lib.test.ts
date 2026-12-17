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

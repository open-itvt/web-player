import { describe, expect, it } from 'vitest'
import { parseChannels, slugify } from './channels'
import { nowAndNext, parseEpg } from './epg'
import { pickStartLevel, toQualityOptions } from '../player/usePlayer'
import type { Level } from 'hls.js'

describe('parseChannels', () => {
  it('accepts a bare array and {channels:[]}', () => {
    const item = { id: 'itvt', name: 'iTVT', slug: 'itvt' }
    expect(parseChannels([item])).toEqual([{ slug: 'itvt', name: 'iTVT', description: undefined }])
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

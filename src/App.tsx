import { useCallback, useEffect, useMemo, useState } from 'react'
import { cacheChannels, fetchChannels, FALLBACK_CHANNELS, loadCachedChannels, resolveChannel, type Channel } from './lib/channels'
import { fetchEpg, type EpgMap } from './lib/epg'
import { loadPrefs, savePrefs } from './lib/prefs'
import MobilePage, { useMobilePage } from './ui/MobilePage'
import Player from './ui/Player'
import VodPage from './ui/VodPage'

/**
 * Adresy:
 *  - `/`            — kanonicznie; kanał wybiera się sam z API (ostatni oglądany albo pierwszy),
 *                     opcjonalnie `?channel=<id|slug|nazwa>` (np. udostępniony link)
 *  - `/watch`       — alias `/`
 *  - `/channels/x`  — stary adres (wsteczna zgodność) -> `/?channel=x`
 *  - `/vod/<id>`    — nagranie VOD (id z /api/vod albo slug w proxy VOD), bez przekierowań na `/`
 */
export function parseLocation(pathname: string, search: string): { key: string | null } {
  const legacy = pathname.match(/^\/channels\/([^/]+)\/?$/)
  if (legacy) return { key: decodeURIComponent(legacy[1]) }
  const key = new URLSearchParams(search).get('channel')
  return { key: key || null }
}

/** /vod/<id> -> id (nagranie), inaczej null. */
export function parseVodPath(pathname: string): string | null {
  const m = pathname.match(/^\/vod\/([^/]+)\/?$/)
  return m ? decodeURIComponent(m[1]) : null
}

export function buildUrl(slug: string | null, search: string): string {
  const q = new URLSearchParams(search)
  q.delete('channel')
  if (slug) q.set('channel', slug)
  const qs = q.toString()
  return '/' + (qs ? `?${qs}` : '')
}

function LiveApp() {
  const [loc, setLoc] = useState(() => parseLocation(window.location.pathname, window.location.search))
  const [channels, setChannels] = useState<Channel[]>(() => loadCachedChannels() ?? FALLBACK_CHANNELS)
  const [epg, setEpg] = useState<EpgMap>({})
  const [epgLoading, setEpgLoading] = useState(false)
  const mobilePage = useMobilePage()

  // kanały i EPG z API; odświeżane, więc nowe kanały pojawiają się bez zmian w playerze
  useEffect(() => {
    const ctl = new AbortController()
    const loadChannels = () =>
      void fetchChannels(ctl.signal).then((list) => {
        if (!list) return
        cacheChannels(list)
        setChannels(list)
      })
    const loadEpg = () =>
      void fetchEpg(ctl.signal).then((m) => {
        if (m) setEpg(m)
      })
    loadChannels()
    loadEpg()
    const a = window.setInterval(loadChannels, 60_000)
    const b = window.setInterval(loadEpg, 5 * 60_000)
    return () => {
      ctl.abort()
      window.clearInterval(a)
      window.clearInterval(b)
    }
  }, [])

  const { channel, matched } = useMemo(() => resolveChannel(channels, loc.key, loadPrefs().lastChannel), [channels, loc.key])

  // normalizacja adresu: stare /channels/x i /watch -> /, nieznany kanał -> bez parametru
  useEffect(() => {
    const wanted = buildUrl(matched ? channel.slug : null, window.location.search)
    const current = window.location.pathname + window.location.search
    if (current !== wanted) history.replaceState(null, '', wanted)
  }, [channel.slug, matched])

  useEffect(() => {
    const onPop = () => setLoc(parseLocation(window.location.pathname, window.location.search))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const select = useCallback((slug: string) => {
    history.pushState(null, '', buildUrl(slug, window.location.search))
    setLoc({ key: slug })
    savePrefs({ ...loadPrefs(), lastChannel: slug })
  }, [])

  // bez `key`: ten sam element <video>/kontener przeżywa zmianę kanału, więc pełny ekran się nie zamyka
  const View = mobilePage ? MobilePage : Player
  // ręczne odświeżenie EPG (przycisk w panelu Program); kółko kręci się min. 0,6 s, żeby było widać reakcję
  const refreshEpg = useCallback(() => {
    setEpgLoading(true)
    const started = Date.now()
    void fetchEpg().then((m) => {
      if (m) setEpg(m)
      window.setTimeout(() => setEpgLoading(false), Math.max(0, 600 - (Date.now() - started)))
    })
  }, [])

  return <View channel={channel} channels={channels} epg={epg} onSelect={select} onRefreshEpg={refreshEpg} epgLoading={epgLoading} />
}

export default function App() {
  const [vodId, setVodId] = useState(() => parseVodPath(window.location.pathname))
  useEffect(() => {
    const on = () => setVodId(parseVodPath(window.location.pathname))
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  return vodId ? <VodPage key={vodId} id={vodId} /> : <LiveApp />
}

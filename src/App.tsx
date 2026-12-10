import { useCallback, useEffect, useState } from 'react'
import { fetchChannels, FALLBACK_CHANNELS, type Channel } from './lib/channels'
import { DEFAULT_CHANNEL } from './lib/config'
import { fetchEpg, type EpgMap } from './lib/epg'
import { loadPrefs, savePrefs } from './lib/prefs'
import Player from './ui/Player'

/** /channels/<slug> -> slug; "/" i "/channels" -> '' (wybierz domyślny). */
export function slugFromPath(pathname: string): string {
  const m = pathname.match(/^\/channels\/([^/]+)\/?$/)
  return m ? decodeURIComponent(m[1]) : ''
}

export default function App() {
  const [slug, setSlug] = useState(() => slugFromPath(window.location.pathname))
  const [channels, setChannels] = useState<Channel[]>(FALLBACK_CHANNELS)
  const [epg, setEpg] = useState<EpgMap>({})

  const go = useCallback((next: string, replace = false) => {
    const url = `/channels/${encodeURIComponent(next)}${window.location.search}`
    if (replace) history.replaceState(null, '', url)
    else history.pushState(null, '', url)
    setSlug(next)
    const p = loadPrefs()
    savePrefs({ ...p, lastChannel: next })
  }, [])

  // "/" -> ostatni / domyślny kanał
  useEffect(() => {
    if (!slug) go(loadPrefs().lastChannel || DEFAULT_CHANNEL, true)
  }, [slug, go])

  useEffect(() => {
    const onPop = () => setSlug(slugFromPath(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    const ctl = new AbortController()
    void fetchChannels(ctl.signal).then(setChannels)
    const load = () => void fetchEpg(ctl.signal).then(setEpg)
    load()
    const t = window.setInterval(load, 5 * 60_000)
    return () => {
      ctl.abort()
      window.clearInterval(t)
    }
  }, [])

  if (!slug) return null
  return <Player key={slug} slug={slug} channels={channels} epg={epg} onSelect={(s) => go(s)} />
}

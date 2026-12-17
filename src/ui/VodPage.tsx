import { useEffect, useMemo, useState } from 'react'
import type { Channel } from '../lib/channels'
import { fetchVodList, odyseeEmbedUrl, resolveVod, vodHlsUrl, vodThumbUrl, type VodItem } from '../lib/vod'
import { useMobilePage } from './MobilePage'
import Player from './Player'

const noop = () => undefined

function clock(sec: number): string {
  const x = Math.max(0, Math.floor(sec))
  const h = Math.floor(x / 3600)
  const m = Math.floor((x % 3600) / 60)
  const s = x % 60
  return `${h > 0 ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`
}

function dateLabel(releaseTime: number): string {
  if (!releaseTime) return ''
  return new Date(releaseTime * 1000).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** /vod/<id>: nagranie z własnego proxy (HLS, jakości 720/480/240), a pozostałe pozycje z API — embed Odysee. */
export default function VodPage({ id }: { id: string }) {
  const [items, setItems] = useState<VodItem[] | null | undefined>(undefined) // undefined = jeszcze się ładuje
  const mobilePage = useMobilePage()

  useEffect(() => {
    const ctl = new AbortController()
    void fetchVodList(ctl.signal).then(setItems)
    return () => ctl.abort()
  }, [])

  const item = useMemo(() => (items === undefined ? null : resolveVod(items, id)), [items, id])
  const channel = useMemo<Channel>(() => ({ slug: 'vod', name: item?.title ?? id, keys: [] }), [item, id])

  useEffect(() => {
    if (item) document.title = `${item.title} – iTV Player`
  }, [item])

  if (!item) return <div className="page" role="status"><p>Ładowanie…</p></div>

  if (item.kind === 'odysee') {
    return (
      <iframe
        className="vod-embed"
        title={item.title}
        src={odyseeEmbedUrl(item)}
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
      />
    )
  }

  if (item.kind === 'other') {
    return (
      <div className="page">
        <h1>{item.title}</h1>
        <p>To nagranie jest poza naszym playerem.</p>
        {item.url && <a className="btn primary" href={item.url} target="_blank" rel="noreferrer">Otwórz nagranie</a>}
      </div>
    )
  }

  const slug = item.slug ?? item.id
  const subtitle = [item.duration ? clock(item.duration) : '', dateLabel(item.releaseTime)].filter(Boolean).join(' · ')
  const player = (
    <Player
      channel={channel}
      channels={[]}
      epg={{}}
      onSelect={noop}
      vod={{ title: item.title, subtitle, src: vodHlsUrl(slug), poster: vodThumbUrl(slug) }}
    />
  )

  // pionowy telefon: player 16:9 u góry, pod nim opis nagrania
  if (mobilePage) {
    return (
      <div className="mpage">
        <div className="mpage-video">{player}</div>
        <div className="mpage-info" style={{ alignItems: 'flex-start' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="mpage-name">{item.title}</div>
            {subtitle && <div className="mpage-desc">{subtitle}</div>}
          </div>
        </div>
        {item.description && <div className="vod-desc">{item.description}</div>}
      </div>
    )
  }
  return <div className="vod-full">{player}</div>
}

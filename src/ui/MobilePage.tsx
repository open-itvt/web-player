import { useEffect, useState } from 'react'
import { streamUrl } from '../lib/config'
import type { Channel } from '../lib/channels'
import type { EpgMap } from '../lib/epg'
import Player from './Player'
import { ChannelList, ProgramList } from './SidePanels'

interface Props {
  channel: Channel
  channels: Channel[]
  epg: EpgMap
  onSelect(slug: string): void
  onRefreshEpg?(): void
  epgLoading?: boolean
}

/** Pionowy telefon (wąski i wyższy niż szeroki), chyba że ?layout=embed. */
export function useMobilePage(): boolean {
  const force = new URLSearchParams(window.location.search).get('layout')
  const query = '(max-width: 700px) and (orientation: portrait)'
  const [on, setOn] = useState(() => force !== 'embed' && window.matchMedia(query).matches)
  useEffect(() => {
    if (force === 'embed') return
    const mq = window.matchMedia(query)
    const h = () => setOn(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [force])
  return on
}

type Tab = 'program' | 'channels'

/** Układ mobilny: player u góry (16:9), pod nim zakładki Program / Kanały. */
export default function MobilePage({ channel, channels, epg, onSelect, onRefreshEpg, epgLoading }: Props) {
  const [tab, setTab] = useState<Tab>('program')
  const src = channel.streamUrl || streamUrl(channel.slug)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <div className="mpage">
      <div className="mpage-video">
        <Player channel={channel} channels={channels} epg={epg} onSelect={onSelect} onRefreshEpg={onRefreshEpg} epgLoading={epgLoading} />
      </div>

      <div className="mpage-info">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="mpage-name">{channel.name}</div>
          {channel.description && <div className="mpage-desc">{channel.description}</div>}
        </div>
        {canShare && (
          <button className="sq-btn" aria-label="Udostępnij" onClick={() => void navigator.share({ title: channel.name, url: window.location.href }).catch(() => undefined)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5h14v-5" /></svg>
          </button>
        )}
        <a className="sq-btn" aria-label="Otwórz w MPV" href={`mpv://${encodeURIComponent(src)}`}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5" /></svg>
        </a>
      </div>

      <div className="mpage-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'program'} className={tab === 'program' ? 'on' : ''} onClick={() => setTab('program')}>Program</button>
        <button role="tab" aria-selected={tab === 'channels'} className={tab === 'channels' ? 'on' : ''} onClick={() => setTab('channels')}>Kanały</button>
      </div>

      <div className="mpage-list" role="tabpanel">
        {tab === 'program' ? (
          <ProgramList channels={channels} epg={epg} slug={channel.slug} />
        ) : (
          <ChannelList
            channels={channels}
            slug={channel.slug}
            onSelect={(s) => {
              onSelect(s)
              setTab('program')
            }}
          />
        )}
      </div>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Channel } from '../lib/channels'
import { formatDay, formatTime } from '../lib/format'
import { isTrustedHost, isTrustedMessage } from '../lib/host'
import { parsePlayUrl, urlFromToken } from '../lib/playToken'
import { fetchVodList, isLocked, odyseeEmbedUrl, resolveVod, vodHlsUrl, vodThumbUrl, type VodItem } from '../lib/vod'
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

/** ?play=<adres od aplikacji>: czytamy raz i usuwamy z paska adresu (token nie ma zostać w historii ani w skopiowanym linku). */
function takePlayParam(): string | null {
  const q = new URLSearchParams(window.location.search)
  const raw = q.get('play') ?? q.get('token')
  const isToken = q.get('play') === null
  if (raw === null) return null
  q.delete('play')
  q.delete('token')
  const qs = q.toString()
  history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''))
  if (!isTrustedHost()) return null
  return isToken ? urlFromToken(raw) : raw // z niezaufanego rodzica (ramka) adresu z tokenem nie przyjmujemy
}

/**
 * Zdarzenia dla aplikacji:
 *  - player osadzony w ramce (aplikacja desktopowa): window.parent.postMessage
 *  - natywna aplikacja z WebView (strona najwyższego poziomu, brak rodzica): kanał JavaScript `ItvApp`
 *    (Flutter: JavaScriptChannel('ItvApp'), Android: addJavascriptInterface) — dostaje JSON jako tekst
 */
function toHost(msg: Record<string, unknown>): void {
  const payload = { source: 'itv-player', ...msg }
  if (window.parent !== window) window.parent.postMessage(payload, '*')
  const channel = (window as unknown as { ItvApp?: { postMessage?: (m: string) => void } }).ItvApp
  try {
    channel?.postMessage?.(JSON.stringify(payload))
  } catch {
    /* kanał niedostępny */
  }
}

/** Ekran dla treści Exclusive bez tokenu od serwera: żadnego adresu strumienia, tylko zapowiedź. */
function Locked({ item, id }: { item: VodItem; id: string }) {
  const at = item.exclusive!.publicAt * 1000
  return (
    <div className="locked">
      {item.thumbnail && <img className="locked-bg" src={item.thumbnail} alt="" />}
      <div className="locked-card">
        <span className="tag">EXCLUSIVE W APLIKACJI</span>
        <h1>{item.title}</h1>
        <p>
          Ta treść jest na razie dostępna tylko w aplikacji iTVT. Publicznie od {formatDay(at)} o {formatTime(at)}.
        </p>
        <div className="btns">
          <a className="btn primary" href={`itvt://open?path=${encodeURIComponent(`/vod/${id}`)}`}>Otwórz w aplikacji</a>
          <a className="btn" href="https://vod.itvt.xyz/apps" target="_blank" rel="noreferrer">Pobierz aplikację</a>
        </div>
      </div>
    </div>
  )
}

/**
 * /vod/<id>: nagranie z własnego proxy (HLS, jakości 720/480/240), a pozostałe pozycje z API — embed Odysee.
 * Treści Exclusive (do `publicAt`) grają tylko z adresem podpisanym przez serwer (kontrakt API jest poza repo).
 */
export default function VodPage({ id }: { id: string }) {
  const [items, setItems] = useState<VodItem[] | null | undefined>(undefined) // undefined = jeszcze się ładuje
  const [playUrl, setPlayUrl] = useState<string | null>(takePlayParam)
  const [now, setNow] = useState(() => Date.now())
  const mobilePage = useMobilePage()

  useEffect(() => {
    const ctl = new AbortController()
    void fetchVodList(ctl.signal).then((r) => {
      if (!ctl.signal.aborted) setItems(r) // przerwane zapytanie (np. ponowne wywołanie efektu) nie ma nadpisywać stanu
    })
    return () => ctl.abort()
  }, [])

  // nowy / odświeżony adres od aplikacji: {type:'playUrl', url}
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: unknown; token?: unknown } | null
      if (!d || !isTrustedMessage(e)) return
      if (d.type === 'playUrl' && typeof d.url === 'string') setPlayUrl(d.url)
      if (d.type === 'playToken' && typeof d.token === 'string') setPlayUrl(urlFromToken(d.token))
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [])

  const item = useMemo(() => (items === undefined ? null : resolveVod(items, id)), [items, id])
  const info = useMemo(() => {
    const p = playUrl ? parsePlayUrl(playUrl) : item?.playUrl ? parsePlayUrl(item.playUrl) : null
    // adres musi dotyczyć tego nagrania (token na inny slug nie odblokowuje tego)
    return p && item && (!item.slug || item.slug === p.slug) ? p : null
  }, [playUrl, item])

  // po `publicAt` odblokowujemy bez odświeżania strony i pobieramy pełne dane (z adresem)
  useEffect(() => {
    const at = item?.exclusive ? item.exclusive.publicAt * 1000 : 0
    if (!at || at <= Date.now()) return
    const t = window.setTimeout(() => {
      setNow(Date.now())
      void fetchVodList().then(setItems)
    }, Math.min(at - Date.now() + 500, 2 ** 31 - 1))
    return () => window.clearTimeout(t)
  }, [item])

  // powiadom aplikację, zanim token wygaśnie (60 s wcześniej), żeby mogła przysłać nowy
  useEffect(() => {
    if (!info?.exp) return
    // Tokens live 30 min; ask the host for a new one 2-5 min before expiry (random, so clients don't refresh in lockstep).
    const lead = 120 + Math.random() * 180
    const ms = (info.exp - lead) * 1000 - Date.now()
    const t = window.setTimeout(() => toHost({ type: 'token-expiring', id, expiresAt: info.exp }), Math.max(0, ms))
    return () => window.clearTimeout(t)
  }, [info, id])

  const onDenied = useCallback(() => toHost({ type: 'needs-token', id, reason: info ? 'expired' : 'missing' }), [id, info])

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

  // Exclusive bez ważnego tokenu: nic nie ładujemy
  if (isLocked(item, now) && !info) return <Locked item={item} id={id} />

  const slug = info?.slug ?? item.slug ?? item.id
  const src = info ? info.url : vodHlsUrl(slug)
  const subtitle = [item.duration ? clock(item.duration) : '', dateLabel(item.releaseTime)].filter(Boolean).join(' · ')
  const player = (
    <Player
      channel={channel}
      channels={[]}
      epg={{}}
      onSelect={noop}
      vod={{
        title: item.title,
        subtitle,
        src,
        poster: vodThumbUrl(slug),
        onDenied,
        deniedMessage: info
          ? 'Link do nagrania wygasł. Otwórz je ponownie w aplikacji.'
          : 'To nagranie jest dostępne w aplikacji iTVT.',
      }}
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

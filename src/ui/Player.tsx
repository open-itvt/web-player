import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ALLOW_SRC, streamUrl } from '../lib/config'
import type { Channel } from '../lib/channels'
import { epgFor, nowAndNext, type EpgMap } from '../lib/epg'
import { loadPrefs, savePrefs, type Prefs } from '../lib/prefs'
import { usePlayer } from '../player/usePlayer'
import SettingsMenu, { type MenuView } from './SettingsMenu'
import SidePanels from './SidePanels'
import {
  CalendarIcon, CastIcon, FullscreenIcon, GearIcon, ListIcon, PauseIcon, PipIcon, PlayIcon, Seek10Icon, VolumeIcon,
} from './icons'

interface Props {
  channel: Channel
  channels: Channel[]
  epg: EpgMap
  onSelect(slug: string): void
  onRefreshEpg?(): void
  epgLoading?: boolean
  /** tryb nagrania: zamiast kanału z listy gra podany plik HLS (bez NA ŻYWO, kanałów i EPG) */
  vod?: {
    title: string
    subtitle?: string
    src: string
    poster?: string
    /** serwer odmówił (401/403): brak tokenu albo wygasł — host (aplikacja) może wysłać nowy adres */
    onDenied?(code: number): void
    deniedMessage?: string
  }
}

const fmtBehind = (s: number) => `−${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export default function Player({ channel, channels, epg, onSelect, onRefreshEpg, epgLoading, vod }: Props) {
  const isVod = !!vod
  const slug = channel.slug
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const controlsOff = params.get('controls') === 'false'
  const src = (ALLOW_SRC && params.get('src')) || vod?.src || channel.streamUrl || streamUrl(slug)

  const rootRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [prefs, setPrefs] = useState<Prefs>(() => ({ ...loadPrefs(), ...(params.get('muted') === '1' ? { muted: true } : {}) }))
  const onPrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch }
      savePrefs(next)
      return next
    })
  }, [])
  // po zmianie adresu (nowy token) wracamy do miejsca, w którym skończyliśmy
  const resumeRef = useRef(0)
  const player = usePlayer(videoRef, src, prefs, onPrefs, { vod: isVod, startAt: resumeRef.current })
  const s = player.state
  useEffect(() => {
    if (isVod && s.currentTime > 1) resumeRef.current = s.currentTime
  }, [isVod, s.currentTime])
  const denied = isVod && (s.errorCode === 401 || s.errorCode === 403)
  const onDenied = vod?.onDenied
  useEffect(() => {
    if (!denied) return
    // zapamiętaj faktyczne miejsce w nagraniu (ostatni odczyt stanu mógł być sprzed przewinięcia)
    const t = videoRef.current?.currentTime ?? 0
    if (t > 1) resumeRef.current = t
    onDenied?.(s.errorCode)
  }, [denied, s.errorCode, onDenied])

  const [menu, setMenu] = useState<MenuView | null>(null)
  const coarse = useMemo(() => window.matchMedia('(pointer: coarse)').matches, [])
  const [fs, setFs] = useState(false)
  /** „własny” pełny ekran (CSS), gdy natywny nie pozwala obrócić ekranu (iPhone) */
  const [pseudo, setPseudo] = useState(false)
  const pseudoRef = useRef(false)
  const [portrait, setPortrait] = useState(() => window.matchMedia('(orientation: portrait)').matches)
  const [chOpen, setChOpen] = useState(false)
  // na telefonie panele (Kanały / Program) w pełnym ekranie są domyślnie zwinięte
  const [epgOpen, setEpgOpen] = useState(() => !window.matchMedia('(pointer: coarse)').matches)
  const [show, setShow] = useState(true)
  const [compact, setCompact] = useState(false)
  const [toast, setToast] = useState('')
  const [hud, setHud] = useState<{ side: 'l' | 'r'; n: number; txt: string } | null>(null)
  const hideT = useRef<number | undefined>(undefined)
  const toastT = useRef<number | undefined>(undefined)

  useEffect(() => setMenu(null), [slug])
  const { current } = nowAndNext(epgFor(epg, channel.keys))
  const canPip = typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled
  const canCast = typeof HTMLMediaElement !== 'undefined' && 'remote' in HTMLMediaElement.prototype

  const say = useCallback((m: string) => {
    setToast(m)
    window.clearTimeout(toastT.current)
    toastT.current = window.setTimeout(() => setToast(''), 1800)
  }, [])

  // widoczność kontrolek: auto-ukrywanie 3 s podczas odtwarzania
  const poke = useCallback(() => {
    setShow(true)
    window.clearTimeout(hideT.current)
    hideT.current = window.setTimeout(() => setShow(false), 3000)
  }, [])
  const keepVisible = !s.playing || menu !== null || s.error !== null
  useEffect(() => {
    if (keepVisible) {
      window.clearTimeout(hideT.current)
      setShow(true)
    } else poke()
  }, [keepVisible, poke])

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setCompact(e.contentRect.width < 560))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(orientation: portrait)')
    const h = () => setPortrait(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [])

  // pełny ekran
  useEffect(() => {
    const on = () => {
      if (pseudoRef.current) return
      const active = document.fullscreenElement === rootRef.current
      setFs(active)
      if (!active) {
        setChOpen(false)
        screen.orientation?.unlock?.()
      }
    }
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const leavePseudo = useCallback(() => {
    pseudoRef.current = false
    setPseudo(false)
  }, [])

  const toggleFs = useCallback(async () => {
    const el = rootRef.current
    if (!el) return
    // wyjście
    if (document.fullscreenElement || fs) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined)
      leavePseudo()
      screen.orientation?.unlock?.()
      setFs(false)
      setChOpen(false)
      return
    }
    const orient = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined
    const canLock = typeof orient?.lock === 'function'
    const enterPseudo = () => {
      pseudoRef.current = true
      setPseudo(true)
      setFs(true)
    }
    // iPhone (brak Fullscreen API dla elementów i blokady orientacji): prawdziwy, systemowy pełny ekran wideo
    // (sam się obraca, ma własne kontrolki); własny pełny ekran tylko gdy to niedostępne
    if (coarse && !canLock) {
      const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
      if (v?.webkitEnterFullscreen) {
        v.webkitEnterFullscreen()
        return
      }
      return enterPseudo()
    }
    const request = el.requestFullscreen?.bind(el) ?? (el as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }).webkitRequestFullscreen?.bind(el)
    if (request) {
      try {
        await request()
        if (coarse) {
          try {
            await orient!.lock!('landscape')
          } catch {
            // blokada niedostępna: zamień natywny pełny ekran na własny (obracany)
            await document.exitFullscreen().catch(() => undefined)
            enterPseudo()
          }
        }
        return
      } catch {
        // np. iframe bez allow="fullscreen": nie da się wejść w prawdziwy pełny ekran
        say('Przeglądarka zablokowała pełny ekran — używam trybu w ramce')
      }
    }
    enterPseudo()
  }, [fs, coarse, leavePseudo, say])

  const pip = useCallback(async () => {
    const v = videoRef.current
    if (!v) return
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await v.requestPictureInPicture()
    } catch {
      say('Obraz w obrazie jest niedostępny')
    }
  }, [say])

  const cast = useCallback(async () => {
    const v = videoRef.current as (HTMLVideoElement & { remote?: { prompt(): Promise<void> } }) | null
    try {
      await v?.remote?.prompt()
    } catch {
      say('Nie znaleziono urządzeń do przesyłania')
    }
  }, [say])

  const flashHud = useCallback((side: 'l' | 'r', txt: string) => setHud((h) => ({ side, txt, n: (h?.n ?? 0) + 1 })), [])

  const seekBy = (d: number) => {
    player.seekBy(d)
    flashHud(d < 0 ? 'l' : 'r', `${d < 0 ? '−' : '+'}${Math.abs(d)} s`)
  }

  // klawiatura
  const latest = useRef({ player, toggleFs, pip, prefs, seekBy, say, channels, slug, onSelect })
  latest.current = { player, toggleFs, pip, prefs, seekBy, say, channels, slug, onSelect }
  useEffect(() => {
    if (controlsOff) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const { player: p, toggleFs: f, pip: pp, prefs: pr, seekBy: sb } = latest.current
      const k = e.key.toLowerCase()
      let handled = true
      if (k === ' ' || k === 'k') p.togglePlay()
      else if (k === 'm') p.setMuted(!pr.muted)
      else if (k === 'f') void f()
      else if (k === 'p') void pp()
      else if (k === 'c') p.setCaption(p.state.activeCaption >= 0 ? -1 : p.state.captionTracks.length ? 0 : -1)
      else if (k === 'l') p.goLive() // w VOD usePlayer ignoruje
      else if (k === 'arrowleft') sb(-10)
      else if (k === 'arrowright') sb(10)
      else if (k === 'arrowup') p.setVolume(Math.min(1, (pr.muted ? 0 : pr.volume) + 0.05))
      else if (k === 'arrowdown') p.setVolume(Math.max(0, (pr.muted ? 0 : pr.volume) - 0.05))
      else if (k === 'escape') {
        if (pseudoRef.current) void f()
        else setMenu(null)
      }
      else handled = false
      if (handled) {
        e.preventDefault()
        poke()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [controlsOff, poke])

  // dotyk / mysz na warstwie wideo
  const lastTap = useRef<{ t: number; x: number } | null>(null)
  const tapT = useRef<number | undefined>(undefined)
  const onSurface = (e: React.PointerEvent<HTMLDivElement>) => {
    if (controlsOff) return
    if (menu) {
      setMenu(null)
      return
    }
    const x = e.nativeEvent.offsetX / Math.max(1, e.currentTarget.clientWidth)
    if (e.pointerType === 'mouse') {
      if (lastTap.current && Date.now() - lastTap.current.t < 280) {
        window.clearTimeout(tapT.current)
        lastTap.current = null
        void toggleFs()
      } else {
        lastTap.current = { t: Date.now(), x }
        tapT.current = window.setTimeout(() => {
          player.togglePlay()
          lastTap.current = null
        }, 250)
      }
      return
    }
    // dotyk: podwójne stuknięcie z lewej/prawej = ±10 s, pojedyncze = pokaż/ukryj kontrolki
    if (lastTap.current && Date.now() - lastTap.current.t < 280 && (x < 0.35 || x > 0.65)) {
      window.clearTimeout(tapT.current)
      lastTap.current = null
      seekBy(x < 0.5 ? -10 : 10)
      return
    }
    lastTap.current = { t: Date.now(), x }
    tapT.current = window.setTimeout(() => {
      lastTap.current = null
      if (show) setShow(false)
      else poke()
    }, 290)
  }

  // API postMessage zgodne ze starym playerem + zdarzenia stanu dla rodzica
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; volume?: number; active?: boolean; time?: number; slug?: string } | null
      if (!d || typeof d.type !== 'string') return
      const p = latest.current.player
      switch (d.type) {
        case 'play': p.play(); break
        case 'pause': p.pause(); break
        case 'togglePlay': p.togglePlay(); break
        case 'setVolume': if (typeof d.volume === 'number') p.setVolume(d.volume / 100); break
        case 'mute': if (typeof d.active === 'boolean') p.setMuted(d.active); break
        case 'seek': if (typeof d.time === 'number' && Number.isFinite(d.time)) p.seekTo(d.time); break
        case 'channel': {
          const hit = typeof d.slug === 'string' ? latest.current.channels.find((c) => c.keys.includes(d.slug!.toLowerCase())) : undefined
          if (hit && hit.slug !== latest.current.slug) latest.current.onSelect(hit.slug)
          break
        }
        case 'fullscreen': if (typeof d.active === 'boolean' && d.active !== !!document.fullscreenElement) void latest.current.toggleFs(); break
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [])
  useEffect(() => {
    if (window.parent === window) return
    window.parent.postMessage({ source: 'itv-player', type: 'state', channel: slug, playing: s.playing, live: s.isLive, quality: s.qualities[s.activeLevel]?.height ?? null }, '*')
  }, [slug, s.playing, s.isLive, s.activeLevel, s.qualities])

  useEffect(() => {
    document.title = `${vod?.title ?? channel.name} – iTV Player`
  }, [channel, slug])

  const activeH = s.qualities[s.activeLevel]?.height
  const qualityTag = prefs.quality === 'auto' ? `AUTO${activeH ? ` · ${activeH}p` : ''}` : `${prefs.quality}p`
  const clock = (t: number) => {
    const x = Math.max(0, Math.floor(t))
    const h = Math.floor(x / 3600)
    const m = Math.floor((x % 3600) / 60)
    const sec = x % 60
    return `${h > 0 ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(sec).padStart(2, '0')}`
  }
  const timeLabel = isVod ? `${clock(s.currentTime)} / ${clock(s.windowEnd)}` : s.isLive ? `Opóźnienie ${s.latency.toFixed(1)} s` : `${fmtBehind(s.behind)} za live`
  const canSeek = s.windowEnd - s.windowStart > 1
  const seekPct = canSeek ? Math.min(100, Math.max(0, ((s.currentTime - s.windowStart) / (s.windowEnd - s.windowStart)) * 100)) : 100
  const caption = s.mode === 'native' ? '' : ''

  return (
    <div
      ref={rootRef}
      className={`player${pseudo ? ' pseudo-fs' : ''}${pseudo && coarse && portrait ? ' rot' : ''}${show || keepVisible ? ' show-chrome' : ''}${compact ? ' compact' : ''}${!show && s.playing ? ' hide-cursor' : ''}`}
      tabIndex={-1}
      onPointerMove={(e) => e.pointerType === 'mouse' && poke()}
      onMouseLeave={() => !keepVisible && setShow(false)}
    >
      <video ref={videoRef} playsInline autoPlay muted={prefs.muted} poster={vod?.poster} />
      {caption}
      <div className="center-msg" onPointerUp={onSurface} style={{ pointerEvents: controlsOff ? 'none' : 'auto', inset: 0 }}>
        {s.buffering && !s.error && <div className="spinner" role="status" aria-label="Ładowanie" />}
      </div>

      {s.needsGesture && !s.error && (
        <div className="center-msg" style={{ alignItems: 'flex-end', paddingBottom: 110 }}>
          <button className="pill" onClick={() => player.setMuted(false)}>Kliknij, aby włączyć dźwięk</button>
        </div>
      )}
      {hud && <div key={hud.n} className={`hud ${hud.side}`}>{hud.txt}</div>}
      {toast && <div className="toast" role="status">{toast}</div>}
      {prefs.stats && !controlsOff && (
        <div className="stats" aria-label="Statystyki odtwarzania">
          <h4>Statystyki</h4>
          <div className="r"><span className="k">Jakość</span><span>{activeH ? `${activeH}p` : '—'}</span></div>
          <div className="r"><span className="k">Przepustowość</span><span>{(s.bandwidth / 1e6).toFixed(1)} Mb/s</span></div>
          <div className="r"><span className="k">Opóźnienie do live</span><span>{s.latency.toFixed(1)} s</span></div>
          <div className="r"><span className="k">Bufor</span><span>{s.bufferAhead.toFixed(1)} s</span></div>
          <div className="r"><span className="k">Tryb</span><span>{prefs.lowLatency ? 'niskie opóźnienie' : 'standardowe'} · {s.mode}</span></div>
          <div className="r"><span className="k">Utracone klatki</span><span>{s.dropped}</span></div>
        </div>
      )}

      {!controlsOff && (
        <div className="chrome">
          <div className="top">
            {fs && !isVod && (
              <button className={`chip-btn${chOpen ? ' active' : ''}`} onClick={() => setChOpen((v) => !v)} aria-pressed={chOpen}>
                <ListIcon /> Kanały
              </button>
            )}
            {!isVod && <span className={`badge-live${s.isLive ? '' : ' off'}`}><span className="dot" />NA ŻYWO</span>}
            <span className="title">{vod?.title ?? channel.name}</span>
            <span className="sub">{isVod ? vod?.subtitle ?? '' : current?.title ?? channel.description ?? ''}</span>
            <div className="spacer" />
            <span className="tag">{qualityTag}</span>
            {compact && canPip && <button className="ico-btn" onClick={() => void pip()} aria-label="Obraz w obrazie"><PipIcon /></button>}
            {compact && canCast && <button className="ico-btn" onClick={() => void cast()} aria-label="Przesyłaj na ekran"><CastIcon /></button>}
            {fs && !isVod && (
              <button className={`chip-btn${epgOpen ? ' active' : ''}`} onClick={() => setEpgOpen((v) => !v)} aria-pressed={epgOpen}>
                <CalendarIcon /> Program
              </button>
            )}
          </div>

          <div className="bottom">
            <div className="seekrow">
              <div className="seekwrap">
                <div className="bufmap" aria-hidden="true">
                  {s.buffered.map((r, i) => {
                    const span = s.windowEnd - s.windowStart
                    const a = Math.max(r.start, s.windowStart)
                    const b = Math.min(r.end, s.windowEnd)
                    if (span <= 0 || b <= a) return null
                    return <span key={i} style={{ left: `${((a - s.windowStart) / span) * 100}%`, width: `${((b - a) / span) * 100}%` }} />
                  })}
                </div>
                <input
                type="range"
                min={s.windowStart}
                max={Math.max(s.windowEnd, s.windowStart + 1)}
                step={0.1}
                value={Math.min(Math.max(s.currentTime, s.windowStart), Math.max(s.windowEnd, s.windowStart + 1))}
                disabled={!canSeek}
                style={{ '--p': `${seekPct}%` } as React.CSSProperties}
                onChange={(e) => player.seekTo(Number(e.target.value))}
                aria-label="Pozycja w oknie wstecz"
              />
              </div>
              {!isVod && !s.isLive && (
                <button className="live-btn behind" onClick={player.goLive}>
                  OGLĄDAJ NA ŻYWO
                </button>
              )}
            </div>
            <div className="ctrlrow">
              <button className="ico-btn" onClick={player.togglePlay} aria-label={s.playing ? 'Pauza' : 'Odtwarzaj'}>
                {s.playing ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button className="ico-btn" onClick={() => seekBy(-10)} aria-label="Cofnij 10 sekund"><Seek10Icon dir="back" /></button>
              <button className="ico-btn" onClick={() => seekBy(10)} aria-label="Do przodu 10 sekund"><Seek10Icon dir="fwd" /></button>
              <button className="ico-btn" onClick={() => player.setMuted(!prefs.muted)} aria-label={prefs.muted ? 'Włącz dźwięk' : 'Wycisz'}>
                <VolumeIcon muted={prefs.muted} />
              </button>
              <input
                className="vol"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={prefs.muted ? 0 : prefs.volume}
                style={{ '--p': `${(prefs.muted ? 0 : prefs.volume) * 100}%` } as React.CSSProperties}
                onChange={(e) => player.setVolume(Number(e.target.value))}
                aria-label="Głośność"
              />
              <span className="time">{timeLabel}</span>
              <div className="spacer" />
              <button
                className={`cc-btn${s.activeCaption >= 0 ? ' active' : ''}`}
                onClick={() => player.setCaption(s.activeCaption >= 0 ? -1 : s.captionTracks.length ? 0 : -1)}
                disabled={!s.captionTracks.length}
                aria-pressed={s.activeCaption >= 0}
                aria-label="Napisy"
                style={s.captionTracks.length ? undefined : { opacity: 0.4 }}
              >
                CC
              </button>
              <button className={`ico-btn set-btn${menu ? ' active' : ''}`} onClick={() => setMenu(menu ? null : 'main')} aria-label="Ustawienia" aria-expanded={menu !== null}>
                <GearIcon />
              </button>
              {!compact && canPip && <button className="ico-btn" onClick={() => void pip()} aria-label="Obraz w obrazie"><PipIcon /></button>}
              {!compact && canCast && <button className="ico-btn" onClick={() => void cast()} aria-label="Przesyłaj na ekran"><CastIcon /></button>}
              <button className="ico-btn" onClick={() => void toggleFs()} aria-label={fs ? 'Wyjdź z pełnego ekranu' : 'Pełny ekran'}>
                <FullscreenIcon exit={fs} />
              </button>
            </div>
          </div>
        </div>
      )}

      {fs && !controlsOff && !isVod && <SidePanels
          channels={channels}
          epg={epg}
          slug={slug}
          channelsOpen={chOpen}
          epgOpen={epgOpen}
          onSelect={onSelect}
          onRefreshEpg={onRefreshEpg}
          epgLoading={epgLoading}
        />}

      {menu && !controlsOff && (
        <SettingsMenu
          view={menu}
          compact={compact}
          player={player}
          prefs={prefs}
          onView={setMenu}
          onClose={() => setMenu(null)}
          onStats={(on) => onPrefs({ stats: on })}
          vod={isVod}
        />
      )}

      {s.error && (
        <div className="error" role="alert">
          <div className="card">
            <h2>Błąd odtwarzania</h2>
            <p>{denied ? vod?.deniedMessage ?? s.error : s.error}</p>
            <div className="btns">
              {!denied && <button className="btn primary" onClick={player.reload}>Odśwież</button>}
              {!isVod && <a className="btn" href={`mpv://${encodeURIComponent(src)}`}>Otwórz w MPV</a>}
              {!isVod && <a className="btn" href={`vlc://${src}`}>VLC</a>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

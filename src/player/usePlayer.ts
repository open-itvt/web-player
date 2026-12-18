import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import Hls, { type Level } from 'hls.js'
import type { Prefs, QualityPref } from '../lib/prefs'
import { VOD_BASE } from '../lib/config'
import { sessionAuth } from '../lib/session'
import { requestKeyProof } from '../lib/keyProof'
import { withKeyProof } from './keyLoader'

export interface QualityOption {
  index: number
  height: number
  label: string
  bitrate: number
}

export interface TrackOption {
  index: number
  label: string
  lang?: string
}

export interface PlayerSnapshot {
  ready: boolean
  playing: boolean
  buffering: boolean
  needsGesture: boolean
  error: string | null
  /** kod HTTP, jeśli błąd pochodzi z odpowiedzi serwera (np. 403 = brak dostępu / wygasły token) */
  errorCode: number
  /** pozycja w sekundach od początku okna DVR */
  windowStart: number
  windowEnd: number
  currentTime: number
  /** ile sekund za żywą krawędzią */
  behind: number
  /** opóźnienie do live przy odtwarzaniu (s) */
  latency: number
  isLive: boolean
  qualities: QualityOption[]
  /** poziom aktualnie dekodowany (indeks w qualities) lub -1 */
  activeLevel: number
  audioTracks: TrackOption[]
  activeAudio: number
  captionTracks: TrackOption[]
  activeCaption: number
  bandwidth: number
  bufferAhead: number
  /** zakresy już załadowane do bufora (s), do szarego paska na osi */
  buffered: { start: number; end: number }[]
  dropped: number
  mode: 'hls.js' | 'native'
}

const EMPTY: PlayerSnapshot = {
  ready: false,
  playing: false,
  buffering: true,
  needsGesture: false,
  error: null,
  errorCode: 0,
  windowStart: 0,
  windowEnd: 0,
  currentTime: 0,
  behind: 0,
  latency: 0,
  isLive: true,
  qualities: [],
  activeLevel: -1,
  audioTracks: [],
  activeAudio: 0,
  captionTracks: [],
  activeCaption: -1,
  bandwidth: 0,
  bufferAhead: 0,
  buffered: [],
  dropped: 0,
  mode: 'hls.js',
}

/** VOD + klucze AES-128 z dowodem urządzenia (host podpisuje żądanie klucza). */
function vodHlsConfig(startAt: number) {
  return {
    ...hlsVodConfig(startAt),
    loader: withKeyProof(requestKeyProof, new URL(VOD_BASE).origin),
    // sesja Exclusive: ciasteczko (credentials) i opcjonalnie Bearer — tylko do własnego proxy VOD i tylko gdy sesja jest otwarta
    // (publiczne VOD odpowiada CORS „*”, z credentials przeglądarka by je odrzuciła)
    xhrSetup: (xhr: XMLHttpRequest, url: string) => {
      if (!sessionAuth.active || !url.startsWith(VOD_BASE + '/')) return
      xhr.withCredentials = true
      if (sessionAuth.bearer) xhr.setRequestHeader('Authorization', `Bearer ${sessionAuth.bearer}`)
    },
    keyLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: 8000,
        maxLoadTimeMs: 15000,
        timeoutRetry: { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 2000 },
        errorRetry: { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 2000 },
      },
    },
  }
}

/** Czy dwa zestawy zakresów bufora są takie same (z dokładnością do 0,5 s) — unikamy zbędnych renderów. */
function sameRanges(a: { start: number; end: number }[], b: { start: number; end: number }[]): boolean {
  return a.length === b.length && a.every((r, i) => Math.abs(r.start - b[i].start) < 0.5 && Math.abs(r.end - b[i].end) < 0.5)
}

/** Powyżej tylu sekund za żywą krawędzią pokazujemy przycisk „Oglądaj na żywo”. */
export const LIVE_THRESHOLD_S = 5.2

/** Konfiguracja hls.js: niskie opóźnienie + okno DVR z bufora wstecznego. */
export function hlsConfig(lowLatency: boolean) {
  return {
    enableWorker: true,
    lowLatencyMode: true,
    backBufferLength: 90,
    maxBufferLength: lowLatency ? 8 : 20,
    maxMaxBufferLength: 30,
    liveSyncDurationCount: lowLatency ? 2 : 4,
    liveMaxLatencyDurationCount: lowLatency ? 5 : 10,
    maxLiveSyncPlaybackRate: lowLatency ? 1.15 : 1.05,
    startFragPrefetch: true,
    abrEwmaDefaultEstimate: 2_500_000,
    abrBandWidthFactor: 0.9,
    abrBandWidthUpFactor: 0.65,
    manifestLoadingMaxRetry: 4,
    levelLoadingMaxRetry: 6,
    fragLoadingMaxRetry: 8,
    nudgeMaxRetry: 6,
  }
}

/** Konfiguracja hls.js dla nagrań (VOD): większy bufor, bez trybu live. */
export function hlsVodConfig(startAt = 0) {
  return {
    ...(startAt > 0 ? { startPosition: startAt } : {}),
    enableWorker: true,
    lowLatencyMode: false,
    backBufferLength: 90,
    // jak na YouTube: ładujemy z wyprzedzeniem ~2 min (do 3 min), a nie całość — resztę dociągamy podczas oglądania i przewijania
    maxBufferLength: 120,
    maxMaxBufferLength: 180,
    abrEwmaDefaultEstimate: 2_500_000,
    abrBandWidthFactor: 0.9,
    abrBandWidthUpFactor: 0.65,
    manifestLoadingMaxRetry: 3,
    levelLoadingMaxRetry: 4,
    fragLoadingMaxRetry: 6,
  }
}

/** Z listy leveli wybiera te, które pokażemy w menu (najwyżej po jednym na wysokość). */
export function toQualityOptions(levels: Level[]): QualityOption[] {
  const byHeight = new Map<number, QualityOption>()
  levels.forEach((l, index) => {
    const height = l.height || 0
    if (!height) return
    const prev = byHeight.get(height)
    if (!prev || l.bitrate > prev.bitrate) byHeight.set(height, { index, height, label: `${height}p`, bitrate: l.bitrate })
  })
  return [...byHeight.values()].sort((a, b) => b.height - a.height)
}

/** Start ABR na 720p (lub najbliższym niższym); gdy nie ma żadnego ≤720 — najniższy. */
export function pickStartLevel(opts: QualityOption[], dataSaver: boolean): number {
  if (!opts.length) return -1
  const cap = dataSaver ? 480 : 720
  const ok = opts.filter((o) => o.height <= cap)
  return (ok[0] ?? opts[opts.length - 1]).index
}

function connectionHintCap(): number | null {
  const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  if (!c) return null
  if (c.saveData) return 480
  if (c.effectiveType === '2g' || c.effectiveType === 'slow-2g') return 240
  if (c.effectiveType === '3g') return 480
  return null
}

function trackLabel(t: { name?: string; lang?: string }, i: number): string {
  return t.name || t.lang?.toUpperCase() || `Ścieżka ${i + 1}`
}

export interface UsePlayer {
  state: PlayerSnapshot
  togglePlay(): void
  play(): void
  pause(): void
  seekTo(t: number): void
  seekBy(d: number): void
  goLive(): void
  setVolume(v: number): void
  setMuted(m: boolean): void
  setQuality(q: QualityPref): void
  setAudio(i: number): void
  setCaption(i: number): void
  setLowLatency(on: boolean): void
  setDataSaver(on: boolean): void
  reload(): void
}

export function usePlayer(
  videoRef: RefObject<HTMLVideoElement | null>,
  src: string,
  prefs: Prefs,
  onPrefs: (patch: Partial<Prefs>) => void,
  opts: { vod?: boolean; startAt?: number } = {},
): UsePlayer {
  const vod = !!opts.vod
  const startAtRef = useRef(opts.startAt ?? 0)
  startAtRef.current = opts.startAt ?? 0
  const [state, setState] = useState<PlayerSnapshot>(EMPTY)
  const hlsRef = useRef<Hls | null>(null)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const optsRef = useRef<QualityOption[]>([])
  const [nonce, setNonce] = useState(0)
  const stallSince = useRef<number | null>(null)
  const stallCount = useRef(0) // kolejne zawieszenia bez odzysku obrazu (live): przy 2. odbudowujemy playera

  const applyCap = useCallback(() => {
    const hls = hlsRef.current
    if (!hls) return
    const p = prefsRef.current
    const opts = optsRef.current
    if (p.quality !== 'auto') {
      const want = opts.find((o) => o.height === p.quality) ?? opts.find((o) => o.height < (p.quality as number)) ?? opts[opts.length - 1]
      // ręczny wybór: natychmiast (currentLevel czyści bufor), bez czekania na kolejne segmenty
      if (want) hls.currentLevel = want.index
      hls.autoLevelCapping = -1
      return
    }
    hls.nextLevel = -1
    const hint = connectionHintCap()
    const cap = Math.min(p.dataSaver ? 480 : 9999, hint ?? 9999)
    if (cap === 9999) {
      hls.autoLevelCapping = -1
    } else {
      const allowed = opts.filter((o) => o.height <= cap)
      hls.autoLevelCapping = (allowed[0] ?? opts[opts.length - 1])?.index ?? -1
    }
  }, [])

  // (re)tworzenie playera przy zmianie źródła / reload
  useEffect(() => {
    const video = videoRef.current
    if (!video || !src) return
    let disposed = false
    let cleanupRetry = () => {}
    setState({ ...EMPTY })
    stallSince.current = null
    stallCount.current = 0
    video.volume = prefsRef.current.volume
    video.muted = prefsRef.current.muted

    const tryPlay = () => {
      video.play().then(
        () => setState((s) => ({ ...s, needsGesture: false })),
        () => {
          // autoplay z dźwiękiem zablokowany -> start bez dźwięku + znacznik
          video.muted = true
          video.play().then(
            () => setState((s) => ({ ...s, needsGesture: true })),
            () => setState((s) => ({ ...s, needsGesture: true, playing: false })),
          )
        },
      )
    }

    if (Hls.isSupported()) {
      const hls = new Hls(vod ? vodHlsConfig(startAtRef.current) : hlsConfig(prefsRef.current.lowLatency))
      hlsRef.current = hls
      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        const opts = toQualityOptions(data.levels)
        optsRef.current = opts
        const p = prefsRef.current
        if (p.quality === 'auto') {
          hls.startLevel = pickStartLevel(opts, p.dataSaver)
        }
        applyCap()
        setState((s) => ({ ...s, ready: true, qualities: opts }))
        tryPlay()
      })
      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, d) => {
        const lv = hls.levels[d.level]
        const idx = optsRef.current.findIndex((o) => o.height === lv?.height)
        setState((s) => ({ ...s, activeLevel: idx }))
      })
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_e, d) => {
        setState((s) => ({
          ...s,
          audioTracks: d.audioTracks.map((t, i) => ({ index: i, label: trackLabel(t, i), lang: t.lang })),
          activeAudio: hls.audioTrack,
        }))
      })
      hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, () => setState((s) => ({ ...s, activeAudio: hls.audioTrack })))
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_e, d) => {
        const tracks = d.subtitleTracks.map((t, i) => ({ index: i, label: trackLabel(t, i), lang: t.lang }))
        const want = prefsRef.current.captions
        let active = -1
        if (want) {
          const i = tracks.findIndex((t) => t.lang === want)
          if (i >= 0) active = i
        }
        hls.subtitleTrack = active
        hls.subtitleDisplay = active >= 0
        setState((s) => ({ ...s, captionTracks: tracks, activeCaption: active }))
      })
      // Ponawianie po zerwaniu: kanał na żywo i nagranie wracają same (live od krawędzi, VOD od miejsca, w którym stanęło).
      // 401/403 w nagraniu to wygasły token (Exclusive) — tego nie ponawiamy, odświeża go aplikacja (nowe `src`).
      let retries = 0
      let retryTimer: number | undefined
      const MAX_QUIET_RETRIES = 15 // po tylu próbach pokazujemy komunikat, ale dalej próbujemy
      // Kanał bez mastera (404 na master.m3u8): raz przechodzimy na index.m3u8 (pojedyncza jakość)
      let curSrc = src
      let pending = false // jedna próba naraz: kilka błędów z jednego żądania nie podbija licznika
      const scheduleRetry = () => {
        if (pending) return
        pending = true
        retries += 1
        setState((s) => ({ ...s, buffering: true }))
        if (retries > MAX_QUIET_RETRIES) {
          const msg = vod ? 'Brak połączenia z nagraniem. Próbuję ponownie…' : 'Kanał w tej chwili nic nie nadaje'
          setState((s) => ({ ...s, error: msg }))
        }
        window.clearTimeout(retryTimer)
        retryTimer = window.setTimeout(() => {
          pending = false
          if (disposed) return
          if (hls.levels.length === 0) hls.loadSource(curSrc) // manifest się nie pobrał: od nowa
          else hls.startLoad(vod ? video.currentTime : -1)
        }, Math.min(1000 * retries, 5000))
      }
      // obraz wrócił: zerujemy licznik i zdejmujemy komunikat
      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        if (retries === 0) return
        retries = 0
        setState((s) => (s.error ? { ...s, error: null, errorCode: 0 } : s))
      })
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (disposed || !data.fatal) return
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          const code = data.response?.code
          if (vod && (code === 401 || code === 403)) {
            setState((s) => ({ ...s, error: 'Dostęp do nagrania wygasł albo wymaga aplikacji.', errorCode: code }))
            hls.destroy()
            return
          }
          if (!vod && code === 404 && hls.levels.length === 0 && curSrc.endsWith('/master.m3u8')) {
            curSrc = curSrc.replace(/master\.m3u8$/, 'index.m3u8')
            hls.loadSource(curSrc)
            return
          }
          if (vod && code === 404 && retries >= 4) {
            setState((s) => ({ ...s, error: 'Nie znaleziono nagrania.', errorCode: 404 }))
            hls.destroy()
            return
          }
          scheduleRetry()
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError()
        } else {
          setState((s) => ({ ...s, error: 'Nie udało się załadować strumienia.' }))
          hls.destroy()
        }
      })
      cleanupRetry = () => window.clearTimeout(retryTimer)
      hls.attachMedia(video)
      hls.loadSource(src)
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // natywne HLS (Safari/iOS bez MSE): jakości/ścieżki zarządza system
      video.src = src
      setState((s) => ({ ...s, mode: 'native', ready: true }))
      tryPlay()
    } else {
      setState((s) => ({ ...s, error: 'Ta przeglądarka nie obsługuje HLS.' }))
    }

    const onWaiting = () => setState((s) => ({ ...s, buffering: true }))
    const onPlaying = () => setState((s) => ({ ...s, buffering: false, playing: true }))
    const onPause = () => setState((s) => ({ ...s, playing: false }))
    const onCanPlay = () => setState((s) => ({ ...s, buffering: false }))
    const onErr = () => {
      if (hlsRef.current) return
      setState((s) => ({ ...s, error: 'Błąd odtwarzania.' }))
    }
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('playing', onPlaying)
    video.addEventListener('pause', onPause)
    video.addEventListener('canplay', onCanPlay)
    video.addEventListener('error', onErr)

    const online = () => hlsRef.current?.startLoad()
    window.addEventListener('online', online)

    const tick = window.setInterval(() => {
      const hls = hlsRef.current
      let ws = 0
      let we = 0
      const seek = video.seekable
      if (seek.length) {
        ws = seek.start(0)
        we = seek.end(seek.length - 1)
      }
      if (video.buffered.length) ws = Math.min(ws || Infinity, video.buffered.start(0))
      if (!Number.isFinite(ws)) ws = 0
      if (vod) {
        ws = 0
        we = Number.isFinite(video.duration) ? video.duration : we
      }
      const edge = hls?.liveSyncPosition && hls.liveSyncPosition > 0 ? Math.max(hls.liveSyncPosition, we - 1) : we
      const behind = vod ? 0 : Math.max(0, we - video.currentTime)
      const q = (video as HTMLVideoElement & { getVideoPlaybackQuality?: () => VideoPlaybackQuality }).getVideoPlaybackQuality?.()
      let ahead = 0
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.currentTime >= video.buffered.start(i) && video.currentTime <= video.buffered.end(i)) ahead = video.buffered.end(i) - video.currentTime
      }
      const ranges: { start: number; end: number }[] = []
      for (let i = 0; i < video.buffered.length; i++) ranges.push({ start: video.buffered.start(i), end: video.buffered.end(i) })
      // watchdog: zawieszony bufor -> restart ładowania; na żywo szybciej, a gdy to nie pomaga (np. po zmianie numeracji
      // playlisty po restarcie pakowacza) odbudowujemy playera od zera
      if (video.readyState < 3 && !video.paused && !video.ended) {
        stallSince.current ??= Date.now()
        if (Date.now() - stallSince.current > (vod ? 10000 : 6000)) {
          stallSince.current = Date.now()
          stallCount.current += 1
          if (!vod && stallCount.current >= 2) {
            stallCount.current = 0
            setNonce((n) => n + 1)
            return
          }
          hls?.startLoad(vod ? video.currentTime : -1)
          if (hls && !vod && behind > 4) video.currentTime = Math.max(ws, edge - 2)
        }
      } else {
        stallSince.current = null
        if (video.readyState >= 3) stallCount.current = 0
      }
      setState((s) =>
        s.error
          ? s
          : {
              ...s,
              windowStart: ws,
              windowEnd: we,
              currentTime: video.currentTime,
              behind,
              latency: hls?.latency ?? behind,
              isLive: !vod && behind <= LIVE_THRESHOLD_S,
              bandwidth: hls?.bandwidthEstimate ?? 0,
              bufferAhead: ahead,
              buffered: sameRanges(s.buffered, ranges) ? s.buffered : ranges,
              dropped: q?.droppedVideoFrames ?? 0,
              playing: !video.paused,
              activeLevel: hls && hls.currentLevel >= 0 ? optsRef.current.findIndex((o) => o.height === hls.levels[hls.currentLevel]?.height) : s.activeLevel,
            },
      )
    }, 400)

    return () => {
      disposed = true
      cleanupRetry()
      window.clearInterval(tick)
      window.removeEventListener('online', online)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('canplay', onCanPlay)
      video.removeEventListener('error', onErr)
      hlsRef.current?.destroy()
      hlsRef.current = null
      video.removeAttribute('src')
      video.load()
    }
  }, [src, nonce, videoRef, applyCap, vod])

  const v = () => videoRef.current

  const goLive = useCallback(() => {
    const video = v()
    if (!video || vod) return
    const hls = hlsRef.current
    const seek = video.seekable
    const end = seek.length ? seek.end(seek.length - 1) : video.currentTime
    video.currentTime = hls?.liveSyncPosition && hls.liveSyncPosition > 0 ? hls.liveSyncPosition : Math.max(0, end - 2)
    void video.play().catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vod])

  /** Czy pozycja pauzy nie ma już danych w oknie playlisty (po dłuższej pauzie okno ucieka do przodu). */
  const outsideLiveWindow = (video: HTMLVideoElement): boolean => {
    const seek = video.seekable
    if (!seek.length) return true
    if (video.currentTime < seek.start(0) + 0.5) return true
    // Firefox bywa nieprecyzyjny z `seekable` na żywo: sprawdzamy wprost, czy fragment tuż za zbuforowanym końcem
    // nadal jest w playliście. Jeśli okno uciekło dalej, po wznowieniu doszłoby do dziury i kółka bez końca.
    const hls = hlsRef.current
    const frags = hls && hls.currentLevel >= 0 ? hls.levels[hls.currentLevel]?.details?.fragments : undefined
    if (frags?.length) {
      let end = video.currentTime
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.currentTime >= video.buffered.start(i) - 0.1 && video.currentTime <= video.buffered.end(i)) end = video.buffered.end(i)
      }
      if (end < frags[0].start - 0.1) return true
    }
    return false
  }

  const api: UsePlayer = {
    state,
    togglePlay: () => {
      const video = v()
      if (!video) return
      if (video.paused) {
        video.muted = prefsRef.current.muted
        if (!vod && outsideLiveWindow(video)) goLive() // miejsce pauzy wypadło z okna playlisty: skocz na żywo
        void video.play().catch(() => undefined)
        setState((s) => ({ ...s, needsGesture: false }))
      } else video.pause()
    },
    play: () => {
      const video = v()
      if (video && !vod && video.paused && outsideLiveWindow(video)) goLive()
      void video?.play().catch(() => undefined)
    },
    pause: () => v()?.pause(),
    seekTo: (t) => {
      const video = v()
      if (!video) return
      const lo = state.windowStart
      const hi = state.windowEnd
      video.currentTime = Math.min(Math.max(t, lo), hi)
    },
    seekBy: (d) => {
      const video = v()
      if (!video) return
      const lo = state.windowStart
      const hi = state.windowEnd
      video.currentTime = Math.min(Math.max(video.currentTime + d, lo), hi)
    },
    goLive,
    setVolume: (vol) => {
      const video = v()
      const x = Math.min(1, Math.max(0, vol))
      if (video) {
        video.volume = x
        video.muted = x === 0
      }
      onPrefs({ volume: x || prefsRef.current.volume, muted: x === 0 })
    },
    setMuted: (m) => {
      const video = v()
      if (video) video.muted = m
      onPrefs({ muted: m })
      setState((s) => ({ ...s, needsGesture: m ? s.needsGesture : false }))
    },
    setQuality: (q) => {
      prefsRef.current = { ...prefsRef.current, quality: q }
      onPrefs({ quality: q })
      applyCap()
    },
    setAudio: (i) => {
      if (hlsRef.current) hlsRef.current.audioTrack = i
    },
    setCaption: (i) => {
      const hls = hlsRef.current
      if (hls) {
        hls.subtitleTrack = i
        hls.subtitleDisplay = i >= 0
      }
      const lang = i >= 0 ? state.captionTracks[i]?.lang ?? null : null
      onPrefs({ captions: lang })
      setState((s) => ({ ...s, activeCaption: i }))
    },
    setLowLatency: (on) => {
      const hls = hlsRef.current
      if (hls) {
        const c = hlsConfig(on)
        hls.config.liveSyncDurationCount = c.liveSyncDurationCount
        hls.config.liveMaxLatencyDurationCount = c.liveMaxLatencyDurationCount
        hls.config.maxLiveSyncPlaybackRate = c.maxLiveSyncPlaybackRate
        hls.config.maxBufferLength = c.maxBufferLength
      }
      onPrefs({ lowLatency: on })
      if (on) goLive()
    },
    setDataSaver: (on) => {
      prefsRef.current = { ...prefsRef.current, dataSaver: on }
      onPrefs({ dataSaver: on })
      applyCap()
    },
    reload: () => setNonce((n) => n + 1),
  }
  return api
}

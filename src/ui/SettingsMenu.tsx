import type { Prefs } from '../lib/prefs'
import type { UsePlayer } from '../player/usePlayer'
import { ChevronLeft, CloseIcon } from './icons'

export type MenuView = 'main' | 'quality' | 'captions' | 'audio'

interface Props {
  view: MenuView
  compact: boolean
  player: UsePlayer
  prefs: Prefs
  onView(v: MenuView): void
  onClose(): void
  onStats(on: boolean): void
  /** nagranie (VOD): bez opcji dotyczących transmisji na żywo */
  vod?: boolean
}

const TITLES: Record<MenuView, string> = { main: 'USTAWIENIA', quality: 'JAKOŚĆ', captions: 'NAPISY', audio: 'DŹWIĘK' }

export default function SettingsMenu({ view, compact, player, prefs, onView, onClose, onStats, vod }: Props) {
  const s = player.state
  const activeH = s.qualities[s.activeLevel]?.height
  const qualityValue = prefs.quality === 'auto' ? `Auto${activeH ? ` · ${activeH}p` : ''}` : `${prefs.quality}p`
  const capName = s.activeCaption >= 0 ? s.captionTracks[s.activeCaption]?.label : 'Wyłączone'

  const back = () => (view === 'main' ? onClose() : onView('main'))

  return (
    <div className={`menu${compact ? ' compact' : ''}`} role="dialog" aria-label="Ustawienia playera" onClick={(e) => e.stopPropagation()}>
      <div className="menu-head">
        <button className="back" onClick={back} aria-label="Wstecz">
          <ChevronLeft />
          {TITLES[view]}
        </button>
        <div className="spacer" />
        <button className="ico-btn" onClick={onClose} aria-label="Zamknij ustawienia">
          <CloseIcon />
        </button>
      </div>
      <div className="menu-list">
        {view === 'main' && (
          <>
            <button className="row" onClick={() => onView('quality')}>
              <span>Jakość</span>
              <span className="val">{qualityValue}</span>
            </button>
            <button className="row" onClick={() => onView('captions')} disabled={!s.captionTracks.length}>
              <span>Napisy</span>
              <span className="val">{s.captionTracks.length ? capName : 'Brak'}</span>
            </button>
            <button className="row" onClick={() => onView('audio')} disabled={s.audioTracks.length < 2}>
              <span>Ścieżka dźwiękowa</span>
              <span className="val">{s.audioTracks.length > 1 ? s.audioTracks[s.activeAudio]?.label : 'Jedna'}</span>
            </button>
            {!vod && (
              <button className="row" onClick={() => player.setLowLatency(!prefs.lowLatency)} role="switch" aria-checked={prefs.lowLatency}>
                <span>Niskie opóźnienie</span>
                <span className="val">{prefs.lowLatency ? 'Włączone' : 'Wyłączone'}</span>
              </button>
            )}
            <button className="row" onClick={() => player.setDataSaver(!prefs.dataSaver)} role="switch" aria-checked={prefs.dataSaver}>
              <span>Oszczędzanie danych</span>
              <span className="val">{prefs.dataSaver ? 'Włączone' : 'Wyłączone'}</span>
            </button>
            <button className="row" onClick={() => onStats(!prefs.stats)} role="switch" aria-checked={prefs.stats}>
              <span>Statystyki</span>
              <span className="val">{prefs.stats ? 'Widoczne' : 'Ukryte'}</span>
            </button>
          </>
        )}

        {view === 'quality' && (
          <>
            <Option
              selected={prefs.quality === 'auto'}
              label="Auto"
              hint={`Dobiera do łącza${activeH ? ` · teraz ${activeH}p` : ''} · start 720p`}
              onPick={() => {
                player.setQuality('auto')
                onView('main')
              }}
            />
            {s.qualities.map((q) => (
              <Option
                key={q.index}
                selected={prefs.quality === q.height}
                label={q.label}
                hint={`${q.height === 720 ? 'Domyślna · ' : ''}ok. ${(q.bitrate / 1e6).toFixed(1)} Mb/s`}
                onPick={() => {
                  player.setQuality(q.height as 720 | 480 | 240)
                  onView('main')
                }}
              />
            ))}
            {s.qualities.length < 2 && (
              <p style={{ margin: '8px 12px', fontSize: 12, color: 'var(--muted)' }}>
                Serwer wystawia {s.qualities.length || 'jeden'} wariant jakości — pozostałe pojawią się, gdy master playlista będzie miała 720p / 480p / 240p.
              </p>
            )}
          </>
        )}

        {view === 'captions' && (
          <>
            <Option
              selected={s.activeCaption < 0}
              label="Wyłączone"
              onPick={() => {
                player.setCaption(-1)
                onView('main')
              }}
            />
            {s.captionTracks.map((t) => (
              <Option
                key={t.index}
                selected={s.activeCaption === t.index}
                label={t.label}
                onPick={() => {
                  player.setCaption(t.index)
                  onView('main')
                }}
              />
            ))}
          </>
        )}

        {view === 'audio' &&
          s.audioTracks.map((t) => (
            <Option
              key={t.index}
              selected={s.activeAudio === t.index}
              label={t.label}
              onPick={() => {
                player.setAudio(t.index)
                onView('main')
              }}
            />
          ))}
      </div>
    </div>
  )
}

function Option({ selected, label, hint, onPick }: { selected: boolean; label: string; hint?: string; onPick(): void }) {
  return (
    <button className={`row${selected ? ' sel' : ''}`} onClick={onPick} role="menuitemradio" aria-checked={selected} style={{ marginBottom: 4 }}>
      <span>
        {label}
        {hint && <span className="hint">{hint}</span>}
      </span>
      <span className="mark">{selected ? '✓' : ''}</span>
    </button>
  )
}

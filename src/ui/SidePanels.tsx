import type { Channel } from '../lib/channels'
import { epgFor, nowAndNext, type EpgMap } from '../lib/epg'

interface Props {
  channels: Channel[]
  epg: EpgMap
  slug: string
  channelsOpen: boolean
  epgOpen: boolean
  onSelect(slug: string): void
}

const fmt = (t: number) => new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })

export default function SidePanels({ channels, epg, slug, channelsOpen, epgOpen, onSelect }: Props) {
  const cur = channels.find((c) => c.slug === slug)
  const name = cur?.name ?? slug
  const progs = epgFor(epg, cur?.keys ?? [slug])
  const now = Date.now()
  const { current } = nowAndNext(progs, now)
  const upcoming = progs.filter((p) => p.end > now).slice(0, 8)

  return (
    <>
      <aside className={`side left${channelsOpen ? ' open' : ''}`} aria-label="Kanały" aria-hidden={!channelsOpen} inert={!channelsOpen}>
        <h3>KANAŁY</h3>
        {channels.map((c) => (
          <button key={c.slug} className={`chan${c.slug === slug ? ' sel' : ''}`} onClick={() => onSelect(c.slug)}>
            <span className="logo">{c.logo ? <img src={c.logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 6 }} /> : c.name.slice(0, 4).toUpperCase()}</span>
            <span>
              <div className="n">{c.name}</div>
              {c.description && <div className="d">{c.description}</div>}
            </span>
          </button>
        ))}
      </aside>

      <aside className={`side right${epgOpen ? ' open' : ''}`} aria-label="Program" aria-hidden={!epgOpen} inert={!epgOpen}>
        <h3>
          PROGRAM · {name.toUpperCase()}
        </h3>
        {upcoming.length === 0 && <div className="prog"><span className="p">Brak danych programu dla tego kanału.</span></div>}
        {upcoming.map((p) => {
          const isNow = p === current
          const pct = Math.min(100, Math.max(0, ((now - p.start) / (p.end - p.start)) * 100))
          return (
            <div key={p.start} className={`prog${isNow ? ' now' : ''}`}>
              <span className="t">{fmt(p.start)}</span>
              <span className="p" style={{ flex: 1 }}>
                {p.title}
                {p.virtual && <small>blok ciągły</small>}
                {p.description && <small>{p.description}</small>}
                {isNow && (
                  <div className="bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                )}
              </span>
            </div>
          )
        })}
      </aside>
    </>
  )
}

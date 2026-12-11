import type { Channel } from "../lib/channels";
import { epgFor, nowAndNext, type EpgMap } from "../lib/epg";
import { Fragment } from "react";
import { formatDay, formatTime } from "../lib/format";
import { RefreshIcon } from "./icons";

interface Props {
  channels: Channel[];
  epg: EpgMap;
  slug: string;
  channelsOpen: boolean;
  epgOpen: boolean;
  onSelect(slug: string): void;
  onRefreshEpg?(): void;
  epgLoading?: boolean;
}

export function ChannelList({
  channels,
  slug,
  onSelect,
}: Pick<Props, "channels" | "slug" | "onSelect">) {
  return (
    <>
      {channels.map((c) => (
        <button
          key={c.slug}
          className={`chan${c.slug === slug ? " sel" : ""}`}
          onClick={() => onSelect(c.slug)}
          aria-current={c.slug === slug}
        >
          <span className="logo">
            {c.logo ? (
              <img
                src={c.logo}
                alt=""
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  borderRadius: 6,
                }}
              />
            ) : (
              c.name.slice(0, 4).toUpperCase()
            )}
          </span>
          <span>
            <div className="n">{c.name}</div>
            {c.description && <div className="d">{c.description}</div>}
          </span>
        </button>
      ))}
    </>
  );
}

export function ProgramList({
  channels,
  epg,
  slug,
}: Pick<Props, "channels" | "epg" | "slug">) {
  const cur = channels.find((c) => c.slug === slug);
  const progs = epgFor(epg, cur?.keys ?? [slug]);
  const now = Date.now();
  const { current } = nowAndNext(progs, now);
  const upcoming = progs.filter((p) => p.end > now).slice(0, 8);
  if (upcoming.length === 0)
    return (
      <div className="prog">
        <span className="p">Brak danych programu dla tego kanału.</span>
      </div>
    );
  return (
    <>
      {upcoming.map((p, i) => {
        // nagłówek z datą tylko przy pierwszym programie danego dnia
        const newDay =
          i === 0 ||
          new Date(p.start).toDateString() !==
            new Date(upcoming[i - 1].start).toDateString();
        const isNow = p === current;
        const pct = Math.min(
          100,
          Math.max(0, ((now - p.start) / (p.end - p.start)) * 100),
        );
        return (
          <Fragment key={p.start}>
            {newDay && <div className="day">{formatDay(p.start, now)}</div>}
            <div className={`prog${isNow ? " now" : ""}`}>
              <span className="t">{formatTime(p.start)}</span>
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
          </Fragment>
        );
      })}
    </>
  );
}

export default function SidePanels({
  channels,
  epg,
  slug,
  channelsOpen,
  epgOpen,
  onSelect,
  onRefreshEpg,
  epgLoading,
}: Props) {
  const name = channels.find((c) => c.slug === slug)?.name ?? slug;
  return (
    <>
      <aside
        className={`side left${channelsOpen ? " open" : ""}`}
        aria-label="Kanały"
        aria-hidden={!channelsOpen}
        inert={!channelsOpen}
      >
        <h3>KANAŁY</h3>
        <ChannelList channels={channels} slug={slug} onSelect={onSelect} />
      </aside>
      <aside
        className={`side right${epgOpen ? " open" : ""}`}
        aria-label="Program"
        aria-hidden={!epgOpen}
        inert={!epgOpen}
      >
        <div className="side-head">
          <h3>PROGRAM · {name.toUpperCase()}</h3>
          {onRefreshEpg && (
            <button
              className={`ico-btn refresh${epgLoading ? " spin" : ""}`}
              onClick={onRefreshEpg}
              disabled={epgLoading}
              aria-label="Odśwież program"
              title="Odśwież program"
            >
              <RefreshIcon />
            </button>
          )}
        </div>
        <ProgramList channels={channels} epg={epg} slug={slug} />
      </aside>
    </>
  );
}

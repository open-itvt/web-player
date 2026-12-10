# web-player (iTV Player)

Player HLS dla iTVT — `player-itv.itvt.xyz/channels/<slug>`. React + TypeScript + hls.js, budowany Vite.

## Uruchomienie

```bash
pnpm install
pnpm dev          # http://localhost:5173/channels/itvt
pnpm test         # testy jednostkowe (parser kanałów/EPG, wybór jakości)
pnpm build        # tsc + vite build -> dist/
```

## Funkcje

- **Niskie opóźnienie**: hls.js `lowLatencyMode`, `liveSyncDurationCount: 2`, goniący live (`maxLiveSyncPlaybackRate`); przełącznik w ustawieniach.
- **Jakość**: Auto (start 720p, dalej ABR wg łącza; respektuje `saveData` / `effectiveType`) oraz 720p / 480p / 240p ręcznie. Menu pokazuje tylko warianty, które są w `master.m3u8`.
- **Napisy** (WebVTT w HLS) i **ścieżki audio** (`EXT-X-MEDIA`).
- **DVR**: okno wstecz z bufora (90 s), `−10 s` / `+10 s`, „NA ŻYWO / OGLĄDAJ NA ŻYWO”.
- PiP, Remote Playback (Cast/AirPlay), pełny ekran (z blokadą poziomu na mobile), oszczędzanie danych, statystyki.
- W pełnym ekranie panele: **Kanały** (lewy) i **Program/EPG** (prawy).
- Mobile: duże cele dotyku, podwójne stuknięcie ±10 s, ustawienia jako panel na całym embedzie.
- Skróty: `Spacja/K` play, `M` wycisz, `F` pełny ekran, `P` PiP, `C` napisy, `L` na żywo, `←/→` ±10 s, `↑/↓` głośność.
- Preferencje w `localStorage` (głośność, jakość, napisy, tryb opóźnienia, ostatni kanał).

## Adresy

- `/channels/<slug>` — kanał; `/` → ostatni lub `itvt`.
- Strumień: `https://video-itv.itvt.xyz/live/<slug>/index.m3u8` (`VITE_STREAM_BASE`).
- API: `https://api.itvt.xyz/api/channels`, `/api/epg` (`VITE_API_BASE`). Parser przyjmuje listę oraz `{channels:[…]}`; przy błędzie wraca do wbudowanych `itvt` i `o-stream`.
- Parametry: `?controls=false` (bez UI), `?muted=1`. `?src=<m3u8>` tylko w dev lub przy buildzie z `VITE_ALLOW_SRC=1`.

## API postMessage (zgodne ze starym playerem)

Do iframe: `{type:'play'|'pause'|'togglePlay'}`, `{type:'setVolume', volume:0–100}`, `{type:'mute', active}`, `{type:'seek', time}`, `{type:'fullscreen', active}`.
Z iframe do rodzica: `{source:'itv-player', type:'state', channel, playing, live, quality}`.

## Serwer

Menu jakości, napisów i audio działa tak, jak master playlista na to pozwala. Dziś `video-itv.itvt.xyz/live/itvt/index.m3u8` ma jeden wariant, więc 720/480/240 pojawią się po wystawieniu `master.m3u8` z trzema wariantami (np. ffmpeg `-var_stream_map`, segmenty 1–2 s).

## Wdrożenie

Vercel (`vercel.json`: SPA rewrite + `frame-ancestors` dla `*.itvt.xyz`).

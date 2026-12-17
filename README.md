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
- **Mobile pionowo** (≤700 px, portrait): player 16:9 u góry, pod nim nazwa kanału, zakładki **Program** / **Kanały** i lista (wybór kanału wraca do Programu). `?layout=embed` wymusza sam player (np. mały iframe).
- **Pełny ekran jest prawdziwy** (Fullscreen API): player zajmuje cały ekran, reszta strony znika, wyjście `Esc` / przyciskiem. Wymaga `allow="fullscreen"` na iframe (iVOD ma). Gdy przeglądarka odmówi, player zasygnalizuje to i użyje trybu w ramce (`Esc` też z niego wychodzi). iPhone: systemowy pełny ekran wideo (sam się obraca).
- **Pełny ekran na telefonie** jest tylko poziomy: Android blokuje orientację na `landscape`, a iPhone (brak blokady) dostaje własny pełny ekran obrócony w CSS. Panele Kanały / Program są tam domyślnie zwinięte (otwierane przyciskami u góry); na desktopie Program jest otwarty.
- Mobile: duże cele dotyku, podwójne stuknięcie ±10 s, ustawienia jako panel na całym embedzie.
- Skróty: `Spacja/K` play, `M` wycisz, `F` pełny ekran, `P` PiP, `C` napisy, `L` na żywo, `←/→` ±10 s, `↑/↓` głośność.
- Preferencje w `localStorage` (głośność, jakość, napisy, tryb opóźnienia, ostatni kanał).

## Adresy i dane z API

Player dopasowuje się do API automatycznie — nie ma w nim na sztywno listy kanałów:

- **`/`** — kanoniczny adres. Kanał wybiera się sam: ostatnio oglądany, a gdy go nie ma w API — pierwszy z `/api/channels`. `?channel=<id|slug|nazwa>` wskazuje kanał (bez względu na wielkość liter).
- **`/watch`** i **`/channels/<slug>`** — wsteczna zgodność: przekierowują na `/` (stary slug zamienia się na `/?channel=<slug>`, więc stare linki nadal otwierają właściwy kanał). Nieznany kanał → domyślny.
- **Kanały**: `GET /api/channels` (same-origin; `vercel.json` przekierowuje na `https://api.itvt.xyz/api/channels`, bo API nie wysyła nagłówków CORS) (lista albo `{channels:[…]}`), odświeżane co 60 s, cache w `localStorage` (start bez czekania na sieć). Z wpisu bierze `id/slug/nazwę`, opis, `logo`, a jeśli API poda adres HLS (`streamUrl`/`hlsUrl`/`stream`/`playlist`/`url`) — używa go; w przeciwnym razie `https://video-itv.itvt.xyz/live/<slug>/index.m3u8` (`VITE_STREAM_BASE`).
- **EPG**: `GET /api/epg` (same-origin; rewrite na `https://epg.itvt.xyz/api/epg`), co 5 min; dopasowanie do kanału po id, slugu lub nazwie.
- **`/vod/<id>`** — nagranie. `<id>` to `id` z `/api/vod` (np. `test-vod`), `name` (`test_vod`) albo od razu slug w proxy VOD. Pozycje z własnego proxy (`url` = `https://assets-vod.itvt.xyz/player?v=<slug>`) grają w tym playerze z `https://assets-vod.itvt.xyz/vod/<slug>/master.m3u8` (jakość Auto / 720 / 480 / 240, napisy i audio, jeśli są w playliście, miniatura `thumb.jpg` jako plakat). Pozostałe pozycje (Odysee) otwierają się jako embed `https://odysee.com/$/embed/<name>/<claimId>`. Lista: `GET /api/vod` (same-origin → `https://api.itvt.xyz/api/vod`; `/api/thumb/*` też). Adres proxy: `VITE_VOD_BASE`.
- **Exclusive** (wczesny dostęp tylko w aplikacjach): pozycje z `exclusive.publicAt` grają wyłącznie z tokenem od serwera — bez niego player pokazuje ekran „Exclusive w aplikacji” i nie wysyła żądań o strumień.
- Gdy API nie odpowiada: ostatnia zapamiętana lista, a w ostateczności wbudowane `itvt` i `o-stream`.
- Parametry: `?controls=false` (bez UI), `?muted=1`. `?src=<m3u8>` tylko w dev lub przy buildzie z `VITE_ALLOW_SRC=1`. `VITE_API_BASE` zmienia adres API.

## API postMessage (zgodne ze starym playerem)

Do iframe: `{type:'play'|'pause'|'togglePlay'}`, `{type:'setVolume', volume:0–100}`, `{type:'mute', active}`, `{type:'seek', time}`, `{type:'fullscreen', active}`.
Z iframe do rodzica: `{source:'itv-player', type:'state', channel, playing, live, quality}`.

## Serwer

Menu jakości, napisów i audio działa tak, jak master playlista na to pozwala. Dziś `video-itv.itvt.xyz/live/itvt/index.m3u8` ma jeden wariant, więc 720/480/240 pojawią się po wystawieniu `master.m3u8` z trzema wariantami (np. ffmpeg `-var_stream_map`, segmenty 1–2 s).

## Wdrożenie

Vercel (`vercel.json`: przekierowania API, SPA rewrite i `frame-ancestors` — `'self'`, `*.itvt.xyz` (w tym vod / app / desktop-app) oraz `tauri://localhost` i `http://tauri.localhost` dla aplikacji).

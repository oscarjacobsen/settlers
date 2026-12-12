# Fjordheim

Et originalt strategispill på sekskantbrett: samle ressurser langs fjorden, handle med de andre høvdingene og bygg stier, gårder og borger. Først til 10 ærespoeng vinner.

**Spill her:** https://oscarjacobsen.github.io/settlers/

## Funksjoner
- **Installerbar app (PWA)** som virker helt offline etter første besøk.
- **Samme enhet:** 2–6 spillere sender enheten rundt.
- **Nettspill:** én er vert og deler en romkode/QR. Virker over internett og på samme Wi-Fi (WebRTC peer-to-peer, signalering via PeerJS sin gratis server).
- **Lokalt nett uten internett:** vert og gjest bytter en invitasjons- og svarkode (QR eller tekst). Ingen server.
- **Utvidelser:** *Havferd* (sjø, skip og ukjente øyer), *Varsler* (hendelseskort hver tur), og større brett for 5–6 spillere.

## Teknisk
Ren HTML/CSS/JavaScript uten byggesteg. Spillmotoren (`js/engine.js`) er en ren funksjon `apply(state, action)`; verten er autoritativ og sender ny tilstand til gjestene.

- `js/board.js` – brettgenerering og geometri
- `js/engine.js` – regler
- `js/render.js` – SVG-grafikk
- `js/net.js` – PeerJS og manuell WebRTC/QR
- `js/main.js` – grensesnitt
- `sw.js` – offline-cache

Kjør lokalt: `python3 -m http.server` og åpne http://localhost:8000. Test motoren: `node tests/sim.mjs`.

Publiseres automatisk til GitHub Pages ved push til `main` (`.github/workflows/pages.yml`).

Tredjepartsbiblioteker i `vendor/`: PeerJS (MIT), qrcode-generator (MIT), jsQR (Apache-2.0).

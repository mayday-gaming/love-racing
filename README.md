<div align="center">

<a href="https://mayday-gaming.github.io/love-racing/"><img src="docs/cover.jpg" alt="Luca's kart on the track, chasing Cupido the bot, in third person under a purple sky" width="860"></a>

# Love Racing

**Kart racing for two on a big screen, with your phones as controllers.**

[![Play in your browser](https://img.shields.io/badge/▶_play-in_your_browser-e0457b?style=for-the-badge)](https://mayday-gaming.github.io/love-racing/)

![version: 0.1.0](https://img.shields.io/badge/version-0.1.0-3f8f88) ![players: 1-2](https://img.shields.io/badge/players-1--2-555) ![platform: PC or TV + phones](https://img.shields.io/badge/platform-PC_or_TV_+_phones-555) [![licence: MIT](https://img.shields.io/badge/licence-MIT-34476e)](LICENSE)

</div>

Open the game on a PC or TV, scan the QR code with your phones, and you are on the starting grid. Playing alone? Race against **Cupido**, the bot.

No apps to install and no server to run: the game is a static site, and the phones talk to the screen directly over your Wi-Fi.

## Features

- Chibi drivers you design on your phone, with a live 3D preview
- Steer by tilt or touch, with gas, brake and a drift button: hold it through a corner for a blue, orange or pink mini-turbo
- Mario Kart-style items: turbo, Cupid's arrow, bouncing heart, chocolate trap, love shield, petal storm
- Tracks inspired by real places: Lago di Scanno, Loch Ness, Tobermory, the Isle of Skye, Lago di Lesina and Rovaniemi
- Grand Prix with a saved rivalry, time trial with ghosts, balloon battle and Double Dash (two phones on one kart)
- Jump ramps with mid-air tricks, turbo pads, mud, swans and road crossers
- A new synthesised song every race, plus engines, drifts and jingles
- A slow-motion finish replay

## Run it locally

```sh
npm install
npm run dev        # Vite on your LAN; open the "Network" URL on the PC
npm run build      # type-check + production build into dist/
npm test           # headless race simulation (bots lap the track)
```

| Screen URL option | Effect |
| --- | --- |
| `?laps=N` | Race length, 1-9 laps (default 3) |
| `?net=local` | Single-PC mode: open the controller in other tabs of the same browser |
| `?debug` | Exposes `window.loveRacing` in the console |

Phones and screen must be on the same network; tilt steering needs HTTPS on iOS.

## Built with

- TypeScript and [Vite](https://vitejs.dev)
- [three.js](https://threejs.org) rendering over a pure TypeScript race simulation
- [PeerJS](https://peerjs.com) for the WebRTC handshake
- Web Audio for music and effects

## Changelog and authors

- What changed in each version: [CHANGELOG.md](CHANGELOG.md)
- Who made what, and the work by others it uses: [AUTHORS.md](AUTHORS.md)

## Licence

Released under the MIT licence: see [LICENSE](LICENSE).

---

<div align="center">

<sub>Part of <a href="https://mayday-gaming.github.io/"><b>Mayday Gaming</b></a>, hand-made games that run in the browser · made by <a href="https://github.com/its-me-mayday">Luca Maggio</a></sub>

</div>

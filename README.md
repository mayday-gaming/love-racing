# ♥ Love Racing

A kart racing game for two, played on a big screen with your phones as controllers.

Open the game on a PC or TV, scan the QR code with your phones, and you're on the starting grid. Playing alone? Race against **Cupido**, the bot. No apps to install and no server to run: the game is a static site on GitHub Pages, and the phones talk directly to the screen over WebRTC.

**Play:** https://mayday-gaming.github.io/love-racing/

## How it works

```
 phone ──┐                              ┌── phone
         │  WebRTC data channel (LAN)   │
         └──────────►  screen  ◄────────┘
                  (game runs here)

 PeerJS public broker: only for the initial handshake
```

- **Screen** (`index.html`): creates a room with a 4-letter code, shows a QR code and runs all the game logic.
- **Controller** (`play.html`): touch or tilt steering, gas and brake. It sends input at ~30 Hz and measures latency.
- **Race** (`src/game`): a pure TypeScript simulation (track spline, arcade kart physics, bot driver, lap rules) rendered with [Three.js](https://threejs.org). With two phones the screen splits top/bottom; with one, Cupido takes the empty seat.
- **Transport**: [PeerJS](https://peerjs.com) brokers the WebRTC handshake. After that, traffic flows directly between the phones and the screen on your Wi-Fi.

Phones and screen must be on the same network. Guest networks with client isolation block direct connections.

## Development

```sh
npm install
npm run dev        # Vite on your LAN; open the "Network" URL on the PC
npm run build      # type-check + production build into dist/
npm test           # headless race simulation (bots lap the track)
```

Screen URL options:

| Option | Effect |
| --- | --- |
| `?laps=N` | race length, 1–9 laps (default 3) |
| `?net=local` | single-PC mode, see below |
| `?debug` | exposes `window.loveRacing` in the console |

Tilt steering needs HTTPS on iOS. The deployed site is fine; for local tests over the LAN, use touch steering.

### Single-PC mode

Add `?net=local` to the screen URL to use a `BroadcastChannel` instead of WebRTC. Then open the controller in other tabs of the same browser. This is useful for development and automated tests without network access.

## Roadmap

1. ✅ Rooms, QR join, live phone controllers
2. ✅ 3D karts, split-screen, the Heart Lake track, laps and results, Cupido the bot
3. Feel: sounds and music, drift boost, minimap, more tracks
4. The love touch: selfie drivers, hearts that give boost

## License

[MIT](LICENSE)

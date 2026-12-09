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
- **Controller** (`play.html`): design your chibi driver with a live 3D preview, then steer by touch or tilt, with gas, brake, drift (hold it through a corner and release for a blue, orange or pink mini-turbo; tap it in the air off a ramp for a trick and a turbo on landing) and a button to use items. It sends input at ~30 Hz and measures latency.
- **Race** (`src/game`): a pure TypeScript simulation (track spline, arcade kart physics, bot driver, lap rules) rendered with [Three.js](https://threejs.org). With two phones the screen splits top/bottom; with one, Cupido takes the empty seat.
- **Audio** (`src/game/audio.ts`): music and effects are synthesised with the Web Audio API, no audio files. Browsers need one click on the screen to enable sound.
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
3. ✅ Chibi drivers you design on your phone, synthesised racing music and sound effects, drift smoke, hearts and confetti
4. ✅ Kenney karts, Mario Kart–style items (turbo, Cupid's arrow, bouncing heart, chocolate trap, love shield, petal storm), turbo pads, mud and swans
5. ✅ Three tracks (Scanno, Loch Ness, Skye), drift with mini-turbo, jump ramps and tricks, Gran Premio and the saved rivalry
6. ✅ Double Dash: two phones on one kart against Cupido
7. ✅ Menu with the phone as a remote, pause, time trial with ghosts, balloon battle, finish replay, tilt steering by default, Tobermory, Lesina and Rovaniemi

## The tracks

Pick a track from the menu on the screen, using the phone as a remote, the keyboard or the mouse.

- **Lago di Scanno** is inspired by the real heart-shaped lake in Abruzzo: the green lake seen from the Osservatorio del Cuore, the Monti Marsicani, the stone village of Scanno, the little church of the Madonna del Lago on its rock, the lakeside cycle path (with cyclists crossing the road) and swan pedal boats.
- **Loch Ness**: the shore road along the dark loch, Urquhart Castle on its promontory, the hills, then Inverness with its castle, cathedral and two bridges over the River Ness. Nessie crosses the road now and then.
- **Tobermory**: the harbour front of the Isle of Mull with its painted houses, the ferry and the lighthouse, then up the hill past the upper town and the distillery, in the drizzle.
- **Isola di Skye**: moors with dry-stone walls and a loch in the glen, the Old Man of Storr, the Quiraing and the Fairy Pools, with sheep and Highland cows on the road.
- **Lago di Lesina**: the Gargano lagoon with the white houses and bell tower of Lesina, eel fences of reeds, fishing boats, the pine dune of Bosco Isola, trabucchi on the Adriatic, olive groves and egrets crossing.
- **Rovaniemi**: Christmas in Lapland — Santa Claus Village with its log cabins and fairy lights, the big tree, the Arctic Circle line across the road, reindeer, snowmen, the frozen Kemijoki with the Lumberjack's Candle bridge, falling snow and the northern lights.
- **Highland Games** is the arena for the balloon battle.

The Gran Premio has two cups: **Coppa Cuore** (Scanno, Lesina, Rovaniemi) and **Coppa Highlands** (Loch Ness, Tobermory, Skye).

## Modes

Gara singola, Gran Premio, Double Dash, Prova a tempo (no items or bots, against the ghost of the best lap saved on the PC) and Battaglia (three balloons each; a hit pops one). Options: 100/150/200cc, laps, items on or off. Pause from the phone or with Esc. When a race ends, the finish plays again in slow motion.

## Double Dash

Switch the lobby to **Double Dash** (on the screen, or the mode button on a phone) and the two of you share one kart against Cupido. One phone drives (wheel, pedals, drift); the other is the navigator, who fires the items and does the tricks off the ramps. Tap **Scambio** at any time to swap seats, and the two drivers swap places on the kart too.

## Gran Premio and the rivalry

Pick **Gran Premio** in the lobby to race the three tracks in a row: whoever wins more races takes the cup. The screen remembers, in the browser's local storage, every race between the drivers on that PC: the head-to-head score, cups, lap records per track and a few titles that come with them (Asso del volante, Fulmine di Scanno, Mostro di Loch Ness, Highlander di Skye).

## Credits

Kart models: [Car Kit](https://kenney.nl/assets/car-kit) by Kenney, CC0 (see `public/models/LICENSE-kenney.txt`).

## License

Code: [MIT](LICENSE)

import "@fontsource/bungee";
import "@fontsource-variable/rubik";
import "../shared/base.css";
import "./screen.css";
import "./game.css";

import QRCode from "qrcode";
import { GameRoom, type PlayerState } from "./room";
import { hostRoom, netMode, RoomTakenError, type Host } from "../shared/transport";
import { randomCode, isValidCode, BOT_NAME, GP_NAME } from "../shared/protocol";
import { buildMenu, renderMenu } from "./menuView";
import { MenuScene } from "../game/menuScene";
import { loadGhost, saveGhost } from "../game/ghost";
import { effectiveKind, type Kind } from "./menu";
import { duelOf, loadRivalry, recordCup, recordRace, saveRivalry, titlesFor, type RaceNews } from "./rivalry";
import { Game } from "../game/game";
import { formatTime, type Result } from "../game/sim/race";
import { NO_INPUT } from "../game/sim/kart";
import { audio } from "../game/audio";
import { kartsLoaded, loadKarts } from "../game/render/models";
import { ITEMS } from "../game/sim/items";
import { CUPS } from "../game/sim/tracks";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const SESSION_KEY = "love-racing:screen-code";

const WHEEL_SVG = `<svg class="wheel" viewBox="0 0 48 48" aria-hidden="true">
  <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="5"/>
  <circle cx="24" cy="24" r="4.5" fill="currentColor"/>
  <path d="M5 22h14M29 22h14M24 28v15" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>
</svg>`;

async function openRoom(): Promise<Host> {
  // After a page reload, try to keep the same code so the phones reconnect.
  const previous = sessionStorage.getItem(SESSION_KEY);
  if (previous && isValidCode(previous)) {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await hostRoom(previous);
      } catch (e) {
        if (!(e instanceof RoomTakenError)) throw e;
        await new Promise((r) => setTimeout(r, 1500)); // broker may still hold it
      }
    }
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await hostRoom(randomCode());
    } catch (e) {
      if (!(e instanceof RoomTakenError)) throw e;
    }
  }
  throw new Error("no free room code");
}

function joinUrl(code: string): string {
  const url = new URL("play.html", location.href);
  url.search = "";
  url.searchParams.set("room", code);
  if (netMode() === "local") url.searchParams.set("net", "local");
  return url.toString();
}

function shortUrl(url: string): string {
  const u = new URL(url);
  return u.host + u.pathname;
}

async function showJoinInfo(code: string) {
  const url = joinUrl(code);
  $("#qr").innerHTML = await QRCode.toString(url, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#1d1a2e", light: "#f6efe6" },
  });
  const link = $<HTMLAnchorElement>("#link");
  const base = new URL("play.html", location.href);
  base.search = netMode() === "local" ? "?net=local" : "";
  link.href = base.toString();
  link.textContent = shortUrl(base.toString());
  $("#code").innerHTML = [...code].map((c) => `<span>${c}</span>`).join("");
  $("#qr").title = url;
}

function renderSlot(el: HTMLElement, pl: PlayerState | null, index: number) {
  el.dataset.pos = String(index + 1);
  el.classList.toggle("is-filled", !!pl);
  el.classList.toggle("is-online", !!pl?.conn);
  el.classList.toggle("is-offline", !!pl && !pl.conn);
  el.classList.toggle("is-ready", !!pl?.ready);

  if (!pl) {
    if (el.dataset.state !== "empty") {
      el.dataset.state = "empty";
      el.innerHTML = `<p class="slot-empty"><strong>Posto libero</strong>Inquadra il QR per prendere la ${index === 0 ? "pole" : "seconda posizione"}.</p>`;
    }
    return;
  }

  if (el.dataset.state !== "filled") {
    el.dataset.state = "filled";
    el.innerHTML = `
      <h3 class="slot-name"></h3>
      <p class="slot-rivalry"></p>
      <p class="slot-status"><span class="dot"></span><span class="status-text"></span></p>
      <div class="telemetry">
        ${WHEEL_SVG}
        <div class="pedal gas"><div class="pedal-bar"></div>Gas</div>
        <div class="pedal brake"><div class="pedal-bar"></div>Freno</div>
        <span class="ping"></span>
      </div>`;
  }

  (el.querySelector(".slot-name") as HTMLElement).textContent = pl.name;
  const status = el.querySelector(".slot-status") as HTMLElement;
  (status.querySelector(".status-text") as HTMLElement).textContent = pl.conn
    ? "Collegato"
    : "Telefono scollegato, in attesa che rientri";
  let flag = status.querySelector(".ready-flag");
  if (pl.ready && pl.conn && !flag) {
    flag = document.createElement("span");
    flag.className = "ready-flag";
    flag.textContent = "Pronto";
    status.append(flag);
  } else if (!(pl.ready && pl.conn) && flag) {
    flag.remove();
  }

  (el.querySelector(".wheel") as SVGElement).style.transform = `rotate(${pl.steer * 90}deg)`;
  el.querySelector(".pedal.gas")!.classList.toggle("is-on", pl.gas);
  el.querySelector(".pedal.brake")!.classList.toggle("is-on", pl.brake);
  (el.querySelector(".ping") as HTMLElement).textContent = pl.conn && pl.rtt !== null ? `${pl.rtt} ms` : "";
}

/** Titles and the head-to-head score under a driver's name in the lobby. */
function renderRivalry(el: HTMLElement, room: GameRoom, index: number, data: ReturnType<typeof loadRivalry>) {
  const pl = room.players[index];
  const box = el.querySelector<HTMLElement>(".slot-rivalry");
  if (!pl || !box) return;
  const other = room.players[1 - index];
  const rival = other?.name && other.name.trim().toLowerCase() !== pl.name.trim().toLowerCase() ? other.name : undefined;
  const titles = titlesFor(data, pl.name, rival);
  const parts: string[] = [];
  if (rival) {
    const d = duelOf(data, pl.name, rival);
    if (d.mine + d.theirs > 0) parts.push(`Contro ${rival}: ${d.mine} a ${d.theirs}`);
  }
  const key = JSON.stringify([titles, parts]);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.innerHTML = "";
  for (const t of titles) {
    const chip = document.createElement("span");
    chip.className = "title-chip";
    chip.textContent = t;
    box.append(chip);
  }
  for (const p of parts) {
    const s = document.createElement("span");
    s.className = "duel-line";
    s.textContent = p;
    box.append(s);
  }
}

function hintFor(room: GameRoom): string {
  const present = room.humans;
  if (room.phase === "race" || room.phase === "results") return "";
  if (room.phase === "countdown" || room.phase === "intro") return "Si parte…";
  if (present.length === 0) return "Inquadrate il QR, ognuno col suo telefono. Se giochi da solo, corri contro il bot.";
  const page = room.menu.page;
  if (page === "title") return "Scegli Gioca per iniziare.";
  if (page !== "grid") return "";
  const kind = effectiveKind(room.menu.settings.kind, present.length);
  const waiting = room.players.filter((pl) => pl?.conn && !pl.ready).map((pl) => pl!.name);
  if (!waiting.length) return "Si parte…";
  if (kind === "team") {
    const [a, b] = present;
    return `Double Dash: ${a.name} guida, ${b.name} fa da navigatore (oggetti e trick). Potete scambiarvi in corsa. Premete OK quando siete pronti.`;
  }
  if (present.length === 1 && kind !== "trial") {
    return `Premi OK sul telefono per correre contro ${BOT_NAME}, o aspetta il secondo pilota.`;
  }
  return `Premete OK sul telefono quando siete pronti. Aspettiamo ${waiting.join(" e ")}.`;
}

let lastPhase = "lobby";
let goUntil = 0;
let lastBeep = -1;

function renderLights(room: GameRoom, rerender: () => void, onLit: (lit: number) => void) {
  const lights = $("#lights");
  if (room.phase === "race" && lastPhase === "countdown") {
    goUntil = performance.now() + 900;
    setTimeout(rerender, 950);
  }
  if (room.phase === "countdown" && room.countdown !== lastBeep) {
    lastBeep = room.countdown;
    audio.beep(room.countdown);
    onLit(3 - room.countdown + 1);
  } else if (room.phase !== "countdown") {
    lastBeep = -1;
  }
  lastPhase = room.phase;
  const go = room.phase === "race" && performance.now() < goUntil;
  lights.classList.toggle("is-go", go);
  // the real lights now hang from the arch in 3D; the flat overlay stays hidden
  lights.hidden = true;
  void go;
  if (room.phase !== "countdown") return;
  const lit = 3 - room.countdown + 1; // 3 → one light, 2 → two, 1 → three
  lights.querySelectorAll(".light").forEach((l, i) => l.classList.toggle("is-red", i < lit));
}

function showFatal(message: string) {
  $("#fatal-msg").textContent = message;
  $("#fatal").hidden = false;
}

/** `?laps=N` on the screen URL sets the race length (default 3). */
function lapsFromUrl(): number | null {
  const n = Number(new URLSearchParams(location.search).get("laps"));
  return Number.isInteger(n) && n >= 1 && n <= 9 ? n : null;
}

const MUSIC_KEY = "love-racing:music";
const SFX_KEY = "love-racing:sfx";

/**
 * Two toggles, music and effects, remembered across visits. Browsers need a
 * click before any audio, so sound starts at the first click on the page.
 */
function setupSound(currentPhase: () => string) {
  const musicBtn = $<HTMLButtonElement>("#music");
  const sfxBtn = $<HTMLButtonElement>("#sfx");
  const startMusic = () => audio.play(["race", "countdown"].includes(currentPhase()) ? "race" : "lobby");
  const sync = () => {
    musicBtn.setAttribute("aria-pressed", String(audio.musicOn));
    sfxBtn.setAttribute("aria-pressed", String(audio.sfxOn));
  };
  audio.musicOn = localStorage.getItem(MUSIC_KEY) !== "off";
  audio.sfxOn = localStorage.getItem(SFX_KEY) !== "off";
  sync();

  const unlock = () => {
    if (audio.unlocked) return;
    audio.unlock();
    startMusic();
    document.body.classList.add("audio-ready");
  };
  musicBtn.addEventListener("click", () => {
    unlock();
    audio.setMusic(!audio.musicOn);
    localStorage.setItem(MUSIC_KEY, audio.musicOn ? "on" : "off");
    sync();
  });
  sfxBtn.addEventListener("click", () => {
    unlock();
    audio.setSfx(!audio.sfxOn);
    localStorage.setItem(SFX_KEY, audio.sfxOn ? "on" : "off");
    sync();
  });
  const first = () => {
    unlock();
    document.removeEventListener("pointerdown", first);
    document.removeEventListener("keydown", first);
  };
  document.addEventListener("pointerdown", first);
  document.addEventListener("keydown", first);
}

interface ResultsExtra {
  /** Gran Premio: race n of total and race wins per slot */
  gp: { race: number; of: number; wins: number[]; done: boolean } | null;
  /** head-to-head between the two humans, after this race */
  duel: { a: string; b: string; aWins: number; bWins: number } | null;
  news: RaceNews;
  kind: Kind;
}

function showResults(results: Result[], extra: ResultsExtra) {
  const winner = results[0];
  const gp = extra.gp;
  const gpBox = $("#results-gp");
  gpBox.hidden = !gp;
  if (gp) {
    const byId = [...results].sort((a, b) => a.id - b.id);
    const tally = byId.map((r) => `${r.name} ${"♥".repeat(gp.wins[r.id]) || "–"}`).join("   ");
    gpBox.textContent = `${GP_NAME} · gara ${gp.race} di ${gp.of}   ${tally}`;
  }
  if (gp?.done) {
    const champ = [...results].sort((a, b) => gp.wins[b.id] - gp.wins[a.id])[0];
    $("#results-title").textContent = champ.bot ? `La coppa va a ${champ.name}!` : `Coppa a ${champ.name}!`;
  } else if (extra.kind === "trial") {
    const best = results.filter((r) => r.best !== null).sort((a, b) => a.best! - b.best!)[0];
    $("#results-title").textContent = best ? `Giro migliore: ${formatTime(best.best)}` : "Prova finita";
  } else {
    $("#results-title").textContent = winner.bot ? `Vince ${winner.name}, il bot!` : `Vince ${winner.name}!`;
  }
  const notes: string[] = [];
  for (const n of extra.news.records) notes.push(`Nuovo record del circuito per ${n}!`);
  for (const n of extra.news.personal) if (!extra.news.records.includes(n)) notes.push(`${n} migliora il suo giro.`);
  if (extra.duel) notes.push(`La sfida: ${extra.duel.a} ${extra.duel.aWins} – ${extra.duel.bWins} ${extra.duel.b}`);
  $("#results-news").hidden = notes.length === 0;
  $("#results-news").textContent = notes.join("  ·  ");
  $("#rematch").textContent = gp ? (gp.done ? "Nuovo Gran Premio" : "Prossima gara") : "Rivincita";
  $("#results-list").innerHTML = "";
  for (const r of results) {
    const li = document.createElement("li");
    li.className = "results-row";
    li.style.setProperty("--c", r.id === 0 ? "var(--p1)" : "var(--p2)");
    li.innerHTML = `<span class="results-place">${r.place}°</span><span class="results-name"></span>
      <span class="results-time"></span><span class="results-best"></span>`;
    (li.querySelector(".results-name") as HTMLElement).textContent = r.name + (r.bot ? " (bot)" : "");
    (li.querySelector(".results-time") as HTMLElement).textContent =
      extra.kind === "battle"
        ? r.balloons
          ? `${"♥".repeat(r.balloons)} ${r.balloons === 1 ? "palloncino" : "palloncini"}`
          : "eliminato"
        : r.time === null
          ? "non arrivato"
          : formatTime(r.time);
    (li.querySelector(".results-best") as HTMLElement).textContent = r.best === null ? "" : `giro migliore ${formatTime(r.best)}`;
    $("#results-list").append(li);
  }
  $("#results").hidden = false;
}

async function main() {
  $("#retry").addEventListener("click", () => location.reload());
  loadKarts(); // fetch the kart models while players join

  let host: Host;
  try {
    host = await openRoom();
  } catch (e) {
    console.error(e);
    showFatal(
      "Non riesco ad aprire la stanza: il servizio di collegamento non risponde. Controlla che il PC sia online e riprova.",
    );
    return;
  }
  sessionStorage.setItem(SESSION_KEY, host.code);
  await showJoinInfo(host.code);

  const room = new GameRoom(host);
  const rivalry = loadRivalry();
  room.onSwap(() => game?.swapSeats(0, room.teamDriver !== seatBase));
  buildMenu(room);
  const backdrop = new MenuScene($("#backdrop"));
  let showcaseKey = "";
  /** the backdrop follows the menu: the track being chosen, then the karts on the grid */
  const updateBackdrop = () => {
    const m = room.menu;
    const s = m.settings;
    const kind = effectiveKind(s.kind, room.humans.length);
    backdrop.setTrack(m.page === "title" || m.page === "mode" || m.page === "records" ? s.track === "arena" ? "scanno" : s.track : kind === "gp" ? CUPS[s.cup].tracks[0] : kind === "battle" ? "arena" : s.track);
    const parts = m.page === "grid" ? room.participants(kind) : null;
    const key = JSON.stringify(parts);
    if (key !== showcaseKey) {
      showcaseKey = key;
      backdrop.setShowcase(parts);
    }
  };
  const slots = [...document.querySelectorAll<HTMLElement>(".slot")];
  let game: Game | null = null;
  let hudTimer: number | undefined;

  const stopGame = () => {
    window.clearInterval(hudTimer);
    game?.dispose();
    game = null;
  };

  let seatBase = 0;
  const createGame = () => {
      seatBase = room.teamDriver;
      game = new Game({
        container: $("#game"),
        participants: room.participants(),
        trackId: room.trackId,
        laps: lapsFromUrl() ?? room.menu.settings.laps,
        ghost: room.kind === "trial" ? loadGhost(room.trackId) : undefined,
        onGhost: (g) => {
          const stored = loadGhost(g.track);
          if (!stored || g.time < stored.time) saveGhost(g);
        },
        race: {
          cc: room.menu.settings.cc,
          items: room.kind !== "trial" && (room.kind === "battle" || room.menu.settings.items),
          battle: room.kind === "battle",
        },
        input: (id) => {
          const now = performance.now();
          const team = room.teamPhones;
          if (team && id === 0) {
            // Double Dash: the driver drives; the navigator fires items and does the tricks
            const { driver: d, navigator: n } = team;
            const air = !!game?.race.racers[0]?.kart.air;
            return {
              steer: d.conn ? d.steer : 0,
              gas: !!d.conn && d.gas,
              brake: !!d.conn && d.brake,
              drift: (!!d.conn && d.drift) || (air && !!n.conn && n.drift),
              use: now < n.useUntil || now < d.useUntil,
            };
          }
          const pl = room.players[id];
          return pl?.conn ? { steer: pl.steer, gas: pl.gas, brake: pl.brake, drift: pl.drift, use: now < pl.useUntil } : NO_INPUT;
        },
        onItemState: (id, item, rolling) => {
          for (const pl of room.phonesOf(id)) {
            room.send(pl, { t: "item", icon: item ? ITEMS[item].icon : null, name: item ? ITEMS[item].name : null, rolling });
          }
        },
        onHit: (id) => {
          for (const pl of room.phonesOf(id)) room.send(pl, { t: "hit" });
        },
        onFinish: (results) => {
          const trackId = room.trackId;
          room.finishRace(results.map((r) => ({ ...r, time: formatTime(r.time) })));
          // a shared kart is teamwork, not part of the head-to-head
          const news = room.teamRace
            ? { records: [], personal: [] }
            : recordRace(rivalry, { trackId, results }, room.kind !== "trial");
          const gp = room.gp ? { race: room.gp.race + 1, of: room.gpTracks.length, wins: [...room.gp.wins], done: room.gpDone } : null;
          if (gp?.done) {
            const champ = [...results].sort((a, b) => gp.wins[b.id] - gp.wins[a.id])[0];
            if (!champ.bot && !room.teamRace) recordCup(rivalry, champ.name);
          }
          saveRivalry(rivalry);
          const humans = results.filter((r) => !r.bot);
          let duel: ResultsExtra["duel"] = null;
          if (humans.length === 2) {
            const [a, b] = [...humans].sort((x, y) => x.id - y.id);
            const d = duelOf(rivalry, a.name, b.name);
            duel = { a: a.name, b: b.name, aWins: d.mine, bWins: d.theirs };
          }
          showResults(results, { gp, duel, news, kind: room.kind });
        },
      });
  };

  room.onPhase(async (phase) => {
    if (phase === "intro") {
      // new race: build the world with karts on the grid, then present it
      stopGame();
      $("#results").hidden = true;
      $("#game").hidden = false;
      audio.stopMusic();
      // normally the models are long loaded by now; wait briefly if not
      if (!kartsLoaded()) await Promise.race([loadKarts(), new Promise((r) => setTimeout(r, 2500))]);
      if (room.phase !== "intro") return;
      createGame();
      game?.playIntro();
      audio.fanfare();
    } else if (phase === "countdown") {
      // intro over (or skipped): race cameras on, lights start
      if (!game) createGame();
      game?.endIntro();
    } else if (phase === "race") {
      if (!game) await loadKarts(); // still building the race: start once it exists
      game?.go();
      audio.beep(0);
      audio.play("race");
      // keep the phones' top bar up to date with place and lap
      hudTimer = window.setInterval(() => {
        if (!game) return;
        for (const r of game.race.racers) {
          if (r.bot) continue;
          for (const pl of room.phonesOf(r.id)) {
            room.send(pl, { t: "hud", place: game.race.place(r), lap: game.race.displayLap(r), laps: game.race.totalLaps });
          }
        }
      }, 500);
    } else if (phase === "results") {
      window.clearInterval(hudTimer);
      audio.stopMusic();
      setTimeout(() => room.phase === "results" && audio.play("lobby"), 2500);
    } else if (phase === "lobby") {
      audio.play("lobby");
      stopGame();
      $("#results").hidden = true;
      $("#game").hidden = true;
    }
  });

  let queued = false;
  const render = () => {
    queued = false;
    slots.forEach((el, i) => {
      renderSlot(el, room.players[i], i);
      renderRivalry(el, room, i, rivalry);
    });
    $("#hint").textContent = hintFor(room);
    if (room.phase === "lobby") {
      renderMenu(room, rivalry);
      updateBackdrop();
    }
    backdrop.setActive(room.phase === "lobby");
    renderLights(room, render, (lit) => game?.setLights(lit));
  };
  room.onChange(() => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(render);
    }
  });
  render();

  // ?debug exposes internals in the console (and to automated tests)
  if (new URLSearchParams(location.search).has("debug")) {
    Object.assign(window, { loveRacing: { room, game: () => game } });
  }

  setupSound(() => room.phase);

  // skip the presentation from the PC too (click or space/enter)
  $("#game").addEventListener("click", () => room.skipIntro());
  document.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") room.skipIntro();
    if (e.key === "Escape" && room.phase === "race") room.pause("toggle");
  });

  // pause menu
  room.onPause(() => {
    game?.setPaused(room.paused);
    $("#pause").hidden = !room.paused;
  });
  $("#pause-resume").addEventListener("click", () => room.pause("resume"));
  $("#pause-restart").addEventListener("click", () => room.pause("restart"));
  $("#pause-quit").addEventListener("click", () => room.pause("quit"));

  $("#back").addEventListener("click", () => room.backToLobby());
  $("#rematch").addEventListener("click", () => room.rematch());
  window.addEventListener("beforeunload", () => host.destroy());
}

main();

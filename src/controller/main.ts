import "@fontsource/bungee";
import "@fontsource-variable/rubik";
import "../shared/base.css";
import "./controller.css";

import { joinRoom, RoomNotFoundError, type Conn } from "../shared/transport";
import { createEditor } from "./editor";
import { defaultLook, sanitizeLook, type Look } from "../shared/look";
import {
  clamp,
  cleanName,
  isValidCode,
  normalizeCode,
  BOT_NAME,
  type Phase,
  type GpInfo,
  type Role,
  type ToController,
  type ToScreen,
} from "../shared/protocol";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const NAME_KEY = "love-racing:name";
const LOOK_KEY = "love-racing:look";

function storedLook(): Look {
  try {
    const raw = localStorage.getItem(LOOK_KEY);
    if (raw) return sanitizeLook(JSON.parse(raw), 0);
  } catch {
    /* ignore */
  }
  return defaultLook(0);
}

const editor = createEditor(storedLook(), (look) => localStorage.setItem(LOOK_KEY, JSON.stringify(look)));
const tokenKey = (code: string) => `love-racing:token:${code}`;

const SEND_EVERY_MS = 33; // ~30 Hz
const KEEPALIVE_MS = 250;
const PING_EVERY_MS = 1000;
const LOST_AFTER_MS = 4000;
const TILT_MAX_DEG = 32;

// ---------------------------------------------------------------- state

const state = {
  code: "",
  name: "",
  conn: null as Conn | null,
  joined: false,
  leaving: false,
  phase: "lobby" as Phase,
  ready: false,
  humans: 1,
  steer: 0,
  gas: false,
  brake: false,
  drift: false,
  rtt: null as number | null,
  lastPong: 0,
  steerMode: "touch" as "touch" | "tilt",
  page: "title",
  role: "solo" as Role,
  tiltNeutral: null as number | null,
  tiltAngle: 0,
};

const vibrate = (ms: number | number[]) => navigator.vibrate?.(ms);

function send(msg: ToScreen) {
  state.conn?.send(msg);
}

// ---------------------------------------------------------------- join form

function setupJoin() {
  const params = new URLSearchParams(location.search);
  const fromUrl = normalizeCode(params.get("room") ?? "");
  const codeInput = $<HTMLInputElement>("#code");
  const nameInput = $<HTMLInputElement>("#name");

  if (isValidCode(fromUrl)) {
    state.code = fromUrl;
    $("#code-field").hidden = true;
    codeInput.required = false;
    $("#room-line").hidden = false;
    $("#room-code").textContent = fromUrl;
  }
  codeInput.addEventListener("input", () => {
    codeInput.value = normalizeCode(codeInput.value);
  });

  nameInput.value = localStorage.getItem(NAME_KEY) ?? "";
  const chips = [...document.querySelectorAll<HTMLButtonElement>(".quick-names .chip")];
  const syncChips = () =>
    chips.forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.name === nameInput.value.trim())));
  chips.forEach((c) =>
    c.addEventListener("click", () => {
      nameInput.value = c.dataset.name!;
      syncChips();
    }),
  );
  nameInput.addEventListener("input", syncChips);
  syncChips();

  $<HTMLFormElement>("#join-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = state.code || normalizeCode(codeInput.value);
    const name = cleanName(nameInput.value);
    if (!isValidCode(code)) return showJoinError("Il codice è di 4 caratteri: lo trovi sullo schermo.");
    if (!name) return showJoinError("Scrivi il nome di chi guida.");
    state.code = code;
    state.name = name;
    localStorage.setItem(NAME_KEY, name);
    goFullscreen();
    // iOS asks for motion access only during a tap: this is the moment
    const steer = localStorage.getItem(STEER_KEY) === "touch" ? "touch" : "tilt";
    const tilt = setSteerMode(steer, false);
    await connect(true);
    await tilt;
  });
}

function showJoinError(msg: string) {
  $("#join-error").textContent = msg;
}

async function goFullscreen() {
  if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape");
  } catch {
    /* not allowed here (iOS Safari): see the home-screen tip */
  }
}

const isLandscape = () => matchMedia("(orientation: landscape)").matches;
const isStandalone = () =>
  matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
const canFullscreen = () => !!document.documentElement.requestFullscreen;

// Browsers only grant fullscreen from a tap: once the phone is in landscape,
// the first touch on the pad switches to fullscreen (Android and others).
document.addEventListener(
  "pointerdown",
  () => {
    if (document.body.classList.contains("is-playing") && isLandscape() && canFullscreen()) goFullscreen();
  },
  { capture: true },
);

// iPhone Safari has no fullscreen for pages: suggest "Add to Home Screen" once.
const TIP_KEY = "love-racing:fs-tip";
function maybeShowFullscreenTip() {
  const ios = /iPhone|iPod/.test(navigator.userAgent);
  if (!ios || isStandalone() || canFullscreen() || localStorage.getItem(TIP_KEY)) return;
  if (isLandscape()) $("#fs-tip").hidden = false;
}
matchMedia("(orientation: landscape)").addEventListener("change", maybeShowFullscreenTip);
$("#fs-tip-close").addEventListener("click", () => {
  localStorage.setItem(TIP_KEY, "1");
  $("#fs-tip").hidden = true;
});

// ---------------------------------------------------------------- connection

async function connect(firstTime: boolean) {
  const btn = $<HTMLButtonElement>("#join-btn");
  if (firstTime) {
    btn.disabled = true;
    btn.textContent = "Mi collego…";
    showJoinError("");
  }
  try {
    const conn = await joinRoom(state.code);
    if (state.leaving) return conn.close();
    attach(conn);
    send({
      t: "hello",
      name: state.name,
      token: sessionStorage.getItem(tokenKey(state.code)) ?? undefined,
      look: editor.look(),
    });
  } catch (e) {
    if (firstTime) {
      btn.disabled = false;
      btn.textContent = "Entra in griglia";
      showJoinError(
        e instanceof RoomNotFoundError
          ? "Nessuna stanza con questo codice. Controlla lo schermo del PC."
          : "Non riesco a collegarmi. Telefono e PC sono sulla stessa rete Wi-Fi?",
      );
    } else {
      scheduleReconnect(e instanceof RoomNotFoundError);
    }
  }
}

function attach(conn: Conn) {
  state.conn = conn;
  state.lastPong = performance.now();
  conn.onMessage((raw) => onMessage(raw as ToController));
  conn.onClose(() => {
    if (state.conn !== conn) return;
    state.conn = null;
    if (state.joined && !state.leaving) scheduleReconnect(false);
  });
}

let reconnectTimer: number | undefined;

function scheduleReconnect(screenMissing: boolean) {
  if (state.leaving) return;
  $("#conn").hidden = false;
  $("#conn-msg").textContent = screenMissing
    ? "Lo schermo non risponde. Tieni aperta la pagina sul PC: appena torna, rientro da solo."
    : "Mi ricollego allo schermo…";
  window.clearTimeout(reconnectTimer);
  reconnectTimer = window.setTimeout(() => connect(false), 1500);
}

function onMessage(msg: ToController) {
  if (!msg || typeof msg !== "object") return;
  switch (msg.t) {
    case "welcome":
      state.joined = true;
      sessionStorage.setItem(tokenKey(state.code), msg.token);
      state.name = msg.name;
      document.body.dataset.p = String(msg.p);
      $("#me").textContent = msg.name;
      $("#conn").hidden = true;
      setReady(msg.ready);
      setPhase(msg.phase);
      showPad();
      break;
    case "error":
      if (msg.code === "room_full") {
        state.leaving = true;
        if (state.joined) {
          $("#conn").hidden = false;
          $("#conn-msg").textContent = "La griglia è piena: ci sono già due piloti.";
        } else {
          const btn = $<HTMLButtonElement>("#join-btn");
          btn.disabled = false;
          btn.textContent = "Entra in griglia";
          showJoinError("La griglia è piena: ci sono già due piloti.");
          state.leaving = false;
        }
      }
      break;
    case "pong": {
      const now = performance.now();
      state.lastPong = now;
      const sample = now - msg.ts;
      state.rtt = state.rtt === null ? sample : state.rtt * 0.7 + sample * 0.3;
      $("#ping").textContent = `${Math.round(state.rtt)} ms`;
      break;
    }
    case "ready":
      setReady(msg.v);
      break;
    case "phase":
      setPhase(msg.phase, msg.n);
      break;
    case "lobby":
      state.humans = msg.humans;
      state.page = msg.page;
      $("#remote-label").textContent = msg.label;
      setReady(state.ready);
      break;
    case "paused":
      $("#pause-sheet").hidden = !msg.v;
      break;
    case "role":
      setRole(msg.role, msg.mate);
      break;
    case "hud":
      $("#phase").textContent = `${msg.place}° · Giro ${msg.lap}/${msg.laps}`;
      break;
    case "result":
      showResult(msg.place, msg.time, msg.vsBot, msg.gp);
      break;
    case "item":
      setItem(msg.icon, msg.name, msg.rolling);
      break;
    case "hit":
      vibrate([90, 40, 90]);
      break;
  }
}

// ---------------------------------------------------------------- pad UI

function showPad() {
  document.body.classList.add("is-playing");
  editor.setActive(false);
  $("#join").hidden = true;
  $("#pad").hidden = false;
  updateRotateHint();
  keepAwake();
  maybeShowFullscreenTip();
}

function updateRotateHint() {
  $("#rotate").hidden = $("#pad").hidden;
}

function setReady(v: boolean) {
  state.ready = v;
  const b = $("#ready");
  b.setAttribute("aria-pressed", String(v));
  b.textContent = v ? "Pronto ✓" : state.humans <= 1 ? `Sfida ${BOT_NAME}` : "Sono pronto";
  // on the grid page OK means "I'm ready"
  const ok = $("#remote-ok");
  const grid = state.page === "grid";
  ok.textContent = grid ? (v ? "Pronto ✓" : "Pronto?") : "OK";
  ok.classList.toggle("is-ready", grid && v);
  $("#ready").hidden = true;
}

/** In the lobby the pad turns into a remote for the menu on the PC. */
function showRemote(on: boolean) {
  $("#remote").hidden = !on;
  document.body.classList.toggle("is-remote", on);
  if (on) {
    $("#steer-zone").hidden = true;
    $("#mate-zone").hidden = true;
  } else {
    $("#steer-zone").hidden = state.role === "navigator";
    $("#mate-zone").hidden = state.role !== "navigator";
  }
}

let goTimer: number | undefined;

function setPhase(phase: Phase, n?: number) {
  state.phase = phase;
  const big = $("#big");
  $("#edit-look").hidden = phase !== "lobby";
  $("#pause-btn").hidden = phase !== "race";
  if (phase !== "race") $("#pause-sheet").hidden = true;
  showRemote(phase === "lobby");
  $("#skip").hidden = phase !== "intro";
  if (phase !== "lobby") closeLookSheet(false);
  window.clearTimeout(goTimer);
  big.classList.remove("is-go");

  if (phase !== "results") $("#result").hidden = true;
  if (phase !== "race") setItem(null, null, false);

  if (phase === "lobby") {
    $("#phase").textContent = "In griglia";
    big.hidden = true;
  } else if (phase === "results") {
    $("#phase").textContent = "Arrivati";
    big.hidden = true;
  } else if (phase === "intro") {
    $("#phase").textContent = "Presentazione dei piloti";
    big.hidden = true;
  } else if (phase === "countdown") {
    $("#phase").textContent = "Gas all'ultimo = partenza a razzo!";
    // tilt: however you're holding the phone now is "straight"
    if (state.steerMode === "tilt" && n === 3 && state.tiltNeutral !== null) state.tiltNeutral = state.tiltAngle;
    big.hidden = false;
    big.textContent = String(n ?? "");
    vibrate(40);
  } else {
    $("#phase").textContent = "In gara";
    big.hidden = false;
    big.classList.add("is-go");
    big.textContent = "Via!";
    vibrate([60, 40, 120]);
    goTimer = window.setTimeout(() => (big.hidden = true), 900);
  }
}

function setItem(icon: string | null, name: string | null, rolling: boolean) {
  const btn = $<HTMLButtonElement>("#use");
  btn.disabled = !icon || rolling;
  btn.classList.toggle("is-rolling", rolling);
  btn.classList.toggle("is-full", !!icon && !rolling);
  $(".use-icon").textContent = rolling ? "🎁" : (icon ?? "");
  $(".use-label").textContent = rolling ? "Sorpresa…" : (name ?? "Nessun oggetto");
  if (icon && !rolling) vibrate(25);
}

function showResult(place: number, time: string, vsBot: boolean, gp?: GpInfo) {
  const won = place === 1;
  $("#result-place").textContent = won ? "1° posto!" : `${place}° posto`;
  const who = vsBot ? BOT_NAME : "l'altro pilota";
  $("#result-detail").textContent = won
    ? `Tempo ${time}. Hai battuto ${who}.`
    : time === "—"
      ? `Non hai finito in tempo. Ha vinto ${who}.`
      : `Tempo ${time}. Ha vinto ${who}.`;
  if (gp) {
    const score = `Gran Premio, gara ${gp.race} di ${gp.of}: tu ${gp.mine}, ${vsBot ? BOT_NAME : "l'altro"} ${gp.theirs}.`;
    const cup = gp.mine > gp.theirs ? " La coppa è tua!" : ` La coppa va a ${who}.`;
    $("#result-detail").textContent += ` ${score}${gp.done ? cup : ""}`;
  }
  $("#rematch").textContent = gp ? (gp.done ? "Nuovo Gran Premio" : "Prossima gara") : "Rivincita";
  $("#result").hidden = false;
  vibrate(won ? [80, 60, 80, 60, 200] : 120);
}

/** Double Dash: the driver gets the wheel and pedals; the navigator items, tricks and the swap. */
function setRole(role: Role, mate?: string) {
  state.role = role;
  const nav = role === "navigator";
  document.body.classList.toggle("is-navigator", nav);
  document.body.classList.toggle("is-team", role !== "solo");
  showRemote(state.phase === "lobby");
  $("#swap-drive").hidden = role !== "driver";
  if (mate) $("#mate-help").textContent = `Guida ${mate}. Tu lanci gli oggetti e premi Trick nei salti.`;
  $("#drift").firstChild!.textContent = nav ? "Trick" : "Drift";
  // let go of everything when the seats change
  state.steer = 0;
  state.gas = state.brake = state.drift = false;
  document.querySelectorAll(".pedal-btn.is-down").forEach((b) => b.classList.remove("is-down"));
  if (role !== "solo") vibrate([40, 40, 40]);
}

// ---------------------------------------------------------------- input

function setupPedal(el: HTMLElement, key: "gas" | "brake" | "drift") {
  const pointers = new Set<number>();
  const update = () => {
    const down = pointers.size > 0;
    if (down && !state[key]) vibrate(12);
    state[key] = down;
    el.classList.toggle("is-down", down);
  };
  el.addEventListener("pointerdown", (e) => {
    el.setPointerCapture(e.pointerId);
    pointers.add(e.pointerId);
    update();
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    el.addEventListener(ev, (e) => {
      pointers.delete(e.pointerId);
      update();
    });
  }
}

function setupTouchSteer() {
  const zone = $("#steer-zone");
  let active: number | null = null;
  let originX = 0;
  zone.addEventListener("pointerdown", (e) => {
    if (state.steerMode !== "touch" || active !== null) return;
    active = e.pointerId;
    originX = e.clientX;
    zone.setPointerCapture(e.pointerId);
  });
  zone.addEventListener("pointermove", (e) => {
    if (e.pointerId !== active) return;
    const range = Math.max(60, zone.clientWidth * 0.28);
    state.steer = clamp((e.clientX - originX) / range, -1, 1);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    if (state.steerMode === "touch") state.steer = 0;
  };
  zone.addEventListener("pointerup", end);
  zone.addEventListener("pointercancel", end);
  zone.addEventListener("lostpointercapture", end);
}

// Tilt steering: rotate the phone like a wheel. We read gravity in the
// device's own frame, so it works the same on iOS and Android (their axis
// signs differ, but the angle difference from the calibrated centre doesn't).
function onMotion(e: DeviceMotionEvent) {
  const g = e.accelerationIncludingGravity;
  if (!g || g.x === null || g.y === null) return;
  const angle = (Math.atan2(g.y, g.x) * 180) / Math.PI;
  state.tiltAngle = angle;
  if (state.tiltNeutral === null) state.tiltNeutral = angle;
  if (state.steerMode !== "tilt") return;
  let d = angle - state.tiltNeutral;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  state.steer = clamp(d / TILT_MAX_DEG, -1, 1);
}

async function enableTilt(): Promise<boolean> {
  const DME = DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };
  try {
    if (typeof DME.requestPermission === "function" && (await DME.requestPermission()) !== "granted") return false;
  } catch {
    return false;
  }
  if (!window.isSecureContext) return false;
  window.addEventListener("devicemotion", onMotion);
  state.tiltNeutral = null; // calibrate on first reading
  return true;
}

const STEER_KEY = "love-racing:steer";

/** Tilt is the default; touch is remembered if someone prefers it. */
async function setSteerMode(mode: "touch" | "tilt", remember: boolean) {
  const btn = $("#steer-mode");
  const help = $("#steer-help");
  if (mode === "tilt") {
    if (!(await enableTilt())) {
      help.textContent = "Inclinazione non disponibile su questo telefono: trascina a destra e sinistra";
      mode = "touch";
    }
  }
  if (mode === "tilt") {
    state.steerMode = "tilt";
    btn.textContent = "Sterzo: inclina";
    help.textContent = "Ruota il telefono come un volante";
    $("#center").hidden = false;
  } else {
    window.removeEventListener("devicemotion", onMotion);
    state.steerMode = "touch";
    state.steer = 0;
    btn.textContent = "Sterzo: touch";
    if (!help.textContent?.startsWith("Inclinazione")) help.textContent = "Trascina a destra e sinistra";
    $("#center").hidden = true;
  }
  if (remember) localStorage.setItem(STEER_KEY, state.steerMode);
}

function setupSteerMode() {
  const btn = $("#steer-mode");
  btn.addEventListener("click", () => setSteerMode(state.steerMode === "touch" ? "tilt" : "touch", true));
  $("#center").addEventListener("click", () => {
    state.tiltNeutral = state.tiltAngle;
    vibrate(20);
  });
}

function startLoops() {
  const knob = $("#steer-knob");
  let last = "";
  let lastSent = 0;
  window.setInterval(() => {
    knob.style.setProperty("--x", state.steer.toFixed(3));
    if (!state.conn || !state.joined) return;
    const msg: ToScreen = {
      t: "input",
      s: Math.round(state.steer * 100) / 100,
      g: state.gas ? 1 : 0,
      b: state.brake ? 1 : 0,
      d: state.drift ? 1 : 0,
    };
    const key = `${msg.s}|${msg.g}|${msg.b}|${msg.d}`;
    const now = performance.now();
    if (key !== last || now - lastSent > KEEPALIVE_MS) {
      send(msg);
      last = key;
      lastSent = now;
    }
  }, SEND_EVERY_MS);

  let tick = 0;
  window.setInterval(() => {
    if (!state.conn || !state.joined) return;
    if (performance.now() - state.lastPong > LOST_AFTER_MS) {
      state.conn.close(); // triggers reconnect
      return;
    }
    send({ t: "ping", ts: performance.now() });
    if (++tick % 2 === 0 && state.rtt !== null) send({ t: "rtt", ms: Math.round(state.rtt) });
  }, PING_EVERY_MS);
}

// ---------------------------------------------------------------- misc

let wakeLock: WakeLockSentinel | null = null;

async function keepAwake() {
  try {
    if (!wakeLock && "wakeLock" in navigator) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => (wakeLock = null));
    }
  } catch {
    /* not available on plain http or older browsers */
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.joined) keepAwake();
});

document.addEventListener("contextmenu", (e) => e.preventDefault());

// Block zoom on the phone: pinch (iOS gesture events), double-tap, and
// multi-touch pans. Inputs on the join form keep working normally.
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });
document.addEventListener(
  "touchmove",
  (e) => {
    const scrollable = (e.target as Element | null)?.closest?.(".editor-rows, .editor-options");
    if (e.touches.length > 1 || (document.body.classList.contains("is-playing") && !scrollable)) e.preventDefault();
  },
  { passive: false },
);
let lastTouchEnd = 0;
document.addEventListener(
  "touchend",
  (e) => {
    const now = Date.now();
    const onPad = (e.target as Element | null)?.closest?.("#pad, #look-sheet, #result");
    if (onPad && now - lastTouchEnd < 350) e.preventDefault(); // second tap of a double-tap
    lastTouchEnd = now;
  },
  { passive: false },
);

$("#ready").addEventListener("click", () => send({ t: "ready", v: !state.ready }));
$("#rematch").addEventListener("click", () => send({ t: "rematch" }));
$("#skip").addEventListener("click", () => send({ t: "skip" }));
$("#remote").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-key]");
  if (!b) return;
  vibrate(10);
  send({ t: "nav", key: b.dataset.key as "up" | "down" | "left" | "right" | "ok" | "back" });
});
$("#pause-btn").addEventListener("click", () => send({ t: "pause", cmd: "toggle" }));
$("#pause-sheet").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-pause]");
  if (b) send({ t: "pause", cmd: b.dataset.pause as "resume" | "restart" | "quit" });
});
$("#swap").addEventListener("click", () => {
  vibrate(30);
  send({ t: "swap" });
});
$("#swap-drive").addEventListener("click", () => {
  vibrate(30);
  send({ t: "swap" });
});
$("#use").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  if (($("#use") as HTMLButtonElement).disabled) return;
  send({ t: "use" });
  vibrate(30);
});
$("#leave").addEventListener("click", () => {
  state.leaving = true;
  state.conn?.close();
  const url = new URL(location.href);
  url.searchParams.delete("room");
  location.href = url.toString();
});

function openLookSheet() {
  $("#sheet-slot").append(editor.el);
  $("#look-sheet").hidden = false;
  editor.setActive(true);
}

function closeLookSheet(save: boolean) {
  if ($("#look-sheet").hidden) return;
  $("#look-sheet").hidden = true;
  editor.setActive(false);
  if (save) send({ t: "look", look: editor.look() });
}

$("#edit-look").addEventListener("click", openLookSheet);
$("#look-save").addEventListener("click", () => closeLookSheet(true));

$("#editor-slot").append(editor.el);
editor.setActive(true);
setupJoin();
setupPedal($("#gas"), "gas");
setupPedal($("#brake"), "brake");
setupPedal($("#drift"), "drift");
setupTouchSteer();
setupSteerMode();
startLoops();

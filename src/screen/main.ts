import "@fontsource/bungee";
import "@fontsource-variable/rubik";
import "../shared/base.css";
import "./screen.css";

import QRCode from "qrcode";
import { GameRoom, type PlayerState } from "./room";
import { hostRoom, netMode, RoomTakenError, type Host } from "../shared/transport";
import { randomCode, isValidCode } from "../shared/protocol";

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

function hintFor(room: GameRoom): string {
  const present = room.players.filter((pl) => pl?.conn);
  if (room.phase === "race") return "";
  if (room.phase === "countdown") return "Si parte…";
  if (present.length === 0) return "Servono due piloti: inquadrate il QR, ognuno col suo telefono.";
  if (present.length === 1) return "Manca un pilota.";
  const waiting = room.players.filter((pl) => pl?.conn && !pl.ready).map((pl) => pl!.name);
  if (waiting.length) return `Quando siete pronti premete Pronto sul telefono. Aspettiamo ${waiting.join(" e ")}.`;
  return "";
}

let lastPhase = "lobby";
let goUntil = 0;

function renderLights(room: GameRoom, rerender: () => void) {
  const lights = $("#lights");
  if (room.phase === "race" && lastPhase === "countdown") {
    goUntil = performance.now() + 900;
    setTimeout(rerender, 950);
  }
  lastPhase = room.phase;
  const go = room.phase === "race" && performance.now() < goUntil;
  lights.classList.toggle("is-go", go);
  lights.hidden = !(room.phase === "countdown" || go);
  if (room.phase !== "countdown") return;
  const lit = 3 - room.countdown + 1; // 3 → one light, 2 → two, 1 → three
  lights.querySelectorAll(".light").forEach((l, i) => l.classList.toggle("is-red", i < lit));
}

function showFatal(message: string) {
  $("#fatal-msg").textContent = message;
  $("#fatal").hidden = false;
}

async function main() {
  $("#retry").addEventListener("click", () => location.reload());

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
  const slots = [...document.querySelectorAll<HTMLElement>(".slot")];

  let queued = false;
  const render = () => {
    queued = false;
    slots.forEach((el, i) => renderSlot(el, room.players[i], i));
    $("#hint").textContent = hintFor(room);
    renderLights(room, render);
    $("#race").hidden = room.phase !== "race" || !$("#lights").hidden;
  };
  room.onChange(() => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(render);
    }
  });
  render();

  $("#back").addEventListener("click", () => room.backToLobby());
  window.addEventListener("beforeunload", () => host.destroy());
}

main();

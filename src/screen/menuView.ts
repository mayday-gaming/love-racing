// Draws the lobby menu from the room's menu state, and turns clicks and the
// keyboard into the same keys the phones send.

import type { GameRoom } from "./room";
import { KINDS, effectiveKind, optionRows, type Kind, type NavKey, type Settings } from "./menu";
import { CUPS, TRACKS, trackById } from "../game/sim/tracks";
import { Track } from "../game/sim/track";
import { formatTime } from "../game/sim/race";
import { GP_NAME } from "../shared/protocol";
import { duelOf, titlesFor, type RivalryData } from "./rivalry";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const KIND_ICONS: Record<Kind, string> = {
  race: `<path d="M8 34V6M8 7h22l-5 7 5 7H8" />`,
  gp: `<path d="M12 6h16v8a8 8 0 0 1-16 0zM12 9H6a6 6 0 0 0 6 7M28 9h6a6 6 0 0 1-6 7M20 22v6M13 34h14l-2-6H15z" />`,
  team: `<circle cx="14" cy="12" r="5"/><circle cx="26" cy="12" r="5"/><path d="M5 32c1-7 5-10 9-10s8 3 9 10M17 32c1-7 5-10 9-10s8 3 9 10" />`,
  trial: `<circle cx="20" cy="22" r="13"/><path d="M20 22V14M20 9V5M16 5h8M30 11l3-3" />`,
  battle: `<path d="M14 26a8 9 0 1 1 0-.1zM28 22a7 8 0 1 1 0-.1z" /><path d="M14 26l-1 9M28 22l1 13" />`,
};

const CC_NAMES: Record<number, string> = { 100: "100cc, tranquilla", 150: "150cc, normale", 200: "200cc, a tutta" };

function trackMap(id: string): string {
  const t = new Track(trackById(id), 4);
  const xs = t.samples.map((p) => p.x);
  const zs = t.samples.map((p) => p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const d = t.samples.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(0)} ${p.z.toFixed(0)}`).join("") + "Z";
  return `<svg class="card-map" viewBox="${x0 - 12} ${z0 - 12} ${x1 - x0 + 24} ${z1 - z0 + 24}" aria-hidden="true"><path d="${d}"/></svg>`;
}

/** One line describing the race: "Gara singola · Lago di Scanno · 150cc · 3 giri". */
export function describe(s: Settings, humans: number): string {
  const kind = effectiveKind(s.kind, humans);
  const name = KINDS.find((k) => k.kind === kind)!.name;
  const parts = [name];
  if (kind === "gp") parts.push(`${CUPS[s.cup].name}: ${CUPS[s.cup].tracks.map((id) => trackById(id).name).join(", ")}`);
  else if (kind !== "battle") parts.push(trackById(s.track).name);
  parts.push(`${s.cc}cc`);
  if (kind !== "battle") parts.push(s.laps === 1 ? "1 giro" : `${s.laps} giri`);
  if (kind === "trial") parts.push("niente oggetti");
  else if (kind !== "battle" && !s.items) parts.push("senza oggetti");
  return parts.join(" · ");
}

export function buildMenu(room: GameRoom) {
  // mode cards
  const modes = $("#mode-cards");
  KINDS.forEach((k, i) => {
    const li = document.createElement("li");
    li.className = "card card-mode";
    li.setAttribute("role", "option");
    li.dataset.cursor = String(i);
    li.innerHTML = `<svg class="card-icon" viewBox="0 0 40 40" aria-hidden="true">${KIND_ICONS[k.kind]}</svg>
      <span class="card-name"></span><span class="card-blurb"></span><span class="card-note"></span>`;
    (li.querySelector(".card-name") as HTMLElement).textContent = k.name;
    (li.querySelector(".card-blurb") as HTMLElement).textContent = k.blurb;
    modes.append(li);
  });

  const tracks = $("#track-cards");

  // a click picks (and confirms) whatever it lands on
  const pick = (page: "title" | "mode" | "track") => (e: Event) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("[data-cursor]");
    if (!li || li.getAttribute("aria-disabled") === "true") return;
    room.setMenu(page, Number(li.dataset.cursor));
    room.navigate("ok");
  };
  document.querySelector(".title-menu")!.addEventListener("click", pick("title"));
  modes.addEventListener("click", pick("mode"));
  tracks.addEventListener("click", pick("track"));
  // hovering with the mouse moves the cursor (and the track preview)
  for (const [el, page] of [[modes, "mode"], [tracks, "track"]] as const) {
    el.addEventListener("mouseover", (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>("[data-cursor]");
      const c = Number(li?.dataset.cursor);
      if (li && room.menu.page === page && room.menu.cursor !== c) room.setMenu(page, c);
    });
  }

  $("#option-rows").addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-key]");
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-cursor]");
    if (!row) return;
    room.setMenu("options", Number(row.dataset.cursor));
    room.navigate((btn?.dataset.key as NavKey | undefined) ?? "ok");
  });

  document.addEventListener("keydown", (e) => {
    if (room.phase !== "lobby") return;
    const key: NavKey | undefined = (
      {
        ArrowUp: "up",
        ArrowDown: "down",
        ArrowLeft: "left",
        ArrowRight: "right",
        Enter: "ok",
        " ": "ok",
        Escape: "back",
        Backspace: "back",
      } as Record<string, NavKey>
    )[e.key];
    if (!key) return;
    e.preventDefault();
    room.navigate(key);
  });
}

/** Track cards, or (for the Gran Premio) cup cards with their three maps. */
function buildTrackCards(list: HTMLElement, cups: boolean) {
  list.innerHTML = "";
  list.classList.toggle("cards-cups", cups);
  const items = cups
    ? CUPS.map((c) => ({ name: c.name, blurb: c.blurb, maps: c.tracks.map(trackMap).join("") }))
    : TRACKS.map((t) => ({ name: t.name, blurb: t.blurb, maps: trackMap(t.id) }));
  items.forEach((it, i) => {
    const li = document.createElement("li");
    li.className = "card card-track";
    li.setAttribute("role", "option");
    li.dataset.cursor = String(i);
    li.innerHTML = `<span class="card-maps">${it.maps}</span><span><span class="card-name"></span><span class="card-blurb"></span><span class="card-note"></span></span>`;
    (li.querySelector(".card-name") as HTMLElement).textContent = it.name;
    (li.querySelector(".card-blurb") as HTMLElement).textContent = it.blurb;
    list.append(li);
  });
}

export function renderMenu(room: GameRoom, rivalry: RivalryData) {
  const m = room.menu;
  const humans = room.humans.length;
  document.body.dataset.page = m.page;
  $("#menu").dataset.page = m.page;
  for (const page of document.querySelectorAll<HTMLElement>(".page")) page.hidden = page.dataset.page !== m.page;

  const select = (root: Element, cursor: number) =>
    root.querySelectorAll<HTMLElement>("[data-cursor]").forEach((el) => {
      el.setAttribute("aria-selected", String(Number(el.dataset.cursor) === cursor));
    });

  if (m.page === "title") select(document.querySelector(".title-menu")!, m.cursor);

  if (m.page === "mode") {
    const cards = $("#mode-cards");
    select(cards, m.cursor);
    cards.querySelectorAll<HTMLElement>(".card").forEach((el, i) => {
      const off = humans < KINDS[i].minHumans;
      el.setAttribute("aria-disabled", String(off));
      (el.querySelector(".card-note") as HTMLElement).textContent = off ? "Serve un secondo telefono" : "";
    });
  }

  if (m.page === "track") {
    const cards = $("#track-cards");
    const cups = m.settings.kind === "gp";
    if (cards.dataset.kind !== String(cups)) {
      cards.dataset.kind = String(cups);
      buildTrackCards(cards, cups);
    }
    $("#track-h").textContent = cups ? "Coppa" : "Circuito";
    select(cards, m.cursor);
    if (!cups) {
      cards.querySelectorAll<HTMLElement>(".card").forEach((el, i) => {
        const rec = rivalry.records[TRACKS[i].id];
        (el.querySelector(".card-note") as HTMLElement).textContent = rec ? `Record: ${formatTime(rec.time)} di ${rec.name}` : "";
      });
    }
  }

  if (m.page === "options") {
    const s = m.settings;
    $("#options-summary").textContent = describe(s, humans);
    const rows = optionRows(s.kind);
    const list = $("#option-rows");
    const key = rows.join() + m.cursor + s.cc + s.laps + s.items;
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.innerHTML = "";
      rows.forEach((row, i) => {
        const li = document.createElement("li");
        li.setAttribute("role", "option");
        li.dataset.cursor = String(i);
        li.setAttribute("aria-selected", String(i === Math.min(m.cursor, rows.length - 1)));
        if (row === "go") {
          li.className = "option-go";
          li.textContent = s.kind === "gp" ? `Via col ${GP_NAME}!` : "Avanti, in griglia!";
        } else {
          li.className = "option-row";
          const label = { cc: "Cilindrata", laps: "Giri", items: "Oggetti" }[row];
          const value = row === "cc" ? CC_NAMES[s.cc] : row === "laps" ? String(s.laps) : s.items ? "Sì, tutti" : "Nessuno";
          li.innerHTML = `<span class="option-label">${label}</span>
            <button type="button" class="option-arrow" data-key="left" aria-label="Meno">‹</button>
            <span class="option-value">${value}</span>
            <button type="button" class="option-arrow" data-key="right" aria-label="Più">›</button>`;
        }
        list.append(li);
      });
    }
  }

  if (m.page === "grid") {
    $("#grid-summary").textContent = describe(m.settings, humans);
  }

  if (m.page === "records") renderRecords(rivalry);

  // who's connected, under the QR
  const joined = $("#joined");
  const names = room.players.map((pl) => (pl?.conn ? pl.name : null));
  const key = JSON.stringify(names);
  if (joined.dataset.key !== key) {
    joined.dataset.key = key;
    joined.innerHTML = "";
    names.forEach((n, i) => {
      if (!n) return;
      const li = document.createElement("li");
      li.style.setProperty("--c", i === 0 ? "var(--p1)" : "var(--p2)");
      li.textContent = n;
      joined.append(li);
    });
  }
}

function renderRecords(d: RivalryData) {
  const box = $("#records");
  const players = Object.values(d.players).sort((a, b) => b.wins - a.wins || b.cups - a.cups);
  if (!players.length) {
    box.innerHTML = `<p class="records-empty">Ancora nessuna gara. Il primo nome scritto qui sarà quello di chi vince la prima.</p>`;
    return;
  }
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const rows = players
    .map((p) => {
      const rival = players.find((o) => o !== p)?.name;
      const titles = titlesFor(d, p.name, rival)
        .map((t) => `<span class="title-chip">${esc(t)}</span>`)
        .join("");
      return `<tr><th scope="row">${esc(p.name)}<div class="records-titles">${titles}</div></th>
        <td>${p.races}</td><td>${p.wins}</td><td>${p.cups}</td></tr>`;
    })
    .join("");
  const duels = Object.values(d.duels)
    .map((x) => {
      const s = duelOf(d, x.a, x.b);
      return `<li>${esc(x.a)} <b>${s.mine} – ${s.theirs}</b> ${esc(x.b)}</li>`;
    })
    .join("");
  const recs = TRACKS.map((t) => {
    const r = d.records[t.id];
    return `<li><span>${esc(t.name)}</span><span>${r ? `${formatTime(r.time)} · ${esc(r.name)}` : "—"}</span></li>`;
  }).join("");
  box.innerHTML = `
    <table class="records-table">
      <thead><tr><th scope="col">Pilota</th><th scope="col">Gare</th><th scope="col">Vittorie</th><th scope="col">Coppe</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="records-side">
      ${duels ? `<h3>La sfida</h3><ul class="records-duels">${duels}</ul>` : ""}
      <h3>Giro più veloce</h3><ul class="records-laps">${recs}</ul>
    </div>`;
}

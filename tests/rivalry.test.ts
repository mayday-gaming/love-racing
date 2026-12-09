import { test } from "node:test";
import assert from "node:assert/strict";
import { duelOf, emptyRivalry, recordCup, recordRace, titlesFor } from "../src/screen/rivalry.ts";

const race = (trackId: string, a: [string, number, number | null], b: [string, number, number | null], bot = false) => ({
  trackId,
  results: [a, b]
    .map(([name, place, best], i) => ({ name, place, best, bot: bot && i === 1 }))
    .sort((x, y) => x.place - y.place),
});

test("head-to-head, records and titles", () => {
  const d = emptyRivalry();
  recordRace(d, race("scanno", ["Luca", 1, 30], ["Nicole", 2, 31]));
  recordRace(d, race("scanno", ["Luca", 2, 29.5], ["Nicole", 1, 29]));
  const n = recordRace(d, race("lochness", ["Luca", 1, 40], ["nicole", 2, 41]));
  assert.deepEqual(n.records, []); // first lap on a track is not "beating" a record
  recordRace(d, race("lochness", ["Luca", 1, 39], ["Nicole", 2, 41]));
  assert.deepEqual(duelOf(d, "Luca", "Nicole"), { mine: 3, theirs: 1 });
  assert.deepEqual(duelOf(d, "nicole", "LUCA"), { mine: 1, theirs: 3 });
  assert.equal(d.records.scanno.name, "Nicole");
  assert.equal(d.records.lochness.time, 39);
  recordCup(d, "Luca");
  assert.deepEqual(titlesFor(d, "Luca", "Nicole"), ["Asso del volante", "1 coppa", "Mostro di Loch Ness"]);
  assert.deepEqual(titlesFor(d, "Nicole", "Luca"), ["Fulmine di Scanno"]);
});

test("races against the bot count wins but no duel", () => {
  const d = emptyRivalry();
  recordRace(d, race("skye", ["Nicole", 1, 50], ["Cupido", 2, 51], true));
  assert.equal(d.players.nicole.wins, 1);
  assert.equal(d.players.cupido, undefined);
  assert.deepEqual(d.duels, {});
});

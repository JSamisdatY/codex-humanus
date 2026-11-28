import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ChainBuilder,
  checkEventLog,
  computeProfile,
  diffCounts,
  serializeEventLog,
  statsFromEvents,
  type EditEvent,
  type EventLog,
} from "../src/index.js";

test("eventi: contatori calcolati dal registro (§7.4)", () => {
  const events: EditEvent[] = [
    { type: "insert", t: 0, pos: 0, length: 10, origin: "typed" },
    { type: "insert", t: 2_000, pos: 10, length: 50, origin: "paste" },
    { type: "delete", t: 4_000, pos: 3, length: 4 },
    // pausa di 10 minuti: non conta come attività
    { type: "move", t: 604_000, from: 0, to: 20, length: 7 },
    { type: "insert", t: 605_500, pos: 1, length: 1, origin: "typed" },
  ];
  assert.deepEqual(statsFromEvents(events), { inserted: 61, deleted: 4, moved: 7, pasted: 50, activeSeconds: 5 });
});

test("eventi: con soli salvataggi l'attività non è osservabile", () => {
  const events: EditEvent[] = [
    { type: "snapshot", t: 0, inserted: 100, deleted: 3 },
    { type: "snapshot", t: 60_000, inserted: 20, deleted: 0 },
  ];
  assert.deepEqual(statsFromEvents(events), { inserted: 120, deleted: 3, moved: 0, pasted: 0, activeSeconds: 0 });
});

test("eventi: serializzazione deterministica e controlli", () => {
  const log: EventLog = {
    format: "human-origin/events/v0",
    source: "test",
    events: [{ type: "insert", t: 1, pos: 0, length: 2, origin: "typed" }],
  };
  const bytes = new TextDecoder().decode(serializeEventLog(log));
  assert.equal(
    bytes,
    '{"events":[{"length":2,"origin":"typed","pos":0,"t":1,"type":"insert"}],"format":"human-origin/events/v0","source":"test"}',
  );
  assert.match(checkEventLog({ ...log, events: [{ type: "delete", t: 5, pos: 0, length: 1 }, { type: "delete", t: 4, pos: 0, length: 1 }] })!, /anteriore/);
  assert.match(checkEventLog({ ...log, events: [{ type: "delete", t: 1, pos: -1, length: 1 }] })!, /negativi/);
  assert.throws(() => serializeEventLog({ ...log, source: "" }), TypeError);
});

test("diff: caratteri inseriti e cancellati tra due versioni", () => {
  assert.deepEqual(diffCounts("", "ciao"), { inserted: 4, deleted: 0 });
  assert.deepEqual(diffCounts("ciao", ""), { inserted: 0, deleted: 4 });
  assert.deepEqual(diffCounts("il gatto nero", "il gatto bianco"), { inserted: 4, deleted: 2 }, "nero e bianco condividono n e o");
  assert.deepEqual(diffCounts("abc", "abc"), { inserted: 0, deleted: 0 });
  assert.deepEqual(diffCounts("ABCABBA", "CBABAC"), { inserted: 2, deleted: 3 }, "esempio di Myers: distanza 5");
  assert.deepEqual(diffCounts("a\r\nb", "a\nb"), { inserted: 0, deleted: 0 }, "conta il testo normalizzato");
  assert.deepEqual(diffCounts("x\u{1F58B}y", "xy"), { inserted: 0, deleted: 1 }, "caratteri Unicode, non unità UTF-16");
});

test("profilo: calcolo delle metriche (§9.2)", () => {
  const builder = new ChainBuilder();
  const add = (time: string, stats: { inserted: number; deleted: number; pasted?: number; activeSeconds?: number }) =>
    builder.append({
      state: "x",
      eventLog: new Uint8Array(),
      declaredTime: time,
      stats: { moved: 0, pasted: 0, activeSeconds: 0, ...stats },
    });
  add("2026-11-28T10:00:00Z", { inserted: 300, deleted: 20, pasted: 30, activeSeconds: 1800 });
  add("2026-11-28T10:20:00Z", { inserted: 100, deleted: 80, activeSeconds: 1500 });
  add("2026-11-28T15:00:00Z", { inserted: 100, deleted: 0, activeSeconds: 2400 });

  const finalText = "a".repeat(250);
  assert.deepEqual(computeProfile({ links: builder.links, finalText, anchors: 2, observation: "events", blockMoves: 1 }), {
    observation: "events",
    links: 3,
    anchors: 2,
    sessions: 2,
    charsInserted: 500,
    charsDeleted: 100,
    ratioWrittenToFinal: 2,
    activeHours: 2,
    pastedShare: 6,
    blockMoves: 1,
  });

  // Con soli salvataggi, le metriche non osservabili sono omesse, non azzerate.
  const snapshots = computeProfile({ links: builder.links, finalText, anchors: 2, observation: "snapshots" });
  assert.equal("activeHours" in snapshots, false);
  assert.equal("pastedShare" in snapshots, false);
  assert.equal(snapshots.observation, "snapshots");

  assert.equal("ratioWrittenToFinal" in computeProfile({ links: builder.links, finalText: "", anchors: 0, observation: "snapshots" }), false);
});

test("diff: coincide con un calcolo indipendente su coppie casuali", () => {
  /** Lunghezza della sottosequenza comune più lunga, con programmazione dinamica. */
  const lcs = (a: string[], b: string[]) => {
    let prev = new Array(b.length + 1).fill(0);
    for (const ca of a) {
      const row = [0];
      b.forEach((cb, j) => row.push(ca === cb ? prev[j] + 1 : Math.max(prev[j + 1], row[j]!)));
      prev = row;
    }
    return prev[b.length] as number;
  };
  let seed = 42;
  const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
  const alphabet = [..."abcè\u{1F58B}"];
  const word = () => Array.from({ length: rand(40) }, () => alphabet[rand(alphabet.length)]).join("");
  for (let i = 0; i < 500; i++) {
    const a = word();
    const b = word();
    const common = lcs([...a], [...b]);
    assert.deepEqual(diffCounts(a, b), { inserted: [...b].length - common, deleted: [...a].length - common }, `${a} → ${b}`);
  }
});

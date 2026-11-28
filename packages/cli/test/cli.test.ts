/**
 * Flusso completo dello strumento in una cartella temporanea, con calendari
 * OpenTimestamps e fonti di intestazioni simulati (nessun accesso alla rete).
 */

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  applyOp,
  serializeTimestampBytes,
  type Op,
  type Timestamp,
} from "@codex-humanus/core";
import { certify, parseTool, snapshot, stamp, status, upgrade, verify } from "../src/commands.js";
import { fetchBlockHeaders } from "../src/headers.js";
import { UserError, type Context, type Fetch } from "../src/context.js";

const CALENDAR = "https://calendario.di.prova";
const SOURCES = ["https://fonte-a.prova/api", "https://fonte-b.prova/api"];

const sha256 = (b: Uint8Array) => new Uint8Array(createHash("sha256").update(b).digest());
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

/** Calendario e catena Bitcoin simulati. */
function fakeWorld() {
  let clock = new Date("2026-11-27T09:00:00Z");
  let nextHeight = 900000;
  const pending = new Map<string, { confirmed: boolean; height?: number; time?: number }>();
  const headers = new Map<number, string>();
  let disagree = false;

  const header = (root: Uint8Array, time: number) => {
    const h = new Uint8Array(80);
    const view = new DataView(h.buffer);
    view.setUint32(0, 0x20000000, true);
    h.set(root, 36);
    view.setUint32(68, time, true);
    return h;
  };

  const reply = (status: number, body: Uint8Array = new Uint8Array()) => ({
    ok: status >= 200 && status < 300,
    status,
    arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
  });
  const text = (s: string) => reply(200, new TextEncoder().encode(s));

  const fetch: Fetch = async (url, init) => {
    if (url === `${CALENDAR}/digest` && init?.method === "POST") {
      const op: Op = { kind: "prepend", arg: Uint8Array.of(1, 2, 3, 4) };
      const pendingMsg = sha256(applyOp(op, init.body!));
      pending.set(hex(pendingMsg), { confirmed: false });
      const node: Timestamp = {
        msg: init.body!,
        attestations: [],
        ops: [{ op, timestamp: { msg: applyOp(op, init.body!), attestations: [], ops: [{ op: { kind: "sha256" }, timestamp: { msg: pendingMsg, attestations: [{ kind: "pending", uri: CALENDAR }], ops: [] } }] } }],
      };
      return reply(200, serializeTimestampBytes(node));
    }
    const m = url.match(new RegExp(`^${CALENDAR}/timestamp/([0-9a-f]+)$`));
    if (m) {
      const entry = pending.get(m[1]!);
      if (!entry?.confirmed) return reply(404);
      const msg = Buffer.from(m[1]!, "hex");
      const op: Op = { kind: "append", arg: Uint8Array.of(9, 9) };
      const final = sha256(applyOp(op, msg));
      const node: Timestamp = {
        msg,
        attestations: [],
        ops: [{ op, timestamp: { msg: applyOp(op, msg), attestations: [], ops: [{ op: { kind: "sha256" }, timestamp: { msg: final, attestations: [{ kind: "bitcoin", height: entry.height! }], ops: [] } }] } }],
      };
      if (!headers.has(entry.height!)) headers.set(entry.height!, hex(header(final, entry.time!)));
      return reply(200, serializeTimestampBytes(node));
    }
    for (const [i, base] of SOURCES.entries()) {
      const hm = url.match(new RegExp(`^${base}/block-height/(\\d+)$`));
      if (hm) {
        const h = headers.get(Number(hm[1]));
        if (!h) return reply(404);
        return text(Buffer.from(sha256(sha256(Buffer.from(h, "hex")))).reverse().toString("hex"));
      }
      const bm = url.match(new RegExp(`^${base}/block/([0-9a-f]+)/header$`));
      if (bm) {
        const h = [...headers.values()].find(
          (v) => Buffer.from(sha256(sha256(Buffer.from(v, "hex")))).reverse().toString("hex") === bm[1],
        );
        if (!h) return reply(404);
        return text(disagree && i === 1 ? h.slice(0, -2) + "ff" : h);
      }
    }
    return reply(500);
  };

  return {
    fetch,
    setClock: (iso: string) => (clock = new Date(iso)),
    now: () => clock,
    /** Conferma su Bitcoin tutte le prove in attesa, ciascuna in un blocco nuovo. */
    confirmAll: () => {
      for (const entry of pending.values()) {
        if (!entry.confirmed) {
          entry.confirmed = true;
          entry.height = nextHeight++;
          entry.time = Math.floor(clock.getTime() / 1000);
        }
      }
    },
    makeSourcesDisagree: () => (disagree = true),
  };
}

let dir: string;
let world: ReturnType<typeof fakeWorld>;
let output: string[];
let ctx: Context;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "codex-humanus-"));
  world = fakeWorld();
  output = [];
  ctx = {
    keysPath: join(dir, "chiavi", "keys.json"),
    fetch: world.fetch,
    now: world.now,
    out: (l) => output.push(l),
    calendars: [CALENDAR],
    headerSources: SOURCES,
  };
});

test("flusso completo: due giorni di scrittura, ancoraggi, certificato L2 e verifica", async () => {
  const doc = join(dir, "saggio.md");

  // Giorno 1
  await writeFile(doc, "# Saggio\n\nPrima frase.");
  assert.equal(await snapshot(ctx, doc), 0);
  world.setClock("2026-11-27T10:00:00Z");
  await writeFile(doc, "# Saggio\n\nPrima frase, riscritta.\n\nSecondo paragrafo.");
  assert.equal(await snapshot(ctx, doc), 1);
  assert.equal(await snapshot(ctx, doc), null, "nessuna modifica, nessuna versione");
  await stamp(ctx, doc);
  world.setClock("2026-11-27T12:00:00Z");
  world.confirmAll();

  // Giorno 2
  world.setClock("2026-11-28T09:00:00Z");
  await writeFile(doc, "# Saggio sul tempo\n\nPrima frase, riscritta.\n\nSecondo paragrafo, più lungo.");
  assert.equal(await snapshot(ctx, doc), 2);
  await stamp(ctx, doc);

  // Prima della conferma il certificato non si può emettere.
  await assert.rejects(certify(ctx, doc, { out: join(dir, "c.json") }), /non è ancora ancorata su Bitcoin/);
  assert.deepEqual(await upgrade(ctx, doc), { complete: 1, pending: 1 });

  world.setClock("2026-11-28T11:00:00Z");
  world.confirmAll();
  assert.deepEqual(await upgrade(ctx, doc), { complete: 2, pending: 0 });

  output = [];
  await status(ctx, doc);
  assert.ok(output.includes("Versioni registrate: 3, in 2 giorni diversi."));
  assert.ok(output.includes("Ancoraggi: 2 confermati su Bitcoin, 0 in attesa."));

  const certPath = join(dir, "saggio.cert.json");
  const level = await certify(ctx, doc, {
    out: certPath,
    title: "Saggio sul tempo",
    language: "it",
    name: "Autrice di prova",
    tools: ["spellcheck:suggestions:correttore dell'editor:refusi"],
    withChain: true,
  });
  assert.equal(level, "L2");
  const cert = JSON.parse(await readFile(certPath, "utf8"));
  assert.equal(cert.credentialSubject.claimedLevel, "L2");
  assert.equal(cert.credentialSubject.profile.observation, "snapshots");
  assert.equal("activeHours" in cert.credentialSubject.profile, false, "non osservabile con i soli salvataggi");
  assert.equal(cert.credentialSubject.process.anchors.length, 2);
  assert.equal((await stat(ctx.keysPath)).mode & 0o777, 0o600, "chiavi leggibili solo dall'utente");

  // Verifica completa
  output = [];
  assert.equal(await verify(ctx, certPath, { textPath: doc, chainPath: join(dir, "saggio.cert.chain.json") }), 0);
  assert.ok(output.includes("Livello verificato: L2"), output.join("\n"));
  assert.ok(output.some((l) => l.includes("versione 1: esisteva entro il 2026-11-27T12:00:00.000Z")));
  assert.ok(!output.join("\n").match(/non umano|punteggio/i));

  // Solo certificato: L0
  output = [];
  assert.equal(await verify(ctx, certPath), 0);
  assert.ok(output.includes("Livello verificato: L0"));

  // Testo diverso: codice d'uscita 1
  const altered = join(dir, "alterato.md");
  await writeFile(altered, (await readFile(doc, "utf8")) + " ");
  output = [];
  assert.equal(await verify(ctx, certPath, { textPath: altered }), 1);
  assert.ok(output.some((l) => l.includes("[!!] Corrispondenza con il testo")));

  // Senza rete: gli ancoraggi non sono verificati, ma il resto sì.
  output = [];
  assert.equal(await verify(ctx, certPath, { offline: true, textPath: doc }), 0);
  assert.ok(output.includes("Livello verificato: nessuno"));

  // L'archivio locale è protetto da un .gitignore.
  assert.equal(await readFile(join(dir, ".humanus", ".gitignore"), "utf8"), "# Bozze e segreti locali di Codex Humanus: non pubblicare.\n*\n");
  assert.deepEqual((await readdir(join(dir, ".humanus", "saggio.md", "states"))).sort(), ["0.txt", "1.txt", "2.txt"]);
});

test("certify: senza ancoraggio del primo giorno il livello scende a L1", async () => {
  const doc = join(dir, "nota.md");
  await writeFile(doc, "Prima versione.");
  await snapshot(ctx, doc);
  world.setClock("2026-11-28T09:00:00Z");
  await writeFile(doc, "Seconda versione.");
  await snapshot(ctx, doc);
  await stamp(ctx, doc);
  world.setClock("2026-11-29T09:00:00Z");
  world.confirmAll();
  await upgrade(ctx, doc);
  assert.equal(await certify(ctx, doc, { out: join(dir, "nota.json") }), "L1");
  await assert.rejects(certify(ctx, doc, { out: join(dir, "nota2.json"), level: "L2" }), /massimo è L1/);
  assert.equal(await certify(ctx, doc, { out: join(dir, "nota3.json"), level: "L0" }), "L0");
  assert.equal(await certify(ctx, doc, { out: join(dir, "nota4.json"), unpublished: true }), "L0");
  const unpublished = JSON.parse(await readFile(join(dir, "nota4.json"), "utf8"));
  assert.equal("text" in unpublished.credentialSubject.work, false);
  assert.equal("finalStateSalt" in unpublished.credentialSubject.process, false);
});

test("certify: rifiuta un file modificato dopo l'ultima versione", async () => {
  const doc = join(dir, "x.md");
  await writeFile(doc, "uno");
  await snapshot(ctx, doc);
  await stamp(ctx, doc);
  world.confirmAll();
  await upgrade(ctx, doc);
  await writeFile(doc, "uno e due");
  await assert.rejects(certify(ctx, doc, { out: join(dir, "x.json") }), /il file è cambiato/);
});

test("intestazioni: rifiutate se le due fonti non concordano", async () => {
  const doc = join(dir, "y.md");
  await writeFile(doc, "testo");
  await snapshot(ctx, doc);
  await stamp(ctx, doc);
  world.confirmAll();
  await upgrade(ctx, doc);
  world.makeSourcesDisagree();
  await assert.rejects(certify(ctx, doc, { out: join(dir, "y.json") }), (e: Error) => e instanceof UserError);
  await assert.rejects(fetchBlockHeaders([900000], world.fetch, SOURCES), /non (concordano|corrisponde)/);
  await assert.rejects(fetchBlockHeaders([900000], world.fetch, [SOURCES[0]!]), /almeno due fonti/);
});

test("errori comprensibili per l'utente", async () => {
  await assert.rejects(snapshot(ctx, join(dir, "manca.md")), /non esiste/);
  await assert.rejects(stamp(ctx, join(dir, "manca.md")), /nessuna versione registrata/);
  assert.throws(() => parseTool("ai-assistant:consultation:assistente"), /servono nome e scopo/);
  assert.throws(() => parseTool("magia:consultation:x:y"), /categoria non prevista/);
  assert.deepEqual(parseTool("ai-assistant:consultation:assistente:verifica di date: e citazioni"), {
    category: "ai-assistant",
    extent: "consultation",
    name: "assistente",
    purpose: "verifica di date: e citazioni",
  });
});

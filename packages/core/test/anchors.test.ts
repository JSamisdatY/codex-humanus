/**
 * Test degli ancoraggi OpenTimestamps (§8) con dati sintetici: alberi di
 * prova costruiti a mano e intestazioni di blocco inventate, la cui merkle
 * root è scelta per corrispondere alla prova. Valgono SOLO per i test.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import {
  BLOCK_HEADER_LENGTH,
  ChainBuilder,
  OtsFormatError,
  anchorFromTimestamp,
  applyOp,
  checkDistribution,
  describeProcess,
  generateAuthorKeys,
  hashLink,
  issueCertificate,
  listAttestations,
  parseBlockHeader,
  parseDetachedTimestamp,
  serializeDetachedTimestamp,
  serializeTimestampBytes,
  stampLink,
  textDigest,
  toMultibase,
  upgradeTimestamp,
  verifyAnchors,
  verifyCertificate,
  type Anchor,
  type DetachedTimestamp,
  type Link,
  type Op,
  type Timestamp,
} from "../src/index.js";
import { TEST_SEEDS, testBytes } from "./fixtures.js";

const enc = new TextEncoder();
const stats = { inserted: 5, deleted: 1, moved: 0, pasted: 0, activeSeconds: 30 };

/** Applica una sequenza di operazioni e restituisce l'albero lineare e il messaggio finale. */
function linearTimestamp(start: Uint8Array, ops: Op[], height: number): { root: Timestamp; final: Uint8Array } {
  const root: Timestamp = { msg: start, attestations: [], ops: [] };
  let node = root;
  for (const op of ops) {
    const child: Timestamp = { msg: applyOp(op, node.msg), attestations: [], ops: [] };
    node.ops.push({ op, timestamp: child });
    node = child;
  }
  node.attestations.push({ kind: "bitcoin", height });
  return { root, final: node.msg };
}

/** Intestazione di blocco sintetica con la merkle root e la data indicate. */
function syntheticHeader(merkleRoot: Uint8Array, time: number): string {
  const header = new Uint8Array(BLOCK_HEADER_LENGTH);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x20000000, true);
  header.set(merkleRoot, 36);
  view.setUint32(68, time, true);
  view.setUint32(72, 0x1d00ffff, true);
  return bytesToHex(header);
}

/** Ancora sinteticamente un anello in un blocco con la data indicata. */
function syntheticAnchor(link: Link, height: number, time: number, salt = 1) {
  const digest = hexToBytes(hashLink(link).sha256);
  const { root, final } = linearTimestamp(
    digest,
    [
      { kind: "append", arg: testBytes(16, salt) },
      { kind: "sha256" },
      { kind: "prepend", arg: testBytes(32, salt + 50) },
      { kind: "sha256" },
      { kind: "sha256" },
    ],
    height,
  );
  const file: DetachedTimestamp = { fileHashOp: "sha256", timestamp: root };
  return { anchor: anchorFromTimestamp(link, file), header: syntheticHeader(final, time), file };
}

const at = (iso: string) => Date.parse(iso) / 1000;

/** Catena di prova distribuita su più giorni. */
function multiDayChain(times: string[]) {
  const builder = new ChainBuilder();
  const appended = times.map((declaredTime, i) =>
    builder.append({ state: `stato ${i}`, eventLog: enc.encode(`e${i}`), stats, declaredTime, salt: testBytes(32, i) }),
  );
  return { links: [...builder.links], last: appended.at(-1)! };
}

test("ots: scrittura e lettura sono l'una l'inverso dell'altra", () => {
  const { links } = multiDayChain(["2026-11-28T10:00:00Z"]);
  const { file } = syntheticAnchor(links[0]!, 900000, at("2026-11-28T11:00:00Z"));
  file.timestamp.ops[0]!.timestamp.attestations.push({ kind: "pending", uri: "https://alice.btc.calendar.opentimestamps.org" });
  const bytes = serializeDetachedTimestamp(file);
  const parsed = parseDetachedTimestamp(bytes);
  assert.deepEqual(serializeDetachedTimestamp(parsed), bytes);
  assert.deepEqual(
    listAttestations(parsed.timestamp).map((a) => a.attestation.kind).sort(),
    ["bitcoin", "pending"],
  );
});

test("ots: rifiuta prove malformate o con operazioni non ammesse", () => {
  const { links } = multiDayChain(["2026-11-28T10:00:00Z"]);
  const good = serializeDetachedTimestamp(syntheticAnchor(links[0]!, 1, 1).file);
  const header = good.slice(0, 31 + 1 + 1 + 32);
  const withOp = (op: number) => new Uint8Array([...header, op, 0x00]);
  assert.throws(() => parseDetachedTimestamp(withOp(0x02)), /sha1/);
  assert.throws(() => parseDetachedTimestamp(withOp(0xf2)), /reverse/);
  assert.throws(() => parseDetachedTimestamp(withOp(0x99)), /sconosciuta/);
  assert.throws(() => parseDetachedTimestamp(good.slice(0, good.length - 1)), OtsFormatError);
  assert.throws(() => parseDetachedTimestamp(new Uint8Array([...good, 0])), /in eccesso/);
  const badMagic = good.slice();
  badMagic[1] = 0;
  assert.throws(() => parseDetachedTimestamp(badMagic), /magica/);
  const sha1File = good.slice();
  sha1File[32] = 0x02;
  assert.throws(() => parseDetachedTimestamp(sha1File), /sha256/);
});

test("intestazioni: lettura dei campi e hash del blocco", () => {
  const root = testBytes(32, 9);
  const h = parseBlockHeader(syntheticHeader(root, 1234567890));
  assert.deepEqual(h.merkleRoot, root);
  assert.equal(h.time, 1234567890);
  assert.match(h.blockHash, /^[0-9a-f]{64}$/);
  assert.throws(() => parseBlockHeader("00"), TypeError);
});

test("ancoraggi: prova valida, intestazione assente, merkle root diversa, prova di un altro anello", () => {
  const { links } = multiDayChain(["2026-11-28T10:00:00Z", "2026-11-28T11:00:00Z"]);
  const a = syntheticAnchor(links[1]!, 900001, at("2026-11-28T12:00:00Z"));

  const [ok] = verifyAnchors([a.anchor], { 900001: a.header });
  assert.equal(ok!.status, "ok");
  assert.equal(ok!.blockHeight, 900001);
  assert.equal(ok!.attestedTime, at("2026-11-28T12:00:00Z"));

  assert.equal(verifyAnchors([a.anchor], {})[0]!.status, "not-checked");

  const wrongHeader = syntheticHeader(testBytes(32, 0), at("2026-11-28T12:00:00Z"));
  assert.equal(verifyAnchors([a.anchor], { 900001: wrongHeader })[0]!.status, "failed");

  const other: Anchor = { ...a.anchor, link: hashLink(links[0]!), seq: 0 };
  assert.match(verifyAnchors([other], { 900001: a.header })[0]!.note, /non riguarda questo anello/);

  const garbage: Anchor = { ...a.anchor, proof: toMultibase(enc.encode("non è una prova")) };
  assert.match(verifyAnchors([garbage], {})[0]!.note, /non leggibile/);
});

test("ancoraggi: una prova solo in attesa non basta", () => {
  const { links } = multiDayChain(["2026-11-28T10:00:00Z"]);
  const digest = hexToBytes(hashLink(links[0]!).sha256);
  const file: DetachedTimestamp = {
    fileHashOp: "sha256",
    timestamp: { msg: digest, attestations: [{ kind: "pending", uri: "https://alice.btc.calendar.opentimestamps.org" }], ops: [] },
  };
  const [r] = verifyAnchors([anchorFromTimestamp(links[0]!, file)], {});
  assert.equal(r!.status, "failed");
  assert.match(r!.note, /incompleta/);
});

test("distribuzione: ogni giorno di attività deve essere coperto entro 48 ore", () => {
  const { links } = multiDayChain([
    "2026-11-27T09:00:00Z",
    "2026-11-27T18:00:00Z",
    "2026-11-28T10:00:00Z",
    "2026-11-30T10:00:00Z",
  ]);
  const a1 = syntheticAnchor(links[1]!, 1001, at("2026-11-27T19:00:00Z"), 1);
  const a3 = syntheticAnchor(links[3]!, 1003, at("2026-11-30T11:00:00Z"), 3);
  const headers = { 1001: a1.header, 1003: a3.header };
  const anchors = [a1.anchor, a3.anchor];

  // Il 28 non è coperto: l'unico ancoraggio successivo arriva il 30, oltre le 48 ore.
  const r1 = checkDistribution(links, anchors, verifyAnchors(anchors, headers));
  assert.equal(r1.ok, false);
  assert.deepEqual(r1.problems, ["il giorno 2026-11-28 non è coperto da un ancoraggio entro 48 ore (§8.2)"]);

  // Un ancoraggio dell'anello 2 il giorno 29 copre il 28 (entro 48 ore dall'inizio del 28).
  const a2 = syntheticAnchor(links[2]!, 1002, at("2026-11-29T20:00:00Z"), 2);
  const all = [a1.anchor, a2.anchor, a3.anchor];
  const r2 = checkDistribution(links, all, verifyAnchors(all, { ...headers, 1002: a2.header }));
  assert.equal(r2.ok, true, r2.problems.join("; "));
  assert.deepEqual(r2.days.map((d) => [d.day, d.coveredBy]), [
    ["2026-11-27", 0],
    ["2026-11-28", 1],
    ["2026-11-30", 2],
  ]);
});

test("distribuzione: serve l'ancoraggio dell'anello finale, e gli ancoraggi devono corrispondere alla catena", () => {
  const { links } = multiDayChain(["2026-11-28T10:00:00Z", "2026-11-28T11:00:00Z"]);
  const a0 = syntheticAnchor(links[0]!, 1, at("2026-11-28T12:00:00Z"));
  const r = checkDistribution(links, [a0.anchor], verifyAnchors([a0.anchor], { 1: a0.header }));
  assert.ok(r.problems.includes("l'anello finale non ha un ancoraggio verificato"));

  const wrongSeq: Anchor = { ...a0.anchor, seq: 1 };
  const r2 = checkDistribution(links, [wrongSeq], verifyAnchors([wrongSeq], { 1: a0.header }));
  assert.ok(r2.problems.includes("l'ancoraggio 0 non corrisponde all'anello 1"));
});

test("distribuzione: avviso se una data dichiarata è posteriore alla data attestata", () => {
  const { links } = multiDayChain(["2026-11-28T20:00:00Z"]);
  const a = syntheticAnchor(links[0]!, 1, at("2026-11-28T10:00:00Z"));
  const r = checkDistribution(links, [a.anchor], verifyAnchors([a.anchor], { 1: a.header }));
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 1);
});

test("certificato: con ancoraggi verificati e ben distribuiti raggiunge L2", () => {
  const keys = generateAuthorKeys(TEST_SEEDS);
  const { links, last } = multiDayChain(["2026-11-27T09:00:00Z", "2026-11-28T10:00:00Z"]);
  const a0 = syntheticAnchor(links[0]!, 2001, at("2026-11-27T10:00:00Z"), 1);
  const a1 = syntheticAnchor(links[1]!, 2002, at("2026-11-29T11:00:00Z"), 2);
  const headers = { 2001: a0.header, 2002: a1.header };
  const finalText = "stato 1";
  const cert = issueCertificate(
    {
      validFrom: "2026-11-28T12:00:00Z",
      work: { text: textDigest(finalText) },
      process: describeProcess(links, last.salt, [a0.anchor, a1.anchor]),
      profile: {},
      modes: ["keyboard"],
      tools: [],
      claimedLevel: "L2",
      declaration: "Dichiarazione di prova.",
    },
    keys,
    { created: "2026-11-28T12:00:00Z", deterministic: true },
  );

  const full = verifyCertificate(cert, { text: finalText, chain: links, bitcoinHeaders: headers });
  assert.deepEqual(
    Object.fromEntries(Object.entries(full.steps).map(([k, v]) => [k, v.status])),
    {
      format: "ok",
      signatures: "ok",
      text: "ok",
      chain: "ok",
      finalState: "ok",
      anchors: "ok",
      anchorDistribution: "ok",
      witnesses: "not-supported",
    },
  );
  assert.equal(full.verifiedLevel, "L2");
  assert.deepEqual(full.unmetForClaimedLevel, []);
  assert.deepEqual(full.anchors.map((a) => a.blockHeight), [2001, 2002]);

  // Solo certificato e intestazioni: l'anello finale è ancorato, quindi L0.
  assert.equal(verifyCertificate(cert, { bitcoinHeaders: headers }).verifiedLevel, "L0");
  // Senza intestazioni gli ancoraggi non sono verificabili.
  const noHeaders = verifyCertificate(cert, { text: finalText, chain: links });
  assert.equal(noHeaders.steps.anchors.status, "not-checked");
  assert.equal(noHeaders.verifiedLevel, null);
  // Con la catena ma senza l'ancoraggio del primo giorno: L1, non L2.
  const onlyFinal = verifyCertificate(cert, { text: finalText, chain: links, bitcoinHeaders: { 2002: a1.header } });
  assert.equal(onlyFinal.steps.anchorDistribution.status, "failed");
  assert.equal(onlyFinal.verifiedLevel, "L1");
});

/** Calendario simulato: risponde come un calendario OpenTimestamps reale. */
function mockCalendar(uri: string, height: number) {
  const calls: string[] = [];
  let confirmed = false;
  let pendingMsg: Uint8Array | null = null;
  let finalMsg: Uint8Array | null = null;
  const fetch = async (url: string, init?: { method?: string; body?: Uint8Array }) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const reply = (status: number, body: Uint8Array = new Uint8Array()) => ({
      ok: status >= 200 && status < 300,
      status,
      arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
    });
    if (url === `${uri}/digest` && init?.method === "POST") {
      const op: Op = { kind: "prepend", arg: testBytes(8, 77) };
      pendingMsg = sha256(applyOp(op, init.body!));
      const node: Timestamp = {
        msg: init.body!,
        attestations: [],
        ops: [{ op, timestamp: { msg: applyOp(op, init.body!), attestations: [], ops: [{ op: { kind: "sha256" }, timestamp: { msg: pendingMsg, attestations: [{ kind: "pending", uri }], ops: [] } }] } }],
      };
      return reply(200, serializeTimestampBytes(node));
    }
    if (pendingMsg && url === `${uri}/timestamp/${bytesToHex(pendingMsg)}`) {
      if (!confirmed) return reply(404);
      const { root, final } = linearTimestamp(pendingMsg, [{ kind: "append", arg: testBytes(4, 3) }, { kind: "sha256" }], height);
      finalMsg = final;
      return reply(200, serializeTimestampBytes(root));
    }
    return reply(500);
  };
  return { fetch, calls, confirm: () => (confirmed = true), finalMsg: () => finalMsg };
}

test("client: invio ai calendari, attesa e completamento della prova", async () => {
  const uri = "https://calendario.di.prova";
  const cal = mockCalendar(uri, 3001);
  const { links } = multiDayChain(["2026-11-28T10:00:00Z"]);
  const link = links[0]!;

  const stamped = await stampLink(link, { calendars: [uri], fetch: cal.fetch, nonce: testBytes(16, 5) });
  assert.deepEqual(stamped.accepted, [uri]);
  // Al calendario arriva solo sha256(impronta || valore casuale), mai l'impronta dell'anello.
  const sent = cal.calls[0]!;
  assert.ok(!sent.includes(hashLink(link).sha256));

  const pending = await upgradeTimestamp(stamped.file, { calendars: [uri], fetch: cal.fetch });
  assert.deepEqual(pending, { complete: false, upgradedFrom: [], stillPending: [uri] });

  cal.confirm();
  const done = await upgradeTimestamp(stamped.file, { calendars: [uri], fetch: cal.fetch });
  assert.equal(done.complete, true);

  const anchor = anchorFromTimestamp(link, stamped.file);
  const header = syntheticHeader(cal.finalMsg()!, at("2026-11-28T11:00:00Z"));
  assert.equal(verifyAnchors([anchor], { 3001: header })[0]!.status, "ok");
});

test("client: non contatta calendari che non sono nell'elenco ammesso", async () => {
  const uri = "https://calendario.di.prova";
  const cal = mockCalendar(uri, 1);
  const { links } = multiDayChain(["2026-11-28T10:00:00Z"]);
  const stamped = await stampLink(links[0]!, { calendars: [uri], fetch: cal.fetch });
  const before = cal.calls.length;
  const r = await upgradeTimestamp(stamped.file, { calendars: ["https://altro.calendario"], fetch: cal.fetch });
  assert.equal(cal.calls.length, before, "nessuna richiesta al calendario indicato nella prova");
  assert.match(r.stillPending[0]!, /non nell'elenco/);
});

test("client: errore se nessun calendario accetta l'impronta", async () => {
  const { links } = multiDayChain(["2026-11-28T10:00:00Z"]);
  const failing = async () => ({ ok: false, status: 503, arrayBuffer: async () => new ArrayBuffer(0) });
  await assert.rejects(stampLink(links[0]!, { calendars: ["https://x"], fetch: failing }), /nessun calendario/);
});

test("dati reali: prova in attesa ottenuta dai calendari pubblici per la catena dei vettori", () => {
  const vectors = JSON.parse(readFileSync(new URL("../../../../spec/test-vectors/v0-core.json", import.meta.url), "utf8"));
  const bytes = readFileSync(new URL("../../test/data/ots/chain-head.pending.ots", import.meta.url));
  const file = parseDetachedTimestamp(new Uint8Array(bytes));
  assert.equal(bytesToHex(file.timestamp.msg), vectors.chain.head.sha256);
  assert.deepEqual(serializeDetachedTimestamp(file), new Uint8Array(bytes));
  const uris = listAttestations(file.timestamp).map((a) => a.attestation.kind === "pending" && a.attestation.uri);
  assert.ok(uris.length >= 2);
  assert.ok(uris.every((u) => typeof u === "string" && u.startsWith("https://")));
});

test("dati reali: ancoraggio confermato su Bitcoin (v0-anchor-real.json)", () => {
  const v = JSON.parse(readFileSync(new URL("../../../../spec/test-vectors/v0-anchor-real.json", import.meta.url), "utf8"));
  const core = JSON.parse(readFileSync(new URL("../../../../spec/test-vectors/v0-core.json", import.meta.url), "utf8"));
  const link = core.chain.steps.at(-1).link;
  assert.deepEqual(v.anchor.link, hashLink(link), "l'ancoraggio riguarda l'ultimo anello dei vettori");
  const header = parseBlockHeader(v.bitcoin.headerHex);
  assert.equal(header.blockHash, v.bitcoin.blockHash);
  assert.equal(bytesToHex(header.merkleRoot), v.bitcoin.merkleRootHex);
  const [r] = verifyAnchors([v.anchor], { [v.bitcoin.height]: v.bitcoin.headerHex });
  assert.equal(r!.status, v.expected.status, r!.note);
  assert.equal(r!.blockHeight, v.expected.blockHeight);
  assert.equal(r!.attestedTime, v.expected.attestedTime);
  // Con un'altra intestazione la stessa prova non è valida.
  const other = v.bitcoin.headerHex.slice(0, 72) + "00".repeat(32) + v.bitcoin.headerHex.slice(136);
  assert.equal(verifyAnchors([v.anchor], { [v.bitcoin.height]: other })[0]!.status, "failed");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  ChainBuilder,
  DomainTag,
  SALT_LENGTH,
  canonicalize,
  checkLinkShape,
  commitState,
  digestEquals,
  domainDigest,
  domainInput,
  generateSalt,
  hashLink,
  isMultiDigest,
  normalizeText,
  textDigest,
  verifyChain,
  verifyCommitment,
  verifyFinalState,
  type Link,
} from "../src/index.js";

const enc = new TextEncoder();
const fixedSalt = (n: number) => Uint8Array.from({ length: 32 }, (_, i) => (i + n) & 0xff);
const stats = { inserted: 5, deleted: 1, moved: 0, pasted: 0, activeSeconds: 30 };

test("normalizzazione: fine riga, BOM e NFC", () => {
  assert.equal(normalizeText("a\r\nb\rc\nd"), "a\nb\nc\nd");
  assert.equal(normalizeText("﻿ciao"), "ciao");
  assert.equal(normalizeText("a﻿b"), "a﻿b", "un BOM non iniziale resta");
  assert.equal(normalizeText("perché"), "perché");
  assert.equal(normalizeText("  spazi\t"), "  spazi\t", "spazi e tabulazioni restano");
  assert.equal(normalizeText("\r\n"), "\n", "CR LF conta come una sola fine riga");
});

test("normalizzazione: rifiuta i surrogati isolati", () => {
  assert.throws(() => normalizeText("a\uD800b"), TypeError);
  assert.throws(() => normalizeText("a\uDC00"), TypeError);
  assert.doesNotThrow(() => normalizeText("\u{1F58B}"));
});

test("hash: coincide con un'implementazione indipendente (node:crypto)", () => {
  for (const tag of Object.values(DomainTag)) {
    const data = enc.encode("dati di prova àèì \u{1F58B}");
    const input = domainInput(tag, data);
    const digest = domainDigest(tag, data);
    assert.equal(digest.sha256, createHash("sha256").update(input).digest("hex"));
    assert.equal(digest["sha3-256"], createHash("sha3-256").update(input).digest("hex"));
  }
});

test("hash: l'input è etichetta || 0x00 || dati", () => {
  const input = domainInput(DomainTag.text, Uint8Array.of(1, 2));
  const expected = new Uint8Array([...enc.encode("human-origin/v0/text"), 0, 1, 2]);
  assert.deepEqual(input, expected);
});

test("hash: etichette diverse danno digest diversi", () => {
  const data = enc.encode("stesso dato");
  const a = domainDigest(DomainTag.text, data);
  const b = domainDigest(DomainTag.commit, data);
  assert.equal(digestEquals(a, b), false);
});

test("testo finale: testi equivalenti dopo la normalizzazione hanno lo stesso hash", () => {
  assert.ok(digestEquals(textDigest("a\r\nperché"), textDigest("a\nperché")));
  assert.ok(!digestEquals(textDigest("a"), textDigest("a ")));
});

test("digest multiplo: basta un algoritmo diverso per renderli diversi", () => {
  const d = textDigest("x");
  assert.ok(digestEquals(d, { ...d }));
  assert.ok(!digestEquals(d, { ...d, "sha3-256": "0".repeat(64) }));
  assert.ok(isMultiDigest(d));
  assert.ok(!isMultiDigest({ sha256: d.sha256 }), "manca un algoritmo obbligatorio");
  assert.ok(!isMultiDigest({ ...d, sha256: d.sha256.toUpperCase() }), "solo esadecimale minuscolo");
});

test("JCS: esempio di RFC 8785", () => {
  const input =
    '{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],' +
    '"string":"\\u20ac$\\u000F\\u000aA\'\\u0042\\u0022\\u005c\\\\\\"\\/",' +
    '"literals":[null,true,false]}';
  const expected =
    '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],' +
    '"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}';
  assert.equal(canonicalize(JSON.parse(input)), expected);
});

test("JCS: ordinamento per unità di codice UTF-16", () => {
  assert.equal(canonicalize({ b: 1, a: 2, B: 3 }), '{"B":3,"a":2,"b":1}');
  // U+1F600 (surrogati D83D DE00) viene prima di U+FB01 per unità UTF-16.
  assert.equal(canonicalize({ "ﬁ": 1, "\u{1F600}": 2 }), '{"\u{1F600}":2,"ﬁ":1}');
  assert.equal(canonicalize({ z: { y: 1, x: 2 } }), '{"z":{"x":2,"y":1}}');
});

test("JCS: numeri", () => {
  assert.equal(canonicalize([-0, 1e21, 1e-7, 0.1]), "[0,1e+21,1e-7,0.1]");
});

test("JCS: rifiuta ciò che non è JSON puro", () => {
  assert.throws(() => canonicalize(NaN), TypeError);
  assert.throws(() => canonicalize(Infinity), TypeError);
  assert.throws(() => canonicalize({ a: undefined }), TypeError);
  assert.throws(() => canonicalize([1, , 3]), TypeError);
  assert.throws(() => canonicalize(new Date()), TypeError);
  assert.throws(() => canonicalize(10n), TypeError);
  assert.throws(() => canonicalize("\uD800"), TypeError);
  assert.throws(() => canonicalize({ "\uDC00": 1 }), TypeError);
});

test("impegni: legati a stato e salt", () => {
  const salt = fixedSalt(0);
  const c = commitState("bozza", salt);
  assert.ok(verifyCommitment(c, "bozza", salt));
  assert.ok(!verifyCommitment(c, "bozza.", salt), "stato diverso");
  assert.ok(!verifyCommitment(c, "bozza", fixedSalt(1)), "salt diverso");
  assert.ok(!digestEquals(c, textDigest("bozza")), "un impegno non è l'hash del testo");
});

test("impegni: il salt deve essere di 32 byte", () => {
  assert.equal(generateSalt().length, SALT_LENGTH);
  assert.notDeepEqual(generateSalt(), generateSalt());
  assert.throws(() => commitState("x", new Uint8Array(31)), TypeError);
  assert.throws(() => commitState("x", new Uint8Array(33)), TypeError);
});

function buildChain(n: number) {
  const builder = new ChainBuilder();
  const appended = [];
  for (let i = 0; i < n; i++) {
    appended.push(
      builder.append({
        state: `stato ${i}`,
        eventLog: enc.encode(`eventi ${i}`),
        stats,
        declaredTime: `2026-11-28T1${i}:00:00Z`,
        salt: fixedSalt(i),
      }),
    );
  }
  return { builder, appended, links: appended.map((a) => a.link) };
}

/** Copia profonda di una catena, per poterla manomettere nei test. */
const clone = (links: readonly Link[]): Link[] => JSON.parse(JSON.stringify(links));

test("catena: una catena costruita correttamente è valida", () => {
  const { builder, links } = buildChain(4);
  const report = verifyChain(links);
  assert.equal(report.valid, true, JSON.stringify(report.issues));
  assert.equal(report.length, 4);
  assert.ok(report.head && builder.head && digestEquals(report.head, builder.head));
  assert.equal(links[0]!.prev, null);
  assert.ok(digestEquals(links[1]!.prev!, hashLink(links[0]!)));
});

test("catena: l'ultimo anello è legato al testo finale", () => {
  const { links, appended } = buildChain(3);
  const last = appended[2]!;
  assert.ok(verifyFinalState(links[2]!, "stato 2", last.salt));
  assert.ok(!verifyFinalState(links[2]!, "stato 2 modificato", last.salt));
});

test("catena: modificare un anello rompe il collegamento con il successivo", () => {
  const links = clone(buildChain(3).links);
  links[1]!.stats.inserted += 1;
  const report = verifyChain(links);
  assert.equal(report.valid, false);
  assert.deepEqual(
    report.issues.map((i) => [i.index, i.code]),
    [[2, "prev-mismatch"]],
  );
});

test("catena: anelli scambiati o mancanti", () => {
  const { links } = buildChain(3);
  const swapped = verifyChain([links[0]!, links[2]!, links[1]!]);
  assert.equal(swapped.valid, false);
  assert.ok(swapped.issues.some((i) => i.code === "seq-mismatch"));

  const missing = verifyChain([links[0]!, links[2]!]);
  assert.equal(missing.valid, false);
  assert.ok(missing.issues.some((i) => i.code === "prev-mismatch"));

  assert.equal(verifyChain([]).valid, false);
});

test("catena: forma degli anelli", () => {
  const [first] = buildChain(1).links;
  assert.deepEqual(checkLinkShape(first), []);
  const bad = (patch: Record<string, unknown>) =>
    checkLinkShape({ ...first, ...patch }).map((i) => i.code);

  assert.deepEqual(bad({ prev: first!.state }), ["prev-not-null"]);
  assert.deepEqual(bad({ seq: -1 }), ["seq-invalid", "prev-invalid"]);
  assert.deepEqual(bad({ declaredTime: "2026-11-28 10:00:00" }), ["time-invalid"]);
  assert.deepEqual(bad({ declaredTime: "2026-11-28T10:00:00+01:00" }), ["time-invalid"]);
  assert.deepEqual(bad({ declaredTime: "2026-02-30T10:00:00Z" }), ["time-invalid"]);
  assert.deepEqual(bad({ extra: 1 }), ["link-unknown-fields"]);
  assert.deepEqual(bad({ stats: { ...stats, pasted: 1.5 } }), ["stats-value-invalid"]);
  assert.deepEqual(bad({ stats: { ...stats, keystrokes: 3 } }), ["stats-unknown"]);
  const { activeSeconds: _omitted, ...partial } = stats;
  assert.deepEqual(bad({ stats: partial }), ["stats-missing"]);
});

test("catena: le date che tornano indietro sono un avviso, non un errore", () => {
  const links = clone(buildChain(2).links);
  // Ricostruisce l'anello 1 con una data anteriore e un prev corretto.
  links[1]!.declaredTime = "2026-11-27T00:00:00Z";
  const report = verifyChain(links);
  assert.equal(report.valid, true);
  assert.deepEqual(report.issues.map((i) => [i.severity, i.code]), [["warning", "time-decreasing"]]);
});

test("ChainBuilder: rifiuta date non valide o all'indietro", () => {
  const builder = new ChainBuilder();
  const input = { state: "s", eventLog: new Uint8Array(), stats };
  builder.append({ ...input, declaredTime: "2026-11-28T10:00:00Z" });
  assert.throws(() => builder.append({ ...input, declaredTime: "2026-11-28T09:00:00Z" }), RangeError);
  assert.throws(() => builder.append({ ...input, declaredTime: "ieri" }), TypeError);
  assert.throws(() => builder.append({ ...input, stats: { ...stats, deleted: -1 } }), TypeError);
  assert.equal(builder.length, 1);
});

test("ChainBuilder: senza salt esplicito ne genera uno nuovo per ogni anello", () => {
  const builder = new ChainBuilder();
  const input = { state: "uguale", eventLog: new Uint8Array(), stats, declaredTime: "2026-11-28T10:00:00Z" };
  const a = builder.append(input);
  const b = builder.append(input);
  assert.notDeepEqual(a.salt, b.salt);
  assert.ok(!digestEquals(a.link.state, b.link.state), "stesso stato, impegni diversi");
});

test("ChainBuilder: riprende una catena salvata e la prosegue", () => {
  const { links } = buildChain(2);
  const resumed = ChainBuilder.resume(clone(links));
  assert.equal(resumed.length, 2);
  resumed.append({ state: "stato 2", eventLog: enc.encode("eventi 2"), stats, declaredTime: "2026-11-28T12:00:00Z", salt: fixedSalt(2) });
  assert.deepEqual(resumed.links, buildChain(3).links);
  assert.throws(() => resumed.append({ state: "x", eventLog: new Uint8Array(), stats, declaredTime: "2026-11-28T11:00:00Z" }), RangeError);

  const tampered = clone(links);
  tampered[0]!.stats.inserted += 1;
  assert.throws(() => ChainBuilder.resume(tampered), /catena non valida/);
  assert.equal(ChainBuilder.resume([]).length, 0);
});

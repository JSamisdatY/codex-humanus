/**
 * Genera spec/test-vectors/v0-core.json: vettori di test deterministici per
 * normalizzazione, hash, impegni e catena di processo.
 *
 * Tutti i salt sono fissi e servono SOLO per i test: nella realtà un salt
 * deve essere casuale e usato una sola volta.
 *
 * Uso:  npm run vectors   (dalla cartella packages/core)
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import {
  ChainBuilder,
  DomainTag,
  canonicalize,
  commitState,
  domainDigest,
  eventsDigest,
  normalizeText,
  textDigest,
} from "../src/index.js";
import { utf8 } from "../src/normalize.js";

const OUTPUT = new URL("../../../../spec/test-vectors/v0-core.json", import.meta.url);

/** Salt di prova: 32 byte prevedibili, da non usare mai in produzione. */
const testSalt = (n: number) => bytesToHex(Uint8Array.from({ length: 32 }, (_, i) => (i + n) & 0xff));

const normalization = [
  { name: "testo semplice", input: "Nel mezzo del cammin di nostra vita" },
  { name: "fine riga CRLF", input: "prima riga\r\nseconda riga\r\n" },
  { name: "fine riga CR", input: "prima riga\rseconda riga" },
  { name: "fine righe miste", input: "a\r\nb\rc\nd" },
  { name: "BOM iniziale", input: "﻿testo con BOM" },
  { name: "BOM non iniziale conservato", input: "a﻿b" },
  { name: "decomposto NFD in composto NFC", input: "perché città" },
  { name: "spazi e tabulazioni conservati", input: "  rientro\tcon tab  \n" },
  { name: "testo vuoto", input: "" },
  { name: "caratteri fuori dal piano base", input: "emoji \u{1F58B}\u{FE0F} e lettera gotica \u{10330}" },
].map(({ name, input }) => {
  const normalized = normalizeText(input);
  return {
    name,
    input,
    normalized,
    normalizedUtf8Hex: bytesToHex(utf8(normalized)),
    textDigest: textDigest(input),
  };
});

const domainSeparation = Object.values(DomainTag).map((tag) => ({
  tag,
  dataUtf8: "dati di prova",
  digest: domainDigest(tag, utf8("dati di prova")),
}));

const commitments = [
  { state: "Prima bozza.", salt: testSalt(0) },
  { state: "Prima bozza.", salt: testSalt(1) },
  { state: "Prima bozza.\r\n", salt: testSalt(0) },
  { state: "", salt: testSalt(2) },
].map(({ state, salt }) => ({
  state,
  saltHex: salt,
  commitment: commitState(state, hexToBytes(salt)),
}));

const jcs = [
  { name: "ordinamento delle chiavi", value: { b: 1, a: 2, A: 3, "€": 4, "é": 5 } },
  { name: "oggetti annidati", value: { z: { y: [3, 2, 1], x: null }, a: [true, false] } },
  { name: "numeri", value: [0, -0, 1, -1, 0.1, 1e21, 1e-7, 123456789.123, 2 ** 53 - 1] },
  { name: "stringhe con escape", value: ["virgolette \" e barra \\", "a capo\n", "controllo \u000f", "€ e accenti àèì"] },
].map(({ name, value }) => ({ name, value, canonical: canonicalize(value) }));

const chainStates = [
  "Il titolo",
  "Il titolo\n\nUna prima frase.",
  "Il titolo provvisorio\n\nUna prima frase, riscritta.\n\nUn secondo paragrafo.",
];
const builder = new ChainBuilder();
const chainSteps = chainStates.map((state, i) => {
  const eventLog = `registro eventi di prova ${i}`;
  const appended = builder.append({
    state,
    eventLog: utf8(eventLog),
    stats: { inserted: 10 * (i + 1), deleted: 2 * i, moved: i === 2 ? 1 : 0, pasted: 0, activeSeconds: 60 * (i + 1) },
    declaredTime: `2026-11-28T1${i}:00:00Z`,
    salt: hexToBytes(testSalt(10 + i)),
  });
  return {
    state,
    saltHex: bytesToHex(appended.salt),
    eventLogUtf8: eventLog,
    eventsDigest: eventsDigest(utf8(eventLog)),
    link: appended.link,
    canonicalLink: canonicalize(appended.link),
    linkHash: appended.hash,
  };
});

const vectors = {
  description:
    "Vettori di test del protocollo Human-Origin, versione 0 (bozza). Generati da packages/core/scripts/generate-vectors.ts. " +
    "I salt sono fissi e valgono solo per i test: in uso reale un salt deve essere casuale e usato una sola volta.",
  specVersion: "0.1",
  sections: {
    normalization: "§4",
    domainSeparation: "§5.3",
    commitments: "§6",
    jcs: "§7.2 (RFC 8785)",
    chain: "§7",
  },
  normalization,
  domainSeparation,
  commitments,
  jcs,
  chain: { steps: chainSteps, head: builder.head },
};

const path = fileURLToPath(OUTPUT);
mkdirSync(dirname(path), { recursive: true });
writeFileSync(path, JSON.stringify(vectors, null, 2) + "\n");
console.log(`Scritto ${path}`);

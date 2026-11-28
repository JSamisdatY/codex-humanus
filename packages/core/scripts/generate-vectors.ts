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
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import {
  DomainTag,
  generateAuthorKeys,
  issueCertificate,
  keyIdFromPublicKeys,
  proofMessage,
  canonicalize,
  commitState,
  domainDigest,
  eventsDigest,
  normalizeText,
  textDigest,
} from "../src/index.js";
import { utf8 } from "../src/normalize.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { TEST_CREATED, TEST_FINAL_TEXT, TEST_SEEDS, buildTestChain, testCertificateInput } from "../test/fixtures.js";

const OUTPUT_DIR = new URL("../../../../spec/test-vectors/", import.meta.url);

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

const { builder, steps } = buildTestChain();
const chainSteps = steps.map((step) => ({
  state: step.state,
  saltHex: bytesToHex(step.salt),
  eventLogUtf8: step.eventLog,
  eventsDigest: eventsDigest(utf8(step.eventLog)),
  link: step.link,
  canonicalLink: canonicalize(step.link),
  linkHash: step.hash,
}));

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

// --- Certificato e firme (§12, §13) ---

const keys = generateAuthorKeys(TEST_SEEDS);
const input = testCertificateInput();
const certificate = issueCertificate(input, keys, { created: TEST_CREATED, deterministic: true });
const { proof: proofs, ...document } = certificate;

const certificateVectors = {
  description:
    "Vettori di test del certificato Human-Origin, versione 0 (bozza). Generati da packages/core/scripts/generate-vectors.ts. " +
    "I semi delle chiavi sono fissi e valgono solo per i test. Le firme SLH-DSA usano la variante deterministica di FIPS 205.",
  specVersion: "0.1",
  sections: { keys: "§13.1", certificate: "§12", proofs: "§13.2", verification: "§14" },
  keys: {
    ed25519SeedHex: bytesToHex(TEST_SEEDS.ed25519),
    slhDsaSeedHex: bytesToHex(TEST_SEEDS.slhDsa),
    publicKeys: keys.publicKeys,
    canonicalPublicKeys: canonicalize(keys.publicKeys),
    keyId: keyIdFromPublicKeys(keys.publicKeys),
    issuerId: keys.issuerId,
  },
  finalText: TEST_FINAL_TEXT,
  chain: buildTestChain().builder.links,
  proofs: proofs.map((proof) => {
    const { proofValue: _value, ...config } = proof;
    const message = proofMessage(document, config);
    return {
      cryptosuite: proof.cryptosuite,
      messageLength: message.length,
      messageSha256: bytesToHex(sha256(message)),
      signatureLength: fromMultibaseLength(proof.proofValue),
    };
  }),
  certificate,
  expectedVerification: {
    withTextAndChain: {
      format: "ok",
      signatures: "ok",
      text: "ok",
      chain: "ok",
      finalState: "ok",
      anchors: "failed",
      anchorDistribution: "not-checked",
      witnesses: "not-supported",
      verifiedLevel: null,
    },
  },
};

function fromMultibaseLength(value: string): number {
  return Math.floor(((value.length - 1) * 6) / 8);
}

const outputs: [string, unknown][] = [
  ["v0-core.json", vectors],
  ["v0-certificate.json", certificateVectors],
];
mkdirSync(fileURLToPath(OUTPUT_DIR), { recursive: true });
for (const [name, data] of outputs) {
  const path = fileURLToPath(new URL(name, OUTPUT_DIR));
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
  console.log(`Scritto ${path}`);
}

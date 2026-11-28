/**
 * Controlla che la libreria riproduca esattamente i vettori pubblicati in
 * spec/test-vectors/v0-core.json. Se questo test fallisce, o la libreria ha
 * cambiato comportamento o i vettori vanno rigenerati (npm run vectors) e la
 * modifica va motivata nella specifica.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  canonicalize,
  fromMultibase,
  generateAuthorKeys,
  issueCertificate,
  keyIdFromPublicKeys,
  proofMessage,
  verifyCertificate,
  type Certificate,
  commitState,
  domainDigest,
  eventsDigest,
  hashLink,
  normalizeText,
  textDigest,
  verifyChain,
  verifyFinalState,
  type DomainTag,
  type Link,
} from "../src/index.js";

const vectors = JSON.parse(
  readFileSync(new URL("../../../../spec/test-vectors/v0-core.json", import.meta.url), "utf8"),
);
const enc = new TextEncoder();

test("vettori: normalizzazione e hash del testo", () => {
  for (const v of vectors.normalization) {
    assert.equal(normalizeText(v.input), v.normalized, v.name);
    assert.equal(bytesToHex(enc.encode(v.normalized)), v.normalizedUtf8Hex, v.name);
    assert.deepEqual(textDigest(v.input), v.textDigest, v.name);
  }
});

test("vettori: separazione dei domini", () => {
  for (const v of vectors.domainSeparation) {
    assert.deepEqual(domainDigest(v.tag as DomainTag, enc.encode(v.dataUtf8)), v.digest, v.tag);
  }
});

test("vettori: impegni", () => {
  for (const v of vectors.commitments) {
    assert.deepEqual(commitState(v.state, hexToBytes(v.saltHex)), v.commitment);
  }
});

test("vettori: JCS", () => {
  for (const v of vectors.jcs) {
    assert.equal(canonicalize(v.value), v.canonical, v.name);
  }
});

test("vettori: catena di processo", () => {
  const links: Link[] = vectors.chain.steps.map((s: { link: Link }) => s.link);
  for (const step of vectors.chain.steps) {
    assert.deepEqual(commitState(step.state, hexToBytes(step.saltHex)), step.link.state);
    assert.deepEqual(eventsDigest(enc.encode(step.eventLogUtf8)), step.eventsDigest);
    assert.deepEqual(step.link.events, step.eventsDigest);
    assert.equal(canonicalize(step.link), step.canonicalLink);
    assert.deepEqual(hashLink(step.link), step.linkHash);
  }
  const report = verifyChain(links);
  assert.equal(report.valid, true, JSON.stringify(report.issues));
  assert.deepEqual(report.head, vectors.chain.head);
  const last = vectors.chain.steps.at(-1);
  assert.ok(verifyFinalState(last.link, last.state, hexToBytes(last.saltHex)));
});

const certVectors = JSON.parse(
  readFileSync(new URL("../../../../spec/test-vectors/v0-certificate.json", import.meta.url), "utf8"),
);

test("vettori: chiavi e identificativo", () => {
  const keys = generateAuthorKeys({
    ed25519: hexToBytes(certVectors.keys.ed25519SeedHex),
    slhDsa: hexToBytes(certVectors.keys.slhDsaSeedHex),
  });
  assert.deepEqual(keys.publicKeys, certVectors.keys.publicKeys);
  assert.equal(canonicalize(keys.publicKeys), certVectors.keys.canonicalPublicKeys);
  assert.equal(keyIdFromPublicKeys(keys.publicKeys), certVectors.keys.keyId);
  assert.equal(keys.issuerId, certVectors.keys.issuerId);
});

test("vettori: messaggi firmati e certificato", () => {
  const { proof: proofs, ...document } = certVectors.certificate as Certificate;
  for (const expected of certVectors.proofs) {
    const proof = proofs.find((p) => p.cryptosuite === expected.cryptosuite)!;
    const { proofValue, ...config } = proof;
    const message = proofMessage(document, config);
    assert.equal(message.length, expected.messageLength);
    assert.equal(bytesToHex(sha256(message)), expected.messageSha256);
    assert.equal(fromMultibase(proofValue).length, expected.signatureLength);
  }
  const report = verifyCertificate(certVectors.certificate, {
    text: certVectors.finalText,
    chain: certVectors.chain,
  });
  const { verifiedLevel, ...expectedSteps } = certVectors.expectedVerification.withTextAndChain;
  assert.deepEqual(
    Object.fromEntries(Object.entries(report.steps).map(([k, v]) => [k, v.status])),
    expectedSteps,
  );
  assert.equal(report.verifiedLevel, verifiedLevel);
});

test("vettori: la firma deterministica riproduce esattamente il certificato", () => {
  const keys = generateAuthorKeys({
    ed25519: hexToBytes(certVectors.keys.ed25519SeedHex),
    slhDsa: hexToBytes(certVectors.keys.slhDsaSeedHex),
  });
  const { proof: _proof, issuer, ...rest } = certVectors.certificate as Certificate;
  const subject = rest.credentialSubject;
  const reissued = issueCertificate(
    {
      ...(issuer.name !== undefined ? { issuerName: issuer.name } : {}),
      validFrom: rest.validFrom,
      ...subject,
    },
    keys,
    { created: certVectors.certificate.proof[0].created, deterministic: true },
  );
  assert.deepEqual(reissued, certVectors.certificate);
});

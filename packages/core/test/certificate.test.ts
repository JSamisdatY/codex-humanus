import { test, before } from "node:test";
import assert from "node:assert/strict";
import {
  Cryptosuite,
  buildUnsignedCertificate,
  checkCertificateShape,
  fromMultibase,
  generateAuthorKeys,
  issueCertificate,
  toMultibase,
  verifyCertificate,
  type AuthorKeys,
  type Certificate,
} from "../src/index.js";
import {
  TEST_CREATED,
  TEST_FINAL_TEXT,
  TEST_SEEDS,
  buildTestChain,
  testBytes,
  testCertificateInput,
} from "./fixtures.js";

let keys: AuthorKeys;
let cert: Certificate;
let links: unknown[];

/** Copia profonda, per manomettere il certificato nei test. */
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

before(() => {
  keys = generateAuthorKeys(TEST_SEEDS);
  cert = issueCertificate(testCertificateInput(), keys, { created: TEST_CREATED, deterministic: true });
  links = clone([...buildTestChain().builder.links]);
});

test("multibase: coincide con base64url di Node e rifiuta codifiche non canoniche", () => {
  for (let n = 0; n <= 40; n++) {
    const bytes = testBytes(n, n * 7);
    const encoded = toMultibase(bytes);
    assert.equal(encoded, "u" + Buffer.from(bytes).toString("base64url"));
    assert.deepEqual(fromMultibase(encoded), bytes);
  }
  assert.throws(() => fromMultibase("AQID"), TypeError, "manca il prefisso u");
  assert.throws(() => fromMultibase("uAQ=="), TypeError, "padding non ammesso");
  assert.throws(() => fromMultibase("uA+/"), TypeError, "alfabeto base64 standard non ammesso");
  assert.throws(() => fromMultibase("uAR"), TypeError, "bit finali non nulli");
  assert.throws(() => fromMultibase("uA"), TypeError, "lunghezza impossibile");
});

test("chiavi: deterministiche dai semi, identificativo derivato dalle chiavi pubbliche", () => {
  const again = generateAuthorKeys(TEST_SEEDS);
  assert.deepEqual(again.publicKeys, keys.publicKeys);
  assert.match(keys.issuerId, /^urn:human-origin:key:[0-9a-f]{64}$/);
  const other = generateAuthorKeys({ ...TEST_SEEDS, slhDsa: testBytes(48, 1) });
  assert.notEqual(other.issuerId, keys.issuerId, "cambiare una sola chiave cambia l'identificativo");
  assert.throws(() => generateAuthorKeys({ ...TEST_SEEDS, ed25519: testBytes(31, 0) }), TypeError);
});

test("certificato: forma e prove", () => {
  assert.deepEqual(checkCertificateShape(cert), []);
  assert.equal(cert.proof.length, 2);
  assert.deepEqual(cert.proof.map((p) => p.cryptosuite).sort(), Object.values(Cryptosuite).sort());
  for (const p of cert.proof) assert.ok(p.verificationMethod.startsWith(keys.issuerId + "#"));
});

test("verifica: certificato integro con testo e catena", () => {
  const report = verifyCertificate(cert, { text: TEST_FINAL_TEXT, chain: links });
  const statuses = Object.fromEntries(Object.entries(report.steps).map(([k, v]) => [k, v.status]));
  assert.deepEqual(statuses, {
    format: "ok",
    signatures: "ok",
    text: "ok",
    chain: "ok",
    finalState: "ok",
    anchors: "failed",
    anchorDistribution: "not-checked",
    witnesses: "not-supported",
  });
  // Senza ancoraggi non si raggiunge nemmeno L0 (§11): il livello resta null.
  assert.equal(report.verifiedLevel, null);
  assert.equal(report.claimedLevel, "L1");
  assert.ok(report.unmetForClaimedLevel.some((u) => u.startsWith("anchors:")));
  assert.equal(report.identity, "not-verified");
  assert.equal(report.declared.issuerName, "Autrice di prova");
});

test("verifica: senza testo né catena i passi relativi risultano non eseguiti", () => {
  const report = verifyCertificate(cert);
  assert.equal(report.steps.signatures.status, "ok");
  assert.equal(report.steps.text.status, "not-checked");
  assert.equal(report.steps.chain.status, "not-checked");
  assert.equal(report.steps.finalState.status, "not-checked");
});

test("verifica: il rapporto non contiene verdetti sull'umanità né punteggi", () => {
  const text = JSON.stringify(verifyCertificate(cert, { text: "altro", chain: links }));
  assert.doesNotMatch(text, /non umano|not human|probabil|score|punteggio|generato da/i);
});

test("verifica: qualsiasi modifica al contenuto invalida entrambe le firme", () => {
  const tampered = clone(cert);
  tampered.credentialSubject.declaration += " ";
  const report = verifyCertificate(tampered);
  assert.equal(report.steps.signatures.status, "failed");
  assert.equal(report.steps.signatures.issues.filter((i) => i.code === "signature-invalid").length, 2);
});

test("verifica: ogni firma è controllata separatamente", () => {
  for (const suite of Object.values(Cryptosuite)) {
    const tampered = clone(cert);
    const proof = tampered.proof.find((p) => p.cryptosuite === suite)!;
    const sig = fromMultibase(proof.proofValue);
    sig[0] = sig[0]! ^ 1;
    proof.proofValue = toMultibase(sig);
    const issues = verifyCertificate(tampered).steps.signatures.issues;
    assert.deepEqual(issues.map((i) => i.message), [`firma ${suite} non valida`]);
  }
});

test("verifica: una firma rinnovata (data diversa) non vale per l'altra configurazione", () => {
  const tampered = clone(cert);
  tampered.proof[0]!.created = "2030-01-01T00:00:00Z";
  assert.equal(verifyCertificate(tampered).steps.signatures.status, "failed");
});

test("verifica: servono entrambe le prove", () => {
  const tampered = clone(cert);
  tampered.proof = tampered.proof.filter((p) => p.cryptosuite === Cryptosuite.ed25519);
  const report = verifyCertificate(tampered);
  assert.equal(report.steps.format.status, "failed");
  assert.ok(report.steps.format.issues.some((i) => i.code === "proof-suite-count"));
  assert.equal(report.steps.signatures.status, "not-checked");
});

test("verifica: chiavi sostituite o identificativo falso", () => {
  const other = generateAuthorKeys({ ed25519: testBytes(32, 5), slhDsa: TEST_SEEDS.slhDsa });
  const swappedKeys = clone(cert);
  swappedKeys.issuer.publicKeys = other.publicKeys;
  const r1 = verifyCertificate(swappedKeys).steps.signatures;
  assert.equal(r1.status, "failed");
  assert.ok(r1.issues.some((i) => i.code === "issuer-id-mismatch"));

  const fakeId = clone(cert);
  fakeId.issuer.id = other.issuerId;
  for (const p of fakeId.proof) p.verificationMethod = p.verificationMethod.replace(keys.issuerId, other.issuerId);
  assert.ok(verifyCertificate(fakeId).steps.signatures.issues.some((i) => i.code === "issuer-id-mismatch"));
});

test("verifica: testo diverso", () => {
  const report = verifyCertificate(cert, { text: TEST_FINAL_TEXT + ".", chain: links });
  assert.equal(report.steps.text.status, "failed");
  assert.equal(report.steps.finalState.status, "failed");
  const equivalent = verifyCertificate(cert, { text: TEST_FINAL_TEXT.replace(/\n/g, "\r\n") });
  assert.equal(equivalent.steps.text.status, "ok", "conta il testo normalizzato");
});

test("verifica: catena manomessa, troncata o di un'altra opera", () => {
  const tampered = clone(links) as { stats: { inserted: number } }[];
  tampered[1]!.stats.inserted += 1;
  assert.equal(verifyCertificate(cert, { chain: tampered }).steps.chain.status, "failed");

  const truncated = verifyCertificate(cert, { text: TEST_FINAL_TEXT, chain: links.slice(0, 2) });
  assert.equal(truncated.steps.chain.status, "failed");
  assert.ok(truncated.steps.chain.issues.some((i) => i.code === "chain-head-mismatch"));
  assert.equal(truncated.steps.finalState.status, "not-checked");
});

test("verifica: opera inedita senza hash del testo, legame tramite il salt finale", () => {
  const unpublished = issueCertificate(testCertificateInput({ withText: false }), keys, {
    created: TEST_CREATED,
    deterministic: true,
  });
  const report = verifyCertificate(unpublished, { text: TEST_FINAL_TEXT, chain: links });
  assert.equal(report.steps.signatures.status, "ok");
  assert.equal(report.steps.text.status, "not-checked");
  assert.equal(report.steps.finalState.status, "ok");
});

test("verifica: un ancoraggio RFC 3161 risulta non ancora supportato e non basta per L0", () => {
  const input = testCertificateInput();
  input.process.anchors = [{ seq: 2, link: input.process.chainHead, method: "rfc3161", proof: "uAA" }];
  const withAnchor = issueCertificate(input, keys, { created: TEST_CREATED, deterministic: true });
  const report = verifyCertificate(withAnchor, { text: TEST_FINAL_TEXT, chain: links });
  assert.equal(report.anchors[0]!.status, "not-supported");
  assert.equal(report.steps.anchors.status, "failed", "manca un ancoraggio OpenTimestamps dell'anello finale");
  assert.equal(report.verifiedLevel, null);
});

test("verifica: la variante con casualità produce firme diverse ma valide", () => {
  const randomized = issueCertificate(testCertificateInput(), keys, { created: TEST_CREATED });
  const slh = (c: Certificate) => c.proof.find((p) => p.cryptosuite === Cryptosuite.slhDsa)!.proofValue;
  assert.notEqual(slh(randomized), slh(cert));
  assert.equal(verifyCertificate(randomized).steps.signatures.status, "ok");
});

test("forma: errori e avvisi", () => {
  const codes = (value: unknown) => checkCertificateShape(value).map((i) => `${i.severity}:${i.code}`);
  const mutate = (fn: (c: Record<string, any>) => void) => {
    const c = clone(cert) as Record<string, any>;
    fn(c);
    return codes(c);
  };
  assert.deepEqual(mutate((c) => (c.extra = 1)), ["warning:unknown-field"]);
  assert.deepEqual(mutate((c) => (c.specVersion = "0.2")), ["error:spec-version-unsupported"]);
  assert.deepEqual(mutate((c) => (c["@context"] = ["https://www.w3.org/ns/credentials/v2"])), ["error:context-invalid"]);
  assert.deepEqual(mutate((c) => (c.credentialSubject.modes = [])), ["error:modes-invalid"]);
  assert.deepEqual(mutate((c) => (c.credentialSubject.modes = ["keyboard", "keyboard"])), ["error:modes-duplicate"]);
  assert.deepEqual(mutate((c) => (c.credentialSubject.modes = ["telepatia"])), ["error:mode-unknown"]);
  assert.deepEqual(mutate((c) => (c.credentialSubject.claimedLevel = "L4")), ["error:level-invalid"]);
  assert.deepEqual(mutate((c) => (c.credentialSubject.declaration = " ")), ["error:declaration-invalid"]);
  assert.deepEqual(mutate((c) => (c.credentialSubject.process.finalStateSalt = "uAQID")), ["error:salt-invalid"]);
  assert.deepEqual(mutate((c) => (c.credentialSubject.tools[0].extent = "tutto")), ["error:tool-extent-invalid"]);
  assert.deepEqual(mutate((c) => (c.credentialSubject.profile.raw = [1, 2])), ["error:profile-value-invalid"]);
  assert.deepEqual(mutate((c) => delete c.proof), ["error:proof-missing"]);
  assert.deepEqual(codes(null), ["error:not-object"]);
});

test("emissione: rifiuta dati non validi prima di firmare", () => {
  const input = testCertificateInput();
  assert.throws(
    () => buildUnsignedCertificate({ ...input, modes: [] }, keys),
    /modes deve essere un elenco non vuoto/,
  );
  assert.throws(() => issueCertificate(input, keys, { created: "oggi" }), TypeError);
});

test("firme: la prova Ed25519 è valida anche per un'implementazione indipendente (node:crypto)", async () => {
  const { createPublicKey, verify } = await import("node:crypto");
  const { proofMessage, domainInput, DomainTag } = await import("../src/index.js");
  const proof = cert.proof.find((p) => p.cryptosuite === Cryptosuite.ed25519)!;
  const { proof: _all, ...document } = cert;
  const { proofValue, ...config } = proof;
  const message = domainInput(DomainTag.proof, proofMessage(document, config));
  const publicKey = createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: keys.publicKeys.ed25519.slice(1) },
    format: "jwk",
  });
  assert.equal(verify(null, message, publicKey, fromMultibase(proofValue)), true);
  message[message.length - 1] = message[message.length - 1]! ^ 1;
  assert.equal(verify(null, message, publicKey, fromMultibase(proofValue)), false);
});

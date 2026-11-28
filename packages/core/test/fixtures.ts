/** Dati di prova condivisi tra test e generatore dei vettori. */

import { ChainBuilder, describeProcess, textDigest, type CertificateInput, type KeySeeds } from "../src/index.js";

const enc = new TextEncoder();

/** Byte prevedibili: da usare SOLO nei test. */
export const testBytes = (length: number, offset: number) =>
  Uint8Array.from({ length }, (_, i) => (i + offset) & 0xff);

export const TEST_SEEDS: KeySeeds = { ed25519: testBytes(32, 100), slhDsa: testBytes(48, 200) };

export const TEST_STATES = [
  "Il titolo",
  "Il titolo\n\nUna prima frase.",
  "Il titolo provvisorio\n\nUna prima frase, riscritta.\n\nUn secondo paragrafo.",
];

export const TEST_FINAL_TEXT = TEST_STATES.at(-1)!;

/** Costruisce la catena di prova, con salt e date fissi. */
export function buildTestChain() {
  const builder = new ChainBuilder();
  const steps = TEST_STATES.map((state, i) => {
    const eventLog = `registro eventi di prova ${i}`;
    const appended = builder.append({
      state,
      eventLog: enc.encode(eventLog),
      stats: { inserted: 10 * (i + 1), deleted: 2 * i, moved: i === 2 ? 1 : 0, pasted: 0, activeSeconds: 60 * (i + 1) },
      declaredTime: `2026-11-28T1${i}:00:00Z`,
      salt: testBytes(32, 10 + i),
    });
    return { state, eventLog, ...appended };
  });
  return { builder, steps };
}

/** Dati del certificato di prova, costruiti sulla catena di prova. */
export function testCertificateInput(options: { withText?: boolean; withFinalSalt?: boolean } = {}): CertificateInput {
  const { builder, steps } = buildTestChain();
  const finalSalt = steps.at(-1)!.salt;
  return {
    issuerName: "Autrice di prova",
    validFrom: "2026-11-28T18:00:00Z",
    work: {
      title: "Testo di prova",
      language: "it",
      isbn: null,
      ...(options.withText === false ? {} : { text: textDigest(TEST_FINAL_TEXT) }),
      length: { characters: [...TEST_FINAL_TEXT].length },
    },
    process: describeProcess(builder.links, options.withFinalSalt === false ? undefined : finalSalt),
    profile: { activeHours: 0, sessions: 1, links: 3, pastedShare: 0 },
    modes: ["keyboard"],
    tools: [{ category: "spellcheck", name: "correttore dell'editor", purpose: "refusi", extent: "suggestions" }],
    claimedLevel: "L1",
    declaration:
      "Dichiaro sotto la mia responsabilità che il processo documentato corrisponde al mio lavoro di scrittura e che gli strumenti di supporto usati sono quelli elencati.",
  };
}

export const TEST_CREATED = "2026-11-28T18:00:00Z";

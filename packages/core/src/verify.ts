/**
 * Verifica di un Certificato di Genesi (specifica, §14).
 *
 * Il risultato è un rapporto, non un verdetto: per ogni passo indica se il
 * controllo è stato eseguito e con quale esito, e calcola il livello di
 * garanzia effettivamente verificato. Il rapporto non contiene mai giudizi
 * sull'umanità dell'autore né punteggi.
 */

import { digestEquals } from "./digest.js";
import { fromMultibase } from "./encoding.js";
import { decodePublicKeys, issuerIdFromPublicKeys } from "./keys.js";
import { Cryptosuite, VERIFICATION_FRAGMENT, verifyProofSignature, type Proof } from "./proof.js";
import { textDigest } from "./text.js";
import { verifyChain, verifyFinalState, type Link } from "./chain.js";
import { checkDistribution, verifyAnchors, type AnchorResult } from "./anchors.js";
import type { BlockHeaderSource } from "./bitcoin.js";
import {
  checkCertificateShape,
  type Certificate,
  type CertificateIssue,
  type Level,
} from "./certificate.js";

/** Esito di un passo di verifica (§14). */
export type StepStatus = "ok" | "failed" | "not-checked" | "not-supported";

export interface StepResult {
  status: StepStatus;
  /** Spiegazione leggibile dell'esito. */
  note: string;
  issues: CertificateIssue[];
}

/** I passi della verifica, nell'ordine del §14. */
export const STEPS = [
  "format",
  "signatures",
  "text",
  "chain",
  "finalState",
  "anchors",
  "anchorDistribution",
  "witnesses",
] as const;
export type StepName = (typeof STEPS)[number];

export interface VerificationReport {
  specVersion: string;
  steps: Record<StepName, StepResult>;
  claimedLevel: Level | null;
  /** Il livello più alto i cui requisiti sono tutti soddisfatti, o null. */
  verifiedLevel: Level | null;
  /** Esito di ogni ancoraggio, con le date attestate (§14: date provate dagli ancoraggi). */
  anchors: AnchorResult[];
  /** Requisiti non soddisfatti per raggiungere il livello dichiarato. */
  unmetForClaimedLevel: string[];
  /**
   * L'identità dell'autore non è verificata da questa versione: il
   * certificato dimostra solo il possesso delle chiavi (§13.3).
   */
  identity: "not-verified";
  /** Dati dichiarati, da mostrare così come sono (§14). */
  declared: {
    issuerId: string | null;
    issuerName: string | null;
    validFrom: string | null;
    profile: unknown;
    modes: unknown;
    tools: unknown;
    declaration: unknown;
  };
}

/** Dati facoltativi che chi verifica può fornire. */
export interface VerifyOptions {
  /** Il testo dell'opera, se disponibile. */
  text?: string;
  /** La catena di processo, se l'autore l'ha rivelata. */
  chain?: readonly unknown[];
  /**
   * Intestazioni dei blocchi Bitcoin per altezza, da una fonte di cui chi
   * verifica si fida (§8.5). Senza intestazioni gli ancoraggi non sono verificabili.
   */
  bitcoinHeaders?: BlockHeaderSource;
}

const step = (status: StepStatus, note: string, issues: CertificateIssue[] = []): StepResult => ({
  status,
  note,
  issues,
});

/** Verifica un certificato e restituisce il rapporto. Non lancia errori sul contenuto. */
export function verifyCertificate(value: unknown, options: VerifyOptions = {}): VerificationReport {
  const shapeIssues = checkCertificateShape(value);
  const formatOk = !shapeIssues.some((i) => i.severity === "error");
  const steps = {} as Record<StepName, StepResult>;

  steps.format = formatOk
    ? step("ok", "il certificato rispetta la forma prevista dalla specifica", shapeIssues)
    : step("failed", "il certificato non rispetta la forma prevista dalla specifica", shapeIssues);

  const cert = formatOk ? (value as Certificate) : null;

  // 2. Firme dell'autore
  steps.signatures = cert
    ? verifySignatures(cert)
    : step("not-checked", "le firme non sono verificabili perché il formato non è valido");

  // 3. Testo
  if (!cert || options.text === undefined) {
    steps.text = step("not-checked", "il testo dell'opera non è stato fornito");
  } else if (!cert.credentialSubject.work.text) {
    steps.text = step("not-checked", "il certificato non contiene l'hash del testo (opera inedita, §12.5)");
  } else {
    steps.text = digestEquals(textDigest(options.text), cert.credentialSubject.work.text)
      ? step("ok", "il testo fornito corrisponde all'hash registrato nel certificato")
      : step("failed", "il testo fornito non corrisponde all'hash registrato nel certificato", [
          issue("credentialSubject.work.text", "text-mismatch", "hash del testo diverso"),
        ]);
  }

  // 4. Catena
  let lastLink: Link | null = null;
  if (!cert || options.chain === undefined) {
    steps.chain = step("not-checked", "la catena di processo non è stata fornita");
  } else {
    const report = verifyChain(options.chain);
    const issues: CertificateIssue[] = report.issues.map((i) => ({
      severity: i.severity,
      path: i.index === null ? "chain" : `chain[${i.index}]`,
      code: i.code,
      message: i.message,
    }));
    const { chainHead, chainLength } = cert.credentialSubject.process;
    if (report.valid && report.head && !digestEquals(report.head, chainHead)) {
      issues.push(issue("credentialSubject.process.chainHead", "chain-head-mismatch", "l'ultimo anello non corrisponde a chainHead"));
    }
    if (report.valid && report.length !== chainLength) {
      issues.push(issue("credentialSubject.process.chainLength", "chain-length-mismatch", `la catena ha ${report.length} anelli, il certificato ne dichiara ${chainLength}`));
    }
    const ok = report.valid && !issues.some((i) => i.severity === "error");
    steps.chain = ok
      ? step("ok", "la catena è coerente e corrisponde al certificato", issues)
      : step("failed", "la catena non è coerente o non corrisponde al certificato", issues);
    if (ok) lastLink = options.chain.at(-1) as Link;
  }

  // 4 (seconda parte). Legame tra ultimo anello e testo
  const saltValue = cert?.credentialSubject.process.finalStateSalt;
  if (!lastLink) {
    steps.finalState = step("not-checked", "serve una catena verificata");
  } else if (options.text === undefined) {
    steps.finalState = step("not-checked", "serve il testo dell'opera");
  } else if (saltValue === undefined) {
    steps.finalState = step("not-checked", "il certificato non contiene il salt finale (§7.5)");
  } else {
    steps.finalState = verifyFinalState(lastLink, options.text, fromMultibase(saltValue))
      ? step("ok", "l'ultimo anello della catena impegna esattamente il testo fornito")
      : step("failed", "l'ultimo anello della catena non corrisponde al testo fornito", [
          issue("credentialSubject.process.finalStateSalt", "final-state-mismatch", "impegno finale diverso"),
        ]);
  }

  // 5. Ancoraggi
  const anchors = cert?.credentialSubject.process.anchors ?? [];
  const anchorResults = cert ? verifyAnchors(anchors, options.bitcoinHeaders ?? {}) : [];
  const anchorIssues: CertificateIssue[] = anchorResults
    .filter((r) => r.status !== "ok")
    .map((r) => ({
      severity: r.status === "failed" ? "error" : "warning",
      path: `credentialSubject.process.anchors[${r.index}]`,
      code: `anchor-${r.status}`,
      message: r.note,
    }));
  if (!cert) {
    steps.anchors = step("not-checked", "formato non valido");
  } else if (anchors.length === 0) {
    steps.anchors = step("failed", "il certificato non contiene ancoraggi temporali (§8.3)", [
      issue("credentialSubject.process.anchors", "anchors-missing", "nessun ancoraggio"),
    ]);
  } else if (anchorResults.some((r) => r.status === "failed")) {
    steps.anchors = step("failed", "una o più prove di ancoraggio non sono valide", anchorIssues);
  } else {
    const { chainHead, chainLength } = cert.credentialSubject.process;
    const finals = anchorResults.filter(
      (r) => r.seq === chainLength - 1 && r.method === "opentimestamps" && digestEquals(anchors[r.index]!.link, chainHead),
    );
    if (finals.some((r) => r.status === "ok")) {
      steps.anchors = step("ok", "le prove di ancoraggio sono valide e l'anello finale è ancorato", anchorIssues);
    } else if (finals.some((r) => r.status === "not-checked")) {
      steps.anchors = step("not-checked", "servono le intestazioni dei blocchi Bitcoin per verificare l'ancoraggio finale", anchorIssues);
    } else {
      steps.anchors = step("failed", "manca un ancoraggio OpenTimestamps dell'anello finale (§8.3)", [
        ...anchorIssues,
        issue("credentialSubject.process.anchors", "final-anchor-missing", "anello finale non ancorato"),
      ]);
    }
  }

  // 6. Distribuzione temporale
  if (steps.anchors.status !== "ok") {
    steps.anchorDistribution = step("not-checked", "servono ancoraggi verificati");
  } else if (!lastLink || !options.chain) {
    steps.anchorDistribution = step("not-checked", "serve la catena di processo verificata");
  } else {
    const result = checkDistribution(options.chain as Link[], anchors, anchorResults);
    const issues: CertificateIssue[] = [
      ...result.problems.map((m) => issue("credentialSubject.process.anchors", "distribution", m)),
      ...result.warnings.map((m) => ({ severity: "warning" as const, path: "chain", code: "declared-time-after-anchor", message: m })),
    ];
    steps.anchorDistribution = result.ok
      ? step("ok", `ogni giorno di attività (${result.days.length}) è coperto da un ancoraggio entro 48 ore`, issues)
      : step("failed", "gli ancoraggi non coprono tutti i giorni di attività (§8.2)", issues);
  }

  // 7. Testimoni
  steps.witnesses = step("not-supported", "questa versione del verificatore non gestisce ancora le controfirme (§13.4)");

  // 8. Livello verificato
  const requirements: Record<Level, StepName[]> = {
    L0: ["format", "signatures", "anchors"],
    L1: ["format", "signatures", "anchors", "chain", "finalState"],
    L2: ["format", "signatures", "anchors", "chain", "finalState", "anchorDistribution"],
    L3: ["format", "signatures", "anchors", "chain", "finalState", "anchorDistribution", "witnesses"],
  };
  const satisfied = (level: Level) => requirements[level].every((s) => steps[s].status === "ok");
  const verifiedLevel = (["L3", "L2", "L1", "L0"] as const).find(satisfied) ?? null;
  const claimedLevel = cert?.credentialSubject.claimedLevel ?? null;
  const unmetForClaimedLevel = claimedLevel
    ? requirements[claimedLevel].filter((s) => steps[s].status !== "ok").map((s) => `${s}: ${steps[s].note}`)
    : [];

  const raw = isRecord(value) ? value : {};
  const issuer = isRecord(raw.issuer) ? raw.issuer : {};
  const subject = isRecord(raw.credentialSubject) ? raw.credentialSubject : {};
  return {
    specVersion: "0.1",
    steps,
    claimedLevel,
    verifiedLevel,
    unmetForClaimedLevel,
    anchors: anchorResults,
    identity: "not-verified",
    declared: {
      issuerId: typeof issuer.id === "string" ? issuer.id : null,
      issuerName: typeof issuer.name === "string" ? issuer.name : null,
      validFrom: typeof raw.validFrom === "string" ? raw.validFrom : null,
      profile: subject.profile ?? null,
      modes: subject.modes ?? null,
      tools: subject.tools ?? null,
      declaration: subject.declaration ?? null,
    },
  };
}

function verifySignatures(cert: Certificate): StepResult {
  const issues: CertificateIssue[] = [];
  const keys = decodePublicKeys(cert.issuer.publicKeys);
  const expectedId = issuerIdFromPublicKeys(cert.issuer.publicKeys);
  if (cert.issuer.id !== expectedId) {
    issues.push(issue("issuer.id", "issuer-id-mismatch", "issuer.id non corrisponde alle chiavi incorporate (§13.1)"));
  }
  const { proof: proofs, ...document } = cert;
  proofs.forEach((proof: Proof, i) => {
    const expectedMethod = cert.issuer.id + VERIFICATION_FRAGMENT[proof.cryptosuite];
    if (proof.verificationMethod !== expectedMethod) {
      issues.push(issue(`proof[${i}].verificationMethod`, "verification-method-mismatch", `atteso ${expectedMethod}`));
      return;
    }
    const key = proof.cryptosuite === Cryptosuite.ed25519 ? keys.ed25519 : keys.slhDsa;
    if (!verifyProofSignature(document, proof, key)) {
      issues.push(issue(`proof[${i}]`, "signature-invalid", `firma ${proof.cryptosuite} non valida`));
    }
  });
  return issues.length === 0
    ? step("ok", "entrambe le firme (Ed25519 e SLH-DSA) sono valide e corrispondono alle chiavi incorporate")
    : step("failed", "una o più firme non sono valide", issues);
}

function issue(path: string, code: string, message: string): CertificateIssue {
  return { severity: "error", path, code, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

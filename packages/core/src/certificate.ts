/**
 * Il Certificato di Genesi (specifica, §12): costruzione, controllo della
 * forma e firma.
 */

import { isMultiDigest, type MultiDigest } from "./digest.js";
import { fromMultibase, toMultibase } from "./encoding.js";
import { decodePublicKeys, type AuthorKeys, type PublicKeys } from "./keys.js";
import { signDocument, Cryptosuite, type Proof, type SignOptions } from "./proof.js";
import { hashLink, type Link } from "./chain.js";
import { SALT_LENGTH } from "./commitment.js";
import { isRfc3339Utc } from "./time.js";
import { checkAnchorShape, type Anchor } from "./anchors.js";

export const SPEC_VERSION = "0.1";
export const CREDENTIALS_CONTEXT = "https://www.w3.org/ns/credentials/v2";
export const HUMAN_ORIGIN_VOCAB = "https://w3id.org/human-origin/v0#";
export const CERTIFICATE_CONTEXT = [CREDENTIALS_CONTEXT, { "@vocab": HUMAN_ORIGIN_VOCAB }] as const;
export const CERTIFICATE_TYPE = ["VerifiableCredential", "HumanOriginCertificate"] as const;

/** Modalità di scrittura (§10.1). */
export const WRITING_MODES = ["keyboard", "manuscript-transcription", "dictation", "assistive", "mixed"] as const;
export type WritingMode = (typeof WRITING_MODES)[number];

/** Categorie ed estensione d'uso degli strumenti dichiarati (§10.2). */
export const TOOL_CATEGORIES = ["spellcheck", "search", "translation", "ai-assistant", "other"] as const;
export const TOOL_EXTENTS = ["consultation", "suggestions", "generated-passages"] as const;

export interface ToolDeclaration {
  category: (typeof TOOL_CATEGORIES)[number];
  name: string;
  purpose: string;
  extent: (typeof TOOL_EXTENTS)[number];
}

/** Livelli di garanzia (§11). */
export const LEVELS = ["L0", "L1", "L2", "L3"] as const;
export type Level = (typeof LEVELS)[number];

export interface Work {
  title?: string;
  language?: string;
  isbn?: string | null;
  text?: MultiDigest;
  length?: { characters: number };
}

export interface ProcessInfo {
  chainHead: MultiDigest;
  chainLength: number;
  /** Salt dell'ultimo impegno, in multibase base64url (§7.5). */
  finalStateSalt?: string;
  /** Ancoraggi temporali (§8.4). */
  anchors: Anchor[];
}

/** Profilo di Processo aggregato (§9): solo numeri e date, mai dati grezzi. */
export type ProcessProfile = Record<string, number | string>;

export interface CredentialSubject {
  work: Work;
  process: ProcessInfo;
  profile: ProcessProfile;
  modes: WritingMode[];
  tools: ToolDeclaration[];
  claimedLevel: Level;
  declaration: string;
}

export interface Issuer {
  id: string;
  name?: string;
  publicKeys: PublicKeys;
}

/** Un certificato privo delle prove. */
export interface UnsignedCertificate {
  "@context": typeof CERTIFICATE_CONTEXT;
  type: typeof CERTIFICATE_TYPE;
  specVersion: typeof SPEC_VERSION;
  issuer: Issuer;
  validFrom: string;
  credentialSubject: CredentialSubject;
}

export interface Certificate extends UnsignedCertificate {
  proof: Proof[];
}

/** Un problema trovato nel certificato. */
export interface CertificateIssue {
  /** "error" rende il certificato non valido; "warning" va solo segnalato. */
  severity: "error" | "warning";
  /** Percorso del campo, per esempio "credentialSubject.modes[0]". */
  path: string;
  code: string;
  message: string;
}

/** Dati che l'autore fornisce per emettere un certificato. */
export interface CertificateInput {
  issuerName?: string;
  validFrom: string;
  work: Work;
  process: ProcessInfo;
  profile: ProcessProfile;
  modes: WritingMode[];
  tools: ToolDeclaration[];
  claimedLevel: Level;
  declaration: string;
}

/**
 * Riassume una catena di processo per il certificato (§12.2, campo process).
 * Il salt finale va incluso solo se l'autore vuole che il legame tra testo e
 * catena sia verificabile pubblicamente (§7.5, §12.5).
 */
export function describeProcess(
  links: readonly Link[],
  finalSalt?: Uint8Array,
  anchors: Anchor[] = [],
): ProcessInfo {
  const last = links.at(-1);
  if (!last) throw new RangeError("describeProcess: la catena è vuota");
  return {
    chainHead: hashLink(last),
    chainLength: links.length,
    ...(finalSalt ? { finalStateSalt: toMultibase(finalSalt) } : {}),
    anchors,
  };
}

/** Costruisce il certificato non firmato e ne controlla la forma. */
export function buildUnsignedCertificate(input: CertificateInput, keys: AuthorKeys): UnsignedCertificate {
  const certificate: UnsignedCertificate = {
    "@context": CERTIFICATE_CONTEXT,
    type: CERTIFICATE_TYPE,
    specVersion: SPEC_VERSION,
    issuer: {
      id: keys.issuerId,
      ...(input.issuerName !== undefined ? { name: input.issuerName } : {}),
      publicKeys: keys.publicKeys,
    },
    validFrom: input.validFrom,
    credentialSubject: {
      work: input.work,
      process: input.process,
      profile: input.profile,
      modes: input.modes,
      tools: input.tools,
      claimedLevel: input.claimedLevel,
      declaration: input.declaration,
    },
  };
  const errors = checkCertificateShape(certificate, { requireProof: false }).filter((i) => i.severity === "error");
  if (errors.length > 0) {
    throw new TypeError(
      `buildUnsignedCertificate: certificato non valido (${errors.map((e) => `${e.path}: ${e.message}`).join("; ")})`,
    );
  }
  return certificate;
}

/** Costruisce e firma un certificato con entrambe le suite (§13.2). */
export function issueCertificate(
  input: CertificateInput,
  keys: AuthorKeys,
  options: SignOptions & { created?: string } = {},
): Certificate {
  const unsigned = buildUnsignedCertificate(input, keys);
  const created = options.created ?? new Date().toISOString();
  if (!isRfc3339Utc(created)) throw new TypeError("issueCertificate: created deve essere una data RFC 3339 in UTC");
  const proof = signDocument(unsigned, keys, created, options);
  return { ...unsigned, proof };
}

/**
 * Controlla la forma di un certificato secondo il §12.3. Non verifica le
 * firme: per quello si usa verifyCertificate.
 */
export function checkCertificateShape(
  value: unknown,
  options: { requireProof?: boolean } = {},
): CertificateIssue[] {
  const requireProof = options.requireProof ?? true;
  const issues: CertificateIssue[] = [];
  const error = (path: string, code: string, message: string) =>
    issues.push({ severity: "error", path, code, message });
  const warnUnknown = (obj: Record<string, unknown>, allowed: readonly string[], path: string) => {
    for (const k of Object.keys(obj)) {
      if (!allowed.includes(k)) {
        issues.push({
          severity: "warning",
          path: path ? `${path}.${k}` : k,
          code: "unknown-field",
          message: "campo non previsto da questa versione della specifica (coperto comunque dalle firme)",
        });
      }
    }
  };

  if (!isObject(value)) {
    error("", "not-object", "il certificato non è un oggetto JSON");
    return issues;
  }
  const cert = value;
  warnUnknown(
    cert,
    ["@context", "type", "specVersion", "issuer", "validFrom", "credentialSubject", "proof"],
    "",
  );

  if (JSON.stringify(cert["@context"]) !== JSON.stringify(CERTIFICATE_CONTEXT)) {
    error("@context", "context-invalid", "@context diverso da quello previsto dalla specifica");
  }
  if (JSON.stringify(cert.type) !== JSON.stringify(CERTIFICATE_TYPE)) {
    error("type", "type-invalid", `type deve essere ${JSON.stringify(CERTIFICATE_TYPE)}`);
  }
  if (cert.specVersion !== SPEC_VERSION) {
    error("specVersion", "spec-version-unsupported", `versione della specifica non riconosciuta (attesa ${SPEC_VERSION})`);
  }
  if (!isRfc3339Utc(cert.validFrom)) {
    error("validFrom", "time-invalid", "validFrom deve essere una data RFC 3339 in UTC (suffisso Z)");
  }

  // issuer
  const issuer = cert.issuer;
  if (!isObject(issuer)) {
    error("issuer", "issuer-invalid", "issuer deve essere un oggetto");
  } else {
    warnUnknown(issuer, ["id", "name", "publicKeys"], "issuer");
    if (typeof issuer.id !== "string") error("issuer.id", "issuer-id-invalid", "issuer.id deve essere una stringa");
    if ("name" in issuer && typeof issuer.name !== "string") {
      error("issuer.name", "issuer-name-invalid", "issuer.name deve essere una stringa");
    }
    try {
      decodePublicKeys(issuer.publicKeys);
    } catch (e) {
      error("issuer.publicKeys", "public-keys-invalid", (e as Error).message);
    }
  }

  // credentialSubject
  const subject = cert.credentialSubject;
  if (!isObject(subject)) {
    error("credentialSubject", "subject-invalid", "credentialSubject deve essere un oggetto");
  } else {
    const p = "credentialSubject";
    warnUnknown(subject, ["work", "process", "profile", "modes", "tools", "claimedLevel", "declaration"], p);

    const work = subject.work;
    if (!isObject(work)) {
      error(`${p}.work`, "work-invalid", "work deve essere un oggetto");
    } else {
      warnUnknown(work, ["title", "language", "isbn", "text", "length"], `${p}.work`);
      for (const k of ["title", "language"] as const) {
        if (k in work && typeof work[k] !== "string") error(`${p}.work.${k}`, "work-field-invalid", `${k} deve essere una stringa`);
      }
      if ("isbn" in work && work.isbn !== null && typeof work.isbn !== "string") {
        error(`${p}.work.isbn`, "work-field-invalid", "isbn deve essere una stringa o null");
      }
      if ("text" in work && !isMultiDigest(work.text)) {
        error(`${p}.work.text`, "digest-invalid", "text deve essere un digest multiplo");
      }
      if ("length" in work) {
        const len = work.length;
        if (!isObject(len) || !isNonNegativeInteger(len.characters) || Object.keys(len).length !== 1) {
          error(`${p}.work.length`, "work-field-invalid", "length deve essere { characters: intero non negativo }");
        }
      }
    }

    const proc = subject.process;
    if (!isObject(proc)) {
      error(`${p}.process`, "process-invalid", "process deve essere un oggetto");
    } else {
      warnUnknown(proc, ["chainHead", "chainLength", "finalStateSalt", "anchors"], `${p}.process`);
      if (!isMultiDigest(proc.chainHead)) error(`${p}.process.chainHead`, "digest-invalid", "chainHead deve essere un digest multiplo");
      if (!isNonNegativeInteger(proc.chainLength) || proc.chainLength < 1) {
        error(`${p}.process.chainLength`, "chain-length-invalid", "chainLength deve essere un intero positivo");
      }
      if ("finalStateSalt" in proc) {
        let ok = false;
        try {
          ok = typeof proc.finalStateSalt === "string" && fromMultibase(proc.finalStateSalt).length === SALT_LENGTH;
        } catch {
          ok = false;
        }
        if (!ok) error(`${p}.process.finalStateSalt`, "salt-invalid", `finalStateSalt deve essere di ${SALT_LENGTH} byte in multibase base64url`);
      }
      if (!Array.isArray(proc.anchors)) {
        error(`${p}.process.anchors`, "anchors-invalid", "anchors deve essere un elenco");
      } else {
        proc.anchors.forEach((a, i) => {
          const problem = checkAnchorShape(a);
          if (problem) error(`${p}.process.anchors[${i}]`, "anchor-invalid", problem);
        });
      }
    }

    const profile = subject.profile;
    if (!isObject(profile)) {
      error(`${p}.profile`, "profile-invalid", "profile deve essere un oggetto");
    } else {
      for (const [k, v] of Object.entries(profile)) {
        if (!(typeof v === "string" || (typeof v === "number" && Number.isFinite(v)))) {
          error(`${p}.profile.${k}`, "profile-value-invalid", "i valori del profilo devono essere numeri o stringhe");
        }
      }
    }

    const modes = subject.modes;
    if (!Array.isArray(modes) || modes.length === 0) {
      error(`${p}.modes`, "modes-invalid", "modes deve essere un elenco non vuoto");
    } else {
      modes.forEach((m, i) => {
        if (!(WRITING_MODES as readonly unknown[]).includes(m)) {
          error(`${p}.modes[${i}]`, "mode-unknown", `modalità non prevista (ammesse: ${WRITING_MODES.join(", ")})`);
        }
      });
      if (new Set(modes).size !== modes.length) error(`${p}.modes`, "modes-duplicate", "modes contiene ripetizioni");
    }

    const tools = subject.tools;
    if (!Array.isArray(tools)) {
      error(`${p}.tools`, "tools-invalid", "tools deve essere un elenco");
    } else {
      tools.forEach((t, i) => {
        const tp = `${p}.tools[${i}]`;
        if (!isObject(t)) {
          error(tp, "tool-invalid", "ogni strumento deve essere un oggetto");
          return;
        }
        warnUnknown(t, ["category", "name", "purpose", "extent"], tp);
        if (!(TOOL_CATEGORIES as readonly unknown[]).includes(t.category)) {
          error(`${tp}.category`, "tool-category-invalid", `categoria non prevista (ammesse: ${TOOL_CATEGORIES.join(", ")})`);
        }
        if (!(TOOL_EXTENTS as readonly unknown[]).includes(t.extent)) {
          error(`${tp}.extent`, "tool-extent-invalid", `estensione non prevista (ammesse: ${TOOL_EXTENTS.join(", ")})`);
        }
        for (const k of ["name", "purpose"] as const) {
          if (typeof t[k] !== "string" || t[k] === "") error(`${tp}.${k}`, "tool-field-invalid", `${k} deve essere una stringa non vuota`);
        }
      });
    }

    if (!(LEVELS as readonly unknown[]).includes(subject.claimedLevel)) {
      error(`${p}.claimedLevel`, "level-invalid", `claimedLevel deve essere uno tra ${LEVELS.join(", ")}`);
    }
    if (typeof subject.declaration !== "string" || subject.declaration.trim() === "") {
      error(`${p}.declaration`, "declaration-invalid", "declaration deve essere una stringa non vuota");
    }
  }

  // proof
  if (!("proof" in cert)) {
    if (requireProof) error("proof", "proof-missing", "il certificato non contiene prove");
  } else if (!Array.isArray(cert.proof)) {
    error("proof", "proof-invalid", "proof deve essere un elenco");
  } else {
    const suites = Object.values(Cryptosuite) as string[];
    cert.proof.forEach((pr, i) => {
      const pp = `proof[${i}]`;
      if (!isObject(pr)) {
        error(pp, "proof-invalid", "ogni prova deve essere un oggetto");
        return;
      }
      warnUnknown(pr, ["type", "cryptosuite", "created", "verificationMethod", "proofPurpose", "proofValue"], pp);
      if (pr.type !== "DataIntegrityProof") error(`${pp}.type`, "proof-type-invalid", "type deve essere DataIntegrityProof");
      if (!suites.includes(pr.cryptosuite as string)) error(`${pp}.cryptosuite`, "cryptosuite-unknown", `suite non prevista (ammesse: ${suites.join(", ")})`);
      if (!isRfc3339Utc(pr.created)) error(`${pp}.created`, "time-invalid", "created deve essere una data RFC 3339 in UTC");
      if (pr.proofPurpose !== "assertionMethod") error(`${pp}.proofPurpose`, "proof-purpose-invalid", "proofPurpose deve essere assertionMethod");
      if (typeof pr.verificationMethod !== "string") error(`${pp}.verificationMethod`, "verification-method-invalid", "verificationMethod deve essere una stringa");
      if (typeof pr.proofValue !== "string") error(`${pp}.proofValue`, "proof-value-invalid", "proofValue deve essere una stringa");
    });
    for (const suite of suites) {
      const n = cert.proof.filter((pr) => isObject(pr) && pr.cryptosuite === suite).length;
      if (n !== 1) error("proof", "proof-suite-count", `serve esattamente una prova ${suite} (trovate ${n})`);
    }
  }

  return issues;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

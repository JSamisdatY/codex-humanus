/**
 * @codex-humanus/core — libreria di riferimento del protocollo Human-Origin.
 *
 * Implementa le parti della specifica (spec/human-origin-spec.md) che non
 * dipendono da servizi esterni: normalizzazione del testo (§4), hash con
 * separazione dei domini (§5), impegni con salt (§6), canonicalizzazione JCS
 * e catena di processo (§7), certificato (§12), chiavi e prove (§13) e
 * verifica (§14). Gli ancoraggi temporali (§8) e le controfirme dei testimoni
 * (§13.4) non sono ancora implementati.
 */

export { normalizeText, normalizedTextBytes } from "./normalize.js";
export { canonicalize, type JsonValue } from "./jcs.js";
export {
  DomainTag,
  MANDATORY_ALGORITHMS,
  domainDigest,
  domainInput,
  digestEquals,
  isMultiDigest,
  type MultiDigest,
} from "./digest.js";
export { textDigest } from "./text.js";
export { SALT_LENGTH, generateSalt, commitState, verifyCommitment } from "./commitment.js";
export {
  ChainBuilder,
  LINK_FIELDS,
  STATS_FIELDS,
  checkLinkShape,
  eventsDigest,
  hashLink,
  verifyChain,
  verifyFinalState,
  type AppendInput,
  type AppendedLink,
  type ChainIssue,
  type ChainReport,
  type Link,
  type LinkStats,
} from "./chain.js";
export { isRfc3339Utc } from "./time.js";
export { toMultibase, fromMultibase } from "./encoding.js";
export {
  SignatureAlgorithm,
  ED25519_SEED_LENGTH,
  SLH_DSA_SEED_LENGTH,
  ISSUER_PREFIX,
  generateAuthorKeys,
  keyIdFromPublicKeys,
  issuerIdFromPublicKeys,
  decodePublicKeys,
  type AuthorKeys,
  type KeySeeds,
  type PublicKeys,
} from "./keys.js";
export {
  Cryptosuite,
  proofMessage,
  signDocument,
  verifyProofSignature,
  type Proof,
  type ProofConfig,
  type SignOptions,
} from "./proof.js";
export {
  SPEC_VERSION,
  CERTIFICATE_CONTEXT,
  CERTIFICATE_TYPE,
  WRITING_MODES,
  TOOL_CATEGORIES,
  TOOL_EXTENTS,
  LEVELS,
  describeProcess,
  buildUnsignedCertificate,
  issueCertificate,
  checkCertificateShape,
  type Certificate,
  type CertificateInput,
  type CertificateIssue,
  type CredentialSubject,
  type Issuer,
  type Level,
  type ProcessInfo,
  type ProcessProfile,
  type ToolDeclaration,
  type UnsignedCertificate,
  type Work,
  type WritingMode,
} from "./certificate.js";
export {
  STEPS,
  verifyCertificate,
  type StepName,
  type StepResult,
  type StepStatus,
  type VerificationReport,
  type VerifyOptions,
} from "./verify.js";

/**
 * @codex-humanus/core — libreria di riferimento del protocollo Human-Origin.
 *
 * Implementa le parti stabili della specifica (spec/human-origin-spec.md):
 * normalizzazione del testo (§4), hash con separazione dei domini (§5),
 * impegni con salt (§6), canonicalizzazione JCS e catena di processo (§7).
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

/** Hash del testo finale (specifica, §12.4). */

import { DomainTag, domainDigest, type MultiDigest } from "./digest.js";
import { normalizedTextBytes } from "./normalize.js";

/**
 * Digest multiplo del testo finale normalizzato. Il testo finale è destinato
 * alla pubblicazione, quindi non richiede salt.
 */
export function textDigest(text: string): MultiDigest {
  return domainDigest(DomainTag.text, normalizedTextBytes(text));
}

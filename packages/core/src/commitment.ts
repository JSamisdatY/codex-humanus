/**
 * Impegni crittografici con salt sugli stati intermedi (specifica, §6).
 *
 *   impegno = H("human-origin/v0/commit" || 0x00 || salt || stato_normalizzato)
 *
 * Il salt di 32 byte impedisce di confermare una bozza indovinandola.
 */

import { randomBytes } from "@noble/hashes/utils.js";
import { DomainTag, domainDigest, digestEquals, type MultiDigest } from "./digest.js";
import { normalizedTextBytes } from "./normalize.js";

export const SALT_LENGTH = 32;

/** Genera un salt casuale di 32 byte con un generatore crittograficamente sicuro. */
export function generateSalt(): Uint8Array {
  return randomBytes(SALT_LENGTH);
}

/** Calcola l'impegno su uno stato del documento. */
export function commitState(state: string, salt: Uint8Array): MultiDigest {
  if (!(salt instanceof Uint8Array) || salt.length !== SALT_LENGTH) {
    throw new TypeError(`commitState: il salt deve essere di ${SALT_LENGTH} byte`);
  }
  const stateBytes = normalizedTextBytes(state);
  const data = new Uint8Array(salt.length + stateBytes.length);
  data.set(salt, 0);
  data.set(stateBytes, salt.length);
  return domainDigest(DomainTag.commit, data);
}

/** Verifica che stato e salt rivelati corrispondano a un impegno (§12.6). */
export function verifyCommitment(
  commitment: MultiDigest,
  state: string,
  salt: Uint8Array,
): boolean {
  return digestEquals(commitment, commitState(state, salt));
}

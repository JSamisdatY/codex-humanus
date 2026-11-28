/**
 * Hash con separazione dei domini e digest multiplo (specifica, §5).
 *
 * Ogni hash del protocollo è calcolato su  etichetta || 0x00 || dati
 * con entrambi gli algoritmi obbligatori, SHA-256 e SHA3-256.
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { sha3_256 } from "@noble/hashes/sha3.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { utf8 } from "./normalize.js";

/** Etichette di dominio definite dalla specifica (§5.3). */
export const DomainTag = {
  text: "human-origin/v0/text",
  commit: "human-origin/v0/commit",
  events: "human-origin/v0/events",
  link: "human-origin/v0/link",
  key: "human-origin/v0/key",
  proof: "human-origin/v0/proof",
} as const;

export type DomainTag = (typeof DomainTag)[keyof typeof DomainTag];

/** Digest multiplo: lo stesso dato con tutti gli algoritmi obbligatori (§5.2). */
export interface MultiDigest {
  sha256: string;
  "sha3-256": string;
}

/** Algoritmi obbligatori, nell'ordine in cui compaiono nella specifica. */
export const MANDATORY_ALGORITHMS = ["sha256", "sha3-256"] as const;

const HEX_64 = /^[0-9a-f]{64}$/;

/** Calcola il digest multiplo di  etichetta || 0x00 || dati. */
export function domainDigest(tag: DomainTag, data: Uint8Array): MultiDigest {
  const input = domainInput(tag, data);
  return {
    sha256: bytesToHex(sha256(input)),
    "sha3-256": bytesToHex(sha3_256(input)),
  };
}

/** Costruisce i byte su cui si calcola l'hash: etichetta || 0x00 || dati. */
export function domainInput(tag: DomainTag, data: Uint8Array): Uint8Array {
  const tagBytes = utf8(tag);
  const input = new Uint8Array(tagBytes.length + 1 + data.length);
  input.set(tagBytes, 0);
  input[tagBytes.length] = 0x00;
  input.set(data, tagBytes.length + 1);
  return input;
}

/**
 * Controlla che un valore sia un digest multiplo ben formato: tutti gli
 * algoritmi obbligatori presenti, in esadecimale minuscolo di 64 caratteri.
 */
export function isMultiDigest(value: unknown): value is MultiDigest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return MANDATORY_ALGORITHMS.every((alg) => {
    const hex = record[alg];
    return typeof hex === "string" && HEX_64.test(hex);
  });
}

/**
 * Confronta due digest multipli. Sono uguali solo se coincidono su tutti gli
 * algoritmi obbligatori: basta una differenza per renderli diversi (§5.2).
 */
export function digestEquals(a: MultiDigest, b: MultiDigest): boolean {
  return MANDATORY_ALGORITHMS.every((alg) => a[alg] === b[alg]);
}

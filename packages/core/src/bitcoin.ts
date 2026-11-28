/**
 * Intestazioni dei blocchi Bitcoin (specifica, §8.5).
 *
 * Un'intestazione è lunga 80 byte:
 *   versione (4) | blocco precedente (32) | merkle root (32) | time (4) | bits (4) | nonce (4)
 * I campi numerici sono little-endian; gli hash sono nell'ordine interno di
 * Bitcoin, cioè invertiti rispetto alla forma esadecimale mostrata dagli
 * esploratori di blocchi.
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

export const BLOCK_HEADER_LENGTH = 80;

/** Tolleranza della data di un blocco rispetto al momento reale (regola di consenso). */
export const BLOCK_TIME_TOLERANCE_SECONDS = 2 * 60 * 60;

export interface BlockHeader {
  /** Merkle root, nell'ordine interno dei byte. */
  merkleRoot: Uint8Array;
  /** Data del blocco, in secondi dall'1/1/1970 UTC. */
  time: number;
  /** Hash del blocco nella forma esadecimale usata dagli esploratori. */
  blockHash: string;
}

/** Legge un'intestazione di 80 byte, in esadecimale o in byte. */
export function parseBlockHeader(header: string | Uint8Array): BlockHeader {
  const bytes = typeof header === "string" ? hexToBytes(header) : header;
  if (bytes.length !== BLOCK_HEADER_LENGTH) {
    throw new TypeError(`un'intestazione di blocco deve essere di ${BLOCK_HEADER_LENGTH} byte`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    merkleRoot: bytes.slice(36, 68),
    time: view.getUint32(68, true),
    blockHash: bytesToHex(sha256(sha256(bytes)).reverse()),
  };
}

/**
 * Intestazioni dei blocchi indicizzate per altezza, fornite da chi verifica
 * e provenienti da una fonte di cui si fida (§8.5).
 */
export type BlockHeaderSource = Readonly<Record<number, string | Uint8Array>>;

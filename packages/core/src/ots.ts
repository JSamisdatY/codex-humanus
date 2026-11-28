/**
 * Formato delle prove OpenTimestamps (specifica, §8.5).
 *
 * Una prova è un albero: ogni nodo ha un messaggio, un insieme di
 * attestazioni e un insieme di operazioni, ciascuna delle quali porta a un
 * nodo figlio con il messaggio trasformato. Il formato binario è quello del
 * client di riferimento di OpenTimestamps (versione 1).
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";

/** Intestazione magica di un file di prova OpenTimestamps. */
export const OTS_MAGIC = Uint8Array.from([
  0x00, 0x4f, 0x70, 0x65, 0x6e, 0x54, 0x69, 0x6d, 0x65, 0x73, 0x74, 0x61, 0x6d, 0x70, 0x73, 0x00, 0x00, 0x50,
  0x72, 0x6f, 0x6f, 0x66, 0x00, 0xbf, 0x89, 0xe2, 0xe8, 0x84, 0xe8, 0x92, 0x94,
]);
export const OTS_VERSION = 1;

const MAX_LENGTH = 4096;
const MAX_DEPTH = 256;

/** Codici delle operazioni ammesse (§8.5). */
export const OpTag = {
  append: 0xf0,
  prepend: 0xf1,
  sha256: 0x08,
  ripemd160: 0x03,
  keccak256: 0x67,
} as const;

/** Codici di operazioni del formato che il protocollo rifiuta. */
const REJECTED_OPS: Record<number, string> = {
  0x02: "sha1 (vulnerabile alle collisioni)",
  0xf2: "reverse",
  0xf3: "hexlify",
};

export type Op =
  | { kind: "append"; arg: Uint8Array }
  | { kind: "prepend"; arg: Uint8Array }
  | { kind: "sha256" }
  | { kind: "ripemd160" }
  | { kind: "keccak256" };

/** Identificativi (8 byte) delle attestazioni. */
const BITCOIN_TAG = Uint8Array.from([0x05, 0x88, 0x96, 0x0d, 0x73, 0xd7, 0x19, 0x01]);
const PENDING_TAG = Uint8Array.from([0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e]);

export type Attestation =
  | { kind: "bitcoin"; height: number }
  | { kind: "pending"; uri: string }
  | { kind: "unknown"; tag: Uint8Array; payload: Uint8Array };

/** Un nodo dell'albero della prova. */
export interface Timestamp {
  msg: Uint8Array;
  attestations: Attestation[];
  ops: { op: Op; timestamp: Timestamp }[];
}

/** Un file di prova completo. */
export interface DetachedTimestamp {
  /** Operazione iniziale sul "file": per Human-Origin sempre sha256 (§8.5). */
  fileHashOp: "sha256";
  timestamp: Timestamp;
}

/** Errore di formato di una prova. */
export class OtsFormatError extends Error {
  override name = "OtsFormatError";
}

// --- Operazioni ---

/** Applica un'operazione a un messaggio. */
export function applyOp(op: Op, msg: Uint8Array): Uint8Array {
  let out: Uint8Array;
  switch (op.kind) {
    case "append":
      out = concat(msg, op.arg);
      break;
    case "prepend":
      out = concat(op.arg, msg);
      break;
    case "sha256":
      out = sha256(msg);
      break;
    case "ripemd160":
      out = ripemd160(msg);
      break;
    case "keccak256":
      out = keccak_256(msg);
      break;
  }
  if (out.length > MAX_LENGTH) throw new OtsFormatError("messaggio intermedio oltre 4096 byte");
  return out;
}

// --- Lettura ---

class Reader {
  #pos = 0;
  constructor(private readonly bytes: Uint8Array) {}
  get done() {
    return this.#pos >= this.bytes.length;
  }
  byte(): number {
    if (this.#pos >= this.bytes.length) throw new OtsFormatError("fine inattesa dei dati");
    return this.bytes[this.#pos++]!;
  }
  read(n: number): Uint8Array {
    if (this.#pos + n > this.bytes.length) throw new OtsFormatError("fine inattesa dei dati");
    const out = this.bytes.slice(this.#pos, this.#pos + n);
    this.#pos += n;
    return out;
  }
  varuint(): number {
    let value = 0;
    let shift = 0;
    for (;;) {
      const b = this.byte();
      value += (b & 0x7f) * 2 ** shift;
      if (!(b & 0x80)) break;
      shift += 7;
      if (shift > 49) throw new OtsFormatError("intero a lunghezza variabile troppo grande");
    }
    return value;
  }
  varbytes(max = MAX_LENGTH): Uint8Array {
    const n = this.varuint();
    if (n > max) throw new OtsFormatError(`campo di ${n} byte oltre il limite di ${max}`);
    return this.read(n);
  }
}

/** Legge un file di prova OpenTimestamps completo. */
export function parseDetachedTimestamp(bytes: Uint8Array): DetachedTimestamp {
  const r = new Reader(bytes);
  if (!equalBytes(r.read(OTS_MAGIC.length), OTS_MAGIC)) {
    throw new OtsFormatError("intestazione magica OpenTimestamps assente");
  }
  const version = r.varuint();
  if (version !== OTS_VERSION) throw new OtsFormatError(`versione del formato non supportata: ${version}`);
  const fileOp = r.byte();
  if (fileOp !== OpTag.sha256) {
    throw new OtsFormatError("l'operazione iniziale deve essere sha256 (§8.5)");
  }
  const digest = r.read(32);
  const timestamp = parseTimestamp(r, digest, 0);
  if (!r.done) throw new OtsFormatError("dati in eccesso dopo la prova");
  return { fileHashOp: "sha256", timestamp };
}

/**
 * Legge un albero di prova "nudo" (senza intestazione), come quello restituito
 * dai calendari, a partire dal messaggio indicato.
 */
export function parseTimestampBytes(bytes: Uint8Array, msg: Uint8Array): Timestamp {
  const r = new Reader(bytes);
  const timestamp = parseTimestamp(r, msg, 0);
  if (!r.done) throw new OtsFormatError("dati in eccesso dopo la prova");
  return timestamp;
}

function parseTimestamp(r: Reader, msg: Uint8Array, depth: number): Timestamp {
  if (depth > MAX_DEPTH) throw new OtsFormatError("albero della prova troppo profondo");
  const node: Timestamp = { msg, attestations: [], ops: [] };
  const handle = (tag: number) => {
    if (tag === 0x00) {
      node.attestations.push(parseAttestation(r));
    } else {
      const op = parseOp(r, tag);
      node.ops.push({ op, timestamp: parseTimestamp(r, applyOp(op, msg), depth + 1) });
    }
  };
  let tag = r.byte();
  while (tag === 0xff) {
    handle(r.byte());
    tag = r.byte();
  }
  handle(tag);
  return node;
}

function parseOp(r: Reader, tag: number): Op {
  switch (tag) {
    case OpTag.append:
    case OpTag.prepend: {
      const arg = r.varbytes();
      if (arg.length === 0) throw new OtsFormatError("argomento vuoto in append/prepend");
      return { kind: tag === OpTag.append ? "append" : "prepend", arg };
    }
    case OpTag.sha256:
      return { kind: "sha256" };
    case OpTag.ripemd160:
      return { kind: "ripemd160" };
    case OpTag.keccak256:
      return { kind: "keccak256" };
  }
  const rejected = REJECTED_OPS[tag];
  throw new OtsFormatError(
    rejected ? `operazione non ammessa: ${rejected}` : `operazione sconosciuta 0x${tag.toString(16).padStart(2, "0")}`,
  );
}

function parseAttestation(r: Reader): Attestation {
  const tag = r.read(8);
  const payload = r.varbytes(8192);
  const p = new Reader(payload);
  if (equalBytes(tag, BITCOIN_TAG)) {
    const height = p.varuint();
    if (!p.done) throw new OtsFormatError("dati in eccesso nell'attestazione Bitcoin");
    return { kind: "bitcoin", height };
  }
  if (equalBytes(tag, PENDING_TAG)) {
    const uriBytes = p.varbytes(1000);
    if (!p.done) throw new OtsFormatError("dati in eccesso nell'attestazione in attesa");
    const uri = new TextDecoder().decode(uriBytes);
    if (!/^[A-Za-z0-9.\-_/:]+$/.test(uri)) throw new OtsFormatError("URL del calendario non valido");
    return { kind: "pending", uri };
  }
  return { kind: "unknown", tag, payload };
}

// --- Scrittura ---

class Writer {
  #chunks: number[] = [];
  byte(b: number) {
    this.#chunks.push(b);
  }
  write(bytes: Uint8Array) {
    for (const b of bytes) this.#chunks.push(b);
  }
  varuint(n: number) {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("varuint: valore non valido");
    do {
      let b = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) b |= 0x80;
      this.#chunks.push(b);
    } while (n > 0);
  }
  varbytes(bytes: Uint8Array) {
    this.varuint(bytes.length);
    this.write(bytes);
  }
  toBytes() {
    return Uint8Array.from(this.#chunks);
  }
}

/** Scrive un albero di prova "nudo", senza intestazione. */
export function serializeTimestampBytes(node: Timestamp): Uint8Array {
  const w = new Writer();
  serializeTimestamp(w, node);
  return w.toBytes();
}

/** Scrive un file di prova OpenTimestamps completo. */
export function serializeDetachedTimestamp(file: DetachedTimestamp): Uint8Array {
  const w = new Writer();
  w.write(OTS_MAGIC);
  w.varuint(OTS_VERSION);
  w.byte(OpTag.sha256);
  w.write(file.timestamp.msg);
  serializeTimestamp(w, file.timestamp);
  return w.toBytes();
}

function serializeTimestamp(w: Writer, node: Timestamp): void {
  const attestations = [...node.attestations].sort(compareAttestations);
  const ops = [...node.ops].sort((a, b) => compareOps(a.op, b.op));
  if (attestations.length === 0 && ops.length === 0) {
    throw new RangeError("un nodo della prova deve avere almeno un'attestazione o un'operazione");
  }
  for (const a of attestations.slice(0, -1)) {
    w.write(Uint8Array.of(0xff, 0x00));
    serializeAttestation(w, a);
  }
  const lastAttestation = attestations.at(-1);
  if (ops.length === 0) {
    w.byte(0x00);
    serializeAttestation(w, lastAttestation!);
    return;
  }
  if (lastAttestation) {
    w.write(Uint8Array.of(0xff, 0x00));
    serializeAttestation(w, lastAttestation);
  }
  ops.forEach(({ op, timestamp }, i) => {
    if (i < ops.length - 1) w.byte(0xff);
    serializeOp(w, op);
    serializeTimestamp(w, timestamp);
  });
}

function serializeOp(w: Writer, op: Op) {
  w.byte(OpTag[op.kind]);
  if (op.kind === "append" || op.kind === "prepend") w.varbytes(op.arg);
}

function serializeAttestation(w: Writer, a: Attestation) {
  const p = new Writer();
  switch (a.kind) {
    case "bitcoin":
      w.write(BITCOIN_TAG);
      p.varuint(a.height);
      break;
    case "pending":
      w.write(PENDING_TAG);
      p.varbytes(new TextEncoder().encode(a.uri));
      break;
    case "unknown":
      w.write(a.tag);
      p.write(a.payload);
      break;
  }
  w.varbytes(p.toBytes());
}

function attestationTag(a: Attestation): Uint8Array {
  return a.kind === "bitcoin" ? BITCOIN_TAG : a.kind === "pending" ? PENDING_TAG : a.tag;
}

function compareAttestations(a: Attestation, b: Attestation): number {
  const byTag = compareBytes(attestationTag(a), attestationTag(b));
  if (byTag !== 0) return byTag;
  if (a.kind === "bitcoin" && b.kind === "bitcoin") return a.height - b.height;
  if (a.kind === "pending" && b.kind === "pending") return a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0;
  if (a.kind === "unknown" && b.kind === "unknown") return compareBytes(a.payload, b.payload);
  return 0;
}

function compareOps(a: Op, b: Op): number {
  const byTag = OpTag[a.kind] - OpTag[b.kind];
  if (byTag !== 0) return byTag;
  if ((a.kind === "append" || a.kind === "prepend") && (b.kind === "append" || b.kind === "prepend")) {
    return compareBytes(a.arg, b.arg);
  }
  return 0;
}

// --- Visite dell'albero ---

/** Un'attestazione trovata nell'albero, con il messaggio a cui si riferisce. */
export interface FoundAttestation {
  attestation: Attestation;
  msg: Uint8Array;
}

/** Elenca tutte le attestazioni dell'albero, con il messaggio corrispondente. */
export function listAttestations(node: Timestamp): FoundAttestation[] {
  const out: FoundAttestation[] = node.attestations.map((attestation) => ({ attestation, msg: node.msg }));
  for (const { timestamp } of node.ops) out.push(...listAttestations(timestamp));
  return out;
}

/**
 * Unisce in `target` i rami di `source`, che deve partire dallo stesso
 * messaggio. Serve per completare una prova in attesa con la risposta di un
 * calendario.
 */
export function mergeTimestamp(target: Timestamp, source: Timestamp): void {
  if (!equalBytes(target.msg, source.msg)) throw new RangeError("mergeTimestamp: messaggi diversi");
  for (const a of source.attestations) {
    if (!target.attestations.some((b) => compareAttestations(a, b) === 0 && a.kind === b.kind)) {
      target.attestations.push(a);
    }
  }
  for (const { op, timestamp } of source.ops) {
    const existing = target.ops.find((o) => compareOps(o.op, op) === 0 && o.op.kind === op.kind);
    if (existing) mergeTimestamp(existing.timestamp, timestamp);
    else target.ops.push({ op, timestamp });
  }
}

/** Descrizione leggibile di un'attestazione, per rapporti e messaggi. */
export function describeAttestation(a: Attestation): string {
  switch (a.kind) {
    case "bitcoin":
      return `blocco Bitcoin ${a.height}`;
    case "pending":
      return `in attesa presso ${a.uri}`;
    case "unknown":
      return `attestazione sconosciuta ${bytesToHex(a.tag)}`;
  }
}

// --- Utilità ---

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return a.length - b.length;
}

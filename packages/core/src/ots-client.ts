/**
 * Creazione e completamento delle prove OpenTimestamps (specifica, §8.5).
 *
 * Questo è l'unico modulo della libreria che usa la rete. La funzione fetch
 * si può sostituire, per i test o per ambienti con un proxy.
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, randomBytes } from "@noble/hashes/utils.js";
import { hashLink, type Link } from "./chain.js";
import { toMultibase } from "./encoding.js";
import {
  listAttestations,
  mergeTimestamp,
  parseTimestampBytes,
  serializeDetachedTimestamp,
  type DetachedTimestamp,
  type Timestamp,
} from "./ots.js";
import type { Anchor } from "./anchors.js";

/** Calendari pubblici di OpenTimestamps. */
export const DEFAULT_CALENDARS = [
  "https://alice.btc.calendar.opentimestamps.org",
  "https://bob.btc.calendar.opentimestamps.org",
  "https://finney.calendar.eternitywall.com",
] as const;

/** Lunghezza minima del valore casuale aggiunto prima dell'invio (§8.5). */
export const NONCE_LENGTH = 16;

type Fetch = (url: string, init?: { method?: string; body?: Uint8Array; headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

export interface CalendarOptions {
  /** Calendari a cui inviare l'impronta. Predefiniti: DEFAULT_CALENDARS. */
  calendars?: readonly string[];
  /** Funzione fetch da usare. Predefinita: quella globale. */
  fetch?: Fetch;
  /** Valore casuale; da fornire solo nei test. */
  nonce?: Uint8Array;
}

const ACCEPT = { Accept: "application/vnd.opentimestamps.v1" };
const MAX_RESPONSE = 10_000;

function getFetch(options: CalendarOptions): Fetch {
  const f = options.fetch ?? (globalThis as { fetch?: Fetch }).fetch;
  if (!f) throw new Error("nessuna funzione fetch disponibile");
  return f;
}

/** Esito dell'invio ai calendari. */
export interface StampResult {
  file: DetachedTimestamp;
  /** Calendari che hanno risposto correttamente. */
  accepted: string[];
  /** Calendari che non hanno risposto o hanno risposto con un errore. */
  failed: { calendar: string; reason: string }[];
}

/**
 * Invia ai calendari l'impronta di un anello e restituisce una prova "in
 * attesa". Ai calendari arriva solo sha256(impronta || valore casuale).
 */
export async function stampLink(link: Link, options: CalendarOptions = {}): Promise<StampResult> {
  const digest = hexToBytes(hashLink(link).sha256);
  const nonce = options.nonce ?? randomBytes(NONCE_LENGTH);
  if (nonce.length < NONCE_LENGTH) throw new RangeError(`il valore casuale deve essere di almeno ${NONCE_LENGTH} byte`);
  const appended = new Uint8Array([...digest, ...nonce]);
  const commitment = sha256(appended);

  const commitmentNode: Timestamp = { msg: commitment, attestations: [], ops: [] };
  const root: Timestamp = {
    msg: digest,
    attestations: [],
    ops: [
      {
        op: { kind: "append", arg: nonce },
        timestamp: { msg: appended, attestations: [], ops: [{ op: { kind: "sha256" }, timestamp: commitmentNode }] },
      },
    ],
  };

  const fetchFn = getFetch(options);
  const accepted: string[] = [];
  const failed: StampResult["failed"] = [];
  for (const calendar of options.calendars ?? DEFAULT_CALENDARS) {
    try {
      const response = await fetchFn(`${calendar}/digest`, { method: "POST", body: commitment, headers: ACCEPT });
      if (!response.ok) throw new Error(`risposta HTTP ${response.status}`);
      const body = new Uint8Array(await response.arrayBuffer());
      if (body.length > MAX_RESPONSE) throw new Error("risposta troppo grande");
      mergeTimestamp(commitmentNode, parseTimestampBytes(body, commitment));
      accepted.push(calendar);
    } catch (e) {
      failed.push({ calendar, reason: (e as Error).message });
    }
  }
  if (accepted.length === 0) {
    throw new Error(`nessun calendario ha accettato l'impronta: ${failed.map((f) => `${f.calendar} (${f.reason})`).join("; ")}`);
  }
  return { file: { fileHashOp: "sha256", timestamp: root }, accepted, failed };
}

/** Esito del completamento di una prova. */
export interface UpgradeResult {
  /** true se la prova contiene almeno un'attestazione Bitcoin. */
  complete: boolean;
  /** Calendari che hanno fornito nuove parti della prova. */
  upgradedFrom: string[];
  /** Calendari che non hanno ancora una conferma su Bitcoin. */
  stillPending: string[];
}

/**
 * Chiede ai calendari le parti mancanti di una prova "in attesa" e le unisce
 * alla prova (che viene modificata). Contatta solo i calendari elencati nelle
 * opzioni, mai indirizzi letti dalla prova stessa.
 */
export async function upgradeTimestamp(file: DetachedTimestamp, options: CalendarOptions = {}): Promise<UpgradeResult> {
  const allowed = new Set(options.calendars ?? DEFAULT_CALENDARS);
  const fetchFn = getFetch(options);
  const upgradedFrom: string[] = [];
  const stillPending: string[] = [];

  const visit = async (node: Timestamp) => {
    for (const attestation of node.attestations) {
      if (attestation.kind !== "pending") continue;
      const uri = attestation.uri.replace(/\/+$/, "");
      if (!allowed.has(uri)) {
        stillPending.push(`${uri} (non nell'elenco dei calendari ammessi)`);
        continue;
      }
      const response = await fetchFn(`${uri}/timestamp/${bytesToHex(node.msg)}`, { headers: ACCEPT });
      if (response.status === 404) {
        stillPending.push(uri);
        continue;
      }
      if (!response.ok) {
        stillPending.push(`${uri} (risposta HTTP ${response.status})`);
        continue;
      }
      const body = new Uint8Array(await response.arrayBuffer());
      if (body.length > MAX_RESPONSE) throw new Error("risposta troppo grande");
      mergeTimestamp(node, parseTimestampBytes(body, node.msg));
      upgradedFrom.push(uri);
    }
    for (const { timestamp } of node.ops) await visit(timestamp);
  };
  await visit(file.timestamp);

  const complete = listAttestations(file.timestamp).some((a) => a.attestation.kind === "bitcoin");
  return { complete, upgradedFrom, stillPending };
}

/** Costruisce l'ancoraggio da inserire nel certificato (§8.4). */
export function anchorFromTimestamp(link: Link, file: DetachedTimestamp): Anchor {
  return {
    seq: link.seq,
    link: hashLink(link),
    method: "opentimestamps",
    proof: toMultibase(serializeDetachedTimestamp(file)),
  };
}

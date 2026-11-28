/**
 * Verifica degli ancoraggi temporali (specifica, §8 e §14, passi 5 e 6).
 */

import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { digestEquals, isMultiDigest, type MultiDigest } from "./digest.js";
import { fromMultibase } from "./encoding.js";
import { hashLink, type Link } from "./chain.js";
import {
  OtsFormatError,
  equalBytes,
  listAttestations,
  parseDetachedTimestamp,
} from "./ots.js";
import { parseBlockHeader, type BlockHeaderSource } from "./bitcoin.js";
import { isRfc3339Utc } from "./time.js";

/** Metodi di ancoraggio (§8.3). */
export const ANCHOR_METHODS = ["opentimestamps", "rfc3161"] as const;
export type AnchorMethod = (typeof ANCHOR_METHODS)[number];

/** Un ancoraggio nel certificato (§8.4). */
export interface Anchor {
  seq: number;
  link: MultiDigest;
  method: AnchorMethod;
  proof: string;
}

/** Margine della regola di distribuzione (§8.2): 48 ore dall'inizio del giorno. */
export const DISTRIBUTION_WINDOW_SECONDS = 48 * 60 * 60;

/** Esito della verifica di un singolo ancoraggio. */
export interface AnchorResult {
  index: number;
  seq: number;
  method: string;
  status: "ok" | "failed" | "not-checked" | "not-supported";
  note: string;
  /** Altezza e data del blocco attestato più antico, se verificato. */
  blockHeight?: number;
  /** Data attestata, in secondi dall'1/1/1970 UTC (campo time del blocco). */
  attestedTime?: number;
}

/** Controlla la forma di un ancoraggio; restituisce un messaggio d'errore o null. */
export function checkAnchorShape(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "l'ancoraggio deve essere un oggetto";
  const a = value as Record<string, unknown>;
  const extra = Object.keys(a).filter((k) => !["seq", "link", "method", "proof"].includes(k));
  if (extra.length > 0) return `campi non previsti: ${extra.join(", ")}`;
  if (typeof a.seq !== "number" || !Number.isSafeInteger(a.seq) || a.seq < 0) return "seq deve essere un intero non negativo";
  if (!isMultiDigest(a.link)) return "link deve essere un digest multiplo";
  if (!(ANCHOR_METHODS as readonly unknown[]).includes(a.method)) return `metodo non previsto (ammessi: ${ANCHOR_METHODS.join(", ")})`;
  if (typeof a.proof !== "string" || !a.proof.startsWith("u")) return "proof deve essere in multibase base64url";
  return null;
}

/**
 * Verifica una prova OpenTimestamps (§8.5) rispetto all'hash dell'anello e
 * alle intestazioni dei blocchi fornite da chi verifica.
 */
export function verifyOpenTimestampsProof(
  proof: string,
  linkSha256: string,
  headers: BlockHeaderSource,
): Omit<AnchorResult, "index" | "seq" | "method"> {
  let file;
  try {
    file = parseDetachedTimestamp(fromMultibase(proof));
  } catch (e) {
    const reason = e instanceof OtsFormatError || e instanceof TypeError ? e.message : String(e);
    return { status: "failed", note: `prova non leggibile: ${reason}` };
  }
  if (!equalBytes(file.timestamp.msg, hexToBytes(linkSha256))) {
    return { status: "failed", note: "la prova non riguarda questo anello (impronta iniziale diversa da link.sha256)" };
  }
  const bitcoin = listAttestations(file.timestamp).filter((a) => a.attestation.kind === "bitcoin");
  if (bitcoin.length === 0) {
    return { status: "failed", note: "prova incompleta: nessuna attestazione Bitcoin (solo attestazioni in attesa)" };
  }

  let best: { height: number; time: number } | null = null;
  const missing: number[] = [];
  for (const { attestation, msg } of bitcoin) {
    if (attestation.kind !== "bitcoin") continue;
    const raw = headers[attestation.height];
    if (raw === undefined) {
      missing.push(attestation.height);
      continue;
    }
    let header;
    try {
      header = parseBlockHeader(raw);
    } catch (e) {
      return { status: "failed", note: `intestazione del blocco ${attestation.height} non valida: ${(e as Error).message}` };
    }
    if (msg.length !== 32 || !equalBytes(msg, header.merkleRoot)) {
      return {
        status: "failed",
        note: `la prova non corrisponde alla merkle root del blocco ${attestation.height} (${bytesToHex(msg)})`,
      };
    }
    if (!best || header.time < best.time) best = { height: attestation.height, time: header.time };
  }
  if (best) {
    return {
      status: "ok",
      note: `ancorato nel blocco Bitcoin ${best.height} (${new Date(best.time * 1000).toISOString()}, tolleranza di circa 2 ore)`,
      blockHeight: best.height,
      attestedTime: best.time,
    };
  }
  return { status: "not-checked", note: `servono le intestazioni dei blocchi ${missing.join(", ")}` };
}

/** Verifica tutti gli ancoraggi di un certificato. */
export function verifyAnchors(anchors: readonly Anchor[], headers: BlockHeaderSource): AnchorResult[] {
  return anchors.map((anchor, index) => {
    const base = { index, seq: anchor.seq, method: anchor.method };
    if (anchor.method !== "opentimestamps") {
      return { ...base, status: "not-supported", note: "questa versione non verifica ancora le marche temporali RFC 3161" };
    }
    return { ...base, ...verifyOpenTimestampsProof(anchor.proof, anchor.link.sha256, headers) };
  });
}

/** Esito della regola di distribuzione (§8.2). */
export interface DistributionResult {
  ok: boolean;
  /** Problemi trovati; vuoto se ok. */
  problems: string[];
  /** Avvisi che non rendono la distribuzione non valida. */
  warnings: string[];
  /** Per ogni giorno di attività, l'ancoraggio che lo copre (o null). */
  days: { day: string; lastSeq: number; coveredBy: number | null }[];
}

/**
 * Applica la regola di distribuzione del §8.2 a una catena verificata e ai
 * risultati della verifica degli ancoraggi.
 */
export function checkDistribution(
  chain: readonly Link[],
  anchors: readonly Anchor[],
  results: readonly AnchorResult[],
): DistributionResult {
  const problems: string[] = [];
  const warnings: string[] = [];

  anchors.forEach((anchor, i) => {
    const link = chain[anchor.seq];
    if (!link) {
      problems.push(`l'ancoraggio ${i} si riferisce all'anello ${anchor.seq}, che non esiste`);
    } else if (!digestEquals(hashLink(link), anchor.link)) {
      problems.push(`l'ancoraggio ${i} non corrisponde all'anello ${anchor.seq}`);
    }
  });

  const verified = results.filter((r) => r.status === "ok" && r.attestedTime !== undefined);
  for (const r of verified) {
    const link = chain[r.seq];
    if (link && isRfc3339Utc(link.declaredTime)) {
      const declared = Date.parse(link.declaredTime) / 1000;
      if (declared > r.attestedTime! + 2 * 60 * 60) {
        warnings.push(`l'anello ${r.seq} dichiara una data posteriore a quella attestata dal blocco ${r.blockHeight}`);
      }
    }
  }

  const lastSeqByDay = new Map<string, number>();
  for (const link of chain) {
    const day = link.declaredTime.slice(0, 10);
    lastSeqByDay.set(day, Math.max(lastSeqByDay.get(day) ?? -1, link.seq));
  }
  const days = [...lastSeqByDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, lastSeq]) => {
      const deadline = Date.parse(`${day}T00:00:00Z`) / 1000 + DISTRIBUTION_WINDOW_SECONDS;
      const cover = verified
        .filter((r) => r.seq >= lastSeq && r.attestedTime! < deadline)
        .sort((a, b) => a.attestedTime! - b.attestedTime!)[0];
      if (!cover) problems.push(`il giorno ${day} non è coperto da un ancoraggio entro 48 ore (§8.2)`);
      return { day, lastSeq, coveredBy: cover ? cover.index : null };
    });

  const finalSeq = chain.length - 1;
  if (!verified.some((r) => r.seq === finalSeq)) problems.push("l'anello finale non ha un ancoraggio verificato");

  return { ok: problems.length === 0, problems, warnings, days };
}

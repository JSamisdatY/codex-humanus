/**
 * Intestazioni dei blocchi Bitcoin da due fonti indipendenti (specifica,
 * §8.5): un'intestazione è accettata solo se le fonti concordano.
 */

import { parseBlockHeader, type BlockHeaderSource } from "@codex-humanus/core";
import type { Fetch } from "./context.js";

export const DEFAULT_HEADER_SOURCES = ["https://blockstream.info/api", "https://mempool.space/api"] as const;

async function getText(fetchFn: Fetch, url: string): Promise<string> {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`${url}: risposta HTTP ${response.status}`);
  return new TextDecoder().decode(await response.arrayBuffer()).trim();
}

/** Scarica le intestazioni dei blocchi indicati e controlla che le fonti concordino. */
export async function fetchBlockHeaders(
  heights: readonly number[],
  fetchFn: Fetch,
  sources: readonly string[] = DEFAULT_HEADER_SOURCES,
): Promise<BlockHeaderSource> {
  if (sources.length < 2) throw new Error("servono almeno due fonti indipendenti per le intestazioni dei blocchi");
  const out: Record<number, string> = {};
  for (const height of new Set(heights)) {
    const headers: string[] = [];
    for (const base of sources) {
      const hash = await getText(fetchFn, `${base}/block-height/${height}`);
      const header = await getText(fetchFn, `${base}/block/${hash}/header`);
      if (parseBlockHeader(header).blockHash !== hash) {
        throw new Error(`${base}: l'intestazione del blocco ${height} non corrisponde al suo hash`);
      }
      headers.push(header.toLowerCase());
    }
    if (!headers.every((h) => h === headers[0])) {
      throw new Error(`le fonti non concordano sull'intestazione del blocco ${height}`);
    }
    out[height] = headers[0]!;
  }
  return out;
}

/**
 * Chiavi dell'autore su disco. Il file contiene i semi segreti: è creato con
 * permessi di sola lettura per l'utente e non deve mai essere condiviso.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { generateAuthorKeys, type AuthorKeys } from "@codex-humanus/core";

const KEYS_FORMAT = "codex-humanus/keys/v0";

export function defaultKeysPath(): string {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "codex-humanus", "keys.json");
}

interface KeyFile {
  format: typeof KEYS_FORMAT;
  ed25519SeedHex: string;
  slhDsaSeedHex: string;
  issuerId: string;
}

export async function loadKeys(path: string): Promise<AuthorKeys | null> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    return null;
  }
  const file = JSON.parse(raw) as KeyFile;
  if (file.format !== KEYS_FORMAT) throw new Error(`${path}: formato delle chiavi non riconosciuto`);
  const keys = generateAuthorKeys({
    ed25519: Buffer.from(file.ed25519SeedHex, "hex"),
    slhDsa: Buffer.from(file.slhDsaSeedHex, "hex"),
  });
  if (keys.issuerId !== file.issuerId) throw new Error(`${path}: le chiavi non corrispondono all'identificativo salvato`);
  return keys;
}

/** Carica le chiavi o, se non esistono, le crea. */
export async function loadOrCreateKeys(path: string): Promise<{ keys: AuthorKeys; created: boolean }> {
  const existing = await loadKeys(path);
  if (existing) return { keys: existing, created: false };
  const seeds = { ed25519: randomBytes(32), slhDsa: randomBytes(48) };
  const keys = generateAuthorKeys(seeds);
  const file: KeyFile = {
    format: KEYS_FORMAT,
    ed25519SeedHex: Buffer.from(seeds.ed25519).toString("hex"),
    slhDsaSeedHex: Buffer.from(seeds.slhDsa).toString("hex"),
    issuerId: keys.issuerId,
  };
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify(file, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  return { keys, created: true };
}

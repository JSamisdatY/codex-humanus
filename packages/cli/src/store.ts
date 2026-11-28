/**
 * Archivio locale di un documento: catena, stati, salt, registri degli eventi
 * e prove di ancoraggio. Si trova in una cartella `.humanus/<nome del file>/`
 * accanto al documento e non deve mai essere pubblicato: contiene le bozze.
 */

import { mkdir, readFile, writeFile, readdir, chmod, access } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { Link } from "@codex-humanus/core";

export const STORE_DIR = ".humanus";

export interface LinkSecrets {
  /** Salt dell'impegno, in esadecimale. Segreto: serve per rivelare la bozza. */
  saltHex: string;
}

export class DocumentStore {
  readonly dir: string;

  constructor(readonly documentPath: string) {
    this.dir = join(dirname(documentPath), STORE_DIR, basename(documentPath));
  }

  async exists(): Promise<boolean> {
    try {
      await access(join(this.dir, "chain.json"));
      return true;
    } catch {
      return false;
    }
  }

  /** Crea l'archivio, con un .gitignore che impedisce di pubblicarlo per errore. */
  async init(): Promise<void> {
    const root = join(dirname(this.documentPath), STORE_DIR);
    await mkdir(join(this.dir, "states"), { recursive: true });
    await mkdir(join(this.dir, "events"), { recursive: true });
    await mkdir(join(this.dir, "secrets"), { recursive: true });
    await mkdir(join(this.dir, "anchors"), { recursive: true });
    await writeFile(join(root, ".gitignore"), "# Bozze e segreti locali di Codex Humanus: non pubblicare.\n*\n");
    await chmod(join(this.dir, "secrets"), 0o700);
    if (!(await this.exists())) await this.writeLinks([]);
  }

  async readLinks(): Promise<Link[]> {
    return JSON.parse(await readFile(join(this.dir, "chain.json"), "utf8")).links;
  }

  async writeLinks(links: readonly Link[]): Promise<void> {
    await writeFile(join(this.dir, "chain.json"), JSON.stringify({ links }, null, 2) + "\n");
  }

  async saveLinkData(seq: number, state: string, eventLog: Uint8Array, secrets: LinkSecrets): Promise<void> {
    await writeFile(join(this.dir, "states", `${seq}.txt`), state);
    await writeFile(join(this.dir, "events", `${seq}.json`), eventLog);
    const secretPath = join(this.dir, "secrets", `${seq}.json`);
    await writeFile(secretPath, JSON.stringify(secrets) + "\n", { mode: 0o600 });
  }

  async readState(seq: number): Promise<string> {
    return readFile(join(this.dir, "states", `${seq}.txt`), "utf8");
  }

  async readSecrets(seq: number): Promise<LinkSecrets> {
    return JSON.parse(await readFile(join(this.dir, "secrets", `${seq}.json`), "utf8"));
  }

  async readAnchor(seq: number): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(join(this.dir, "anchors", `${seq}.ots`)));
    } catch {
      return null;
    }
  }

  async writeAnchor(seq: number, bytes: Uint8Array): Promise<void> {
    await writeFile(join(this.dir, "anchors", `${seq}.ots`), bytes);
  }

  async anchoredSeqs(): Promise<number[]> {
    const names = await readdir(join(this.dir, "anchors"));
    return names
      .filter((n) => /^\d+\.ots$/.test(n))
      .map((n) => Number(n.slice(0, -4)))
      .sort((a, b) => a - b);
  }
}

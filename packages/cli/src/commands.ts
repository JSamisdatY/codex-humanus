/** I comandi dello strumento. Ognuno riceve le dipendenze esterne dal contesto. */

import { readFile, writeFile } from "node:fs/promises";
import {
  ChainBuilder,
  EVENT_LOG_FORMAT,
  LEVELS,
  TOOL_CATEGORIES,
  TOOL_EXTENTS,
  WRITING_MODES,
  anchorFromTimestamp,
  checkDistribution,
  computeProfile,
  describeProcess,
  diffCounts,
  issueCertificate,
  listAttestations,
  normalizeText,
  parseDetachedTimestamp,
  serializeDetachedTimestamp,
  serializeEventLog,
  stampLink,
  statsFromEvents,
  textDigest,
  upgradeTimestamp,
  verifyAnchors,
  verifyCertificate,
  verifyChain,
  verifyFinalState,
  type Anchor,
  type BlockHeaderSource,
  type EditEvent,
  type Level,
  type ToolDeclaration,
  type WritingMode,
} from "@codex-humanus/core";
import { DocumentStore } from "./store.js";
import { loadOrCreateKeys } from "./keys.js";
import { fetchBlockHeaders } from "./headers.js";
import { formatReport } from "./report.js";
import { UserError, type Context } from "./context.js";

export const CLIENT_ID = "codex-humanus-cli/0.1.0";

export const DEFAULT_DECLARATION =
  "Dichiaro sotto la mia responsabilità che il processo documentato corrisponde al mio lavoro di scrittura e che gli strumenti di supporto usati sono quelli elencati.";

async function readDocument(path: string): Promise<string> {
  try {
    return normalizeText(await readFile(path, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new UserError(`il file ${path} non esiste`);
    throw e;
  }
}

async function openStore(path: string): Promise<DocumentStore> {
  const store = new DocumentStore(path);
  if (!(await store.exists())) {
    throw new UserError(`nessuna versione registrata per ${path}: esegui prima "codex-humanus snapshot ${path}"`);
  }
  return store;
}

const hasBitcoin = (bytes: Uint8Array) =>
  listAttestations(parseDetachedTimestamp(bytes).timestamp).some((a) => a.attestation.kind === "bitcoin");

/** Registra la versione attuale del documento come nuovo anello (§7). */
export async function snapshot(ctx: Context, path: string): Promise<number | null> {
  const text = await readDocument(path);
  const store = new DocumentStore(path);
  await store.init();
  const links = await store.readLinks();
  const previous = links.length > 0 ? await store.readState(links.length - 1) : "";
  if (links.length > 0 && previous === text) {
    ctx.out(`Nessuna modifica rispetto alla versione ${links.length - 1}.`);
    return null;
  }
  const now = ctx.now();
  const { inserted, deleted } = diffCounts(previous, text);
  const events: EditEvent[] = [{ type: "snapshot", t: now.getTime(), inserted, deleted }];
  const eventLog = serializeEventLog({ format: EVENT_LOG_FORMAT, source: CLIENT_ID, events });

  const builder = ChainBuilder.resume(links);
  let appended;
  try {
    appended = builder.append({ state: text, eventLog, stats: statsFromEvents(events), declaredTime: now.toISOString() });
  } catch (e) {
    if (e instanceof RangeError) throw new UserError("l'orologio del computer è indietro rispetto all'ultima versione registrata");
    throw e;
  }
  const seq = appended.link.seq;
  await store.saveLinkData(seq, text, eventLog, { saltHex: Buffer.from(appended.salt).toString("hex") });
  await store.writeLinks(builder.links);
  ctx.out(`Versione ${seq} registrata: +${inserted} / -${deleted} caratteri.`);
  return seq;
}

/** Invia ai calendari OpenTimestamps l'ultima versione registrata (§8.5). */
export async function stamp(ctx: Context, path: string): Promise<void> {
  const store = await openStore(path);
  const links = await store.readLinks();
  const last = links.at(-1);
  if (!last) throw new UserError("nessuna versione da ancorare");
  if (await store.readAnchor(last.seq)) {
    ctx.out(`La versione ${last.seq} è già stata inviata ai calendari.`);
    return;
  }
  const result = await stampLink(last, {
    fetch: ctx.fetch,
    ...(ctx.calendars ? { calendars: ctx.calendars } : {}),
  }).catch((e: Error) => {
    throw new UserError(`${e.message}. Se usi un proxy HTTP, prova con NODE_USE_ENV_PROXY=1.`);
  });
  await store.writeAnchor(last.seq, serializeDetachedTimestamp(result.file));
  ctx.out(`Versione ${last.seq} inviata a ${result.accepted.length} calendari: ${result.accepted.join(", ")}.`);
  for (const f of result.failed) ctx.out(`  Calendario non raggiunto: ${f.calendar} (${f.reason}).`);
  ctx.out("La conferma su Bitcoin arriva di solito entro qualche ora: poi esegui \"upgrade\".");
}

/** Chiede ai calendari le conferme su Bitcoin delle prove in attesa. */
export async function upgrade(ctx: Context, path: string): Promise<{ complete: number; pending: number }> {
  const store = await openStore(path);
  let complete = 0;
  let pending = 0;
  for (const seq of await store.anchoredSeqs()) {
    const bytes = (await store.readAnchor(seq))!;
    if (hasBitcoin(bytes)) {
      complete++;
      continue;
    }
    const file = parseDetachedTimestamp(bytes);
    const result = await upgradeTimestamp(file, {
      fetch: ctx.fetch,
      ...(ctx.calendars ? { calendars: ctx.calendars } : {}),
    });
    if (result.upgradedFrom.length > 0) await store.writeAnchor(seq, serializeDetachedTimestamp(file));
    if (result.complete) {
      complete++;
      ctx.out(`Versione ${seq}: confermata su Bitcoin.`);
    } else {
      pending++;
      ctx.out(`Versione ${seq}: ancora in attesa della conferma su Bitcoin.`);
    }
  }
  return { complete, pending };
}

/** Riassume lo stato del documento. */
export async function status(ctx: Context, path: string): Promise<void> {
  const store = await openStore(path);
  const links = await store.readLinks();
  const seqs = await store.anchoredSeqs();
  let complete = 0;
  for (const seq of seqs) if (hasBitcoin((await store.readAnchor(seq))!)) complete++;
  const days = new Set(links.map((l) => l.declaredTime.slice(0, 10)));
  ctx.out(`Documento: ${path}`);
  ctx.out(`Versioni registrate: ${links.length}, in ${days.size === 1 ? "un solo giorno" : `${days.size} giorni diversi`}.`);
  if (links.length > 0) ctx.out(`Prima versione: ${links[0]!.declaredTime}; ultima: ${links.at(-1)!.declaredTime}.`);
  ctx.out(`Ancoraggi: ${complete} confermati su Bitcoin, ${seqs.length - complete} in attesa.`);
  const last = links.at(-1);
  if (last && !seqs.includes(last.seq)) ctx.out(`L'ultima versione (${last.seq}) non è ancora stata inviata ai calendari: esegui "stamp".`);
  const current = await readDocument(path).catch(() => null);
  if (last && current !== null && current !== (await store.readState(last.seq))) {
    ctx.out("Il file è cambiato dopo l'ultima versione registrata: esegui \"snapshot\".");
  }
}

export interface CertifyOptions {
  out: string;
  title?: string;
  language?: string;
  isbn?: string;
  name?: string;
  modes?: string[];
  tools?: string[];
  declaration?: string;
  level?: string;
  unpublished?: boolean;
  withChain?: boolean;
  headers?: BlockHeaderSource;
}

/** Interpreta "categoria:estensione:nome:scopo". */
export function parseTool(spec: string): ToolDeclaration {
  const [category, extent, name, ...rest] = spec.split(":");
  const purpose = rest.join(":");
  if (!(TOOL_CATEGORIES as readonly string[]).includes(category ?? "")) {
    throw new UserError(`strumento "${spec}": categoria non prevista (ammesse: ${TOOL_CATEGORIES.join(", ")})`);
  }
  if (!(TOOL_EXTENTS as readonly string[]).includes(extent ?? "")) {
    throw new UserError(`strumento "${spec}": estensione non prevista (ammesse: ${TOOL_EXTENTS.join(", ")})`);
  }
  if (!name || !purpose) throw new UserError(`strumento "${spec}": servono nome e scopo (categoria:estensione:nome:scopo)`);
  return { category, extent, name, purpose } as ToolDeclaration;
}

/** Emette il certificato del documento (§12). */
export async function certify(ctx: Context, path: string, options: CertifyOptions): Promise<Level> {
  const store = await openStore(path);
  const links = await store.readLinks();
  const last = links.at(-1);
  if (!last) throw new UserError("nessuna versione registrata");
  const text = await readDocument(path);
  if (text !== (await store.readState(last.seq))) {
    throw new UserError(
      "il file è cambiato dopo l'ultima versione registrata: esegui \"snapshot\", poi \"stamp\" e, dopo la conferma su Bitcoin, \"upgrade\"",
    );
  }

  const modes = (options.modes?.length ? options.modes : ["keyboard"]) as WritingMode[];
  for (const m of modes) {
    if (!(WRITING_MODES as readonly string[]).includes(m)) {
      throw new UserError(`modalità "${m}" non prevista (ammesse: ${WRITING_MODES.join(", ")})`);
    }
  }
  const tools = (options.tools ?? []).map(parseTool);

  // Ancoraggi confermati su Bitcoin; quelli in attesa restano fuori.
  const anchors: Anchor[] = [];
  let pending = 0;
  for (const seq of await store.anchoredSeqs()) {
    const bytes = (await store.readAnchor(seq))!;
    if (hasBitcoin(bytes)) anchors.push(anchorFromTimestamp(links[seq]!, parseDetachedTimestamp(bytes)));
    else pending++;
  }
  if (!anchors.some((a) => a.seq === last.seq)) {
    throw new UserError(
      `l'ultima versione (${last.seq}) non è ancora ancorata su Bitcoin. Esegui "stamp" se non l'hai fatto, poi "upgrade" quando la conferma è arrivata (di solito entro qualche ora).`,
    );
  }

  const heights = anchors.flatMap((a) =>
    listAttestations(parseDetachedTimestamp(Buffer.from(a.proof.slice(1), "base64url")).timestamp)
      .map((f) => f.attestation)
      .filter((x) => x.kind === "bitcoin")
      .map((x) => (x as { height: number }).height),
  );
  const headers =
    options.headers ??
    (await fetchBlockHeaders(heights, ctx.fetch, ctx.headerSources).catch((e: Error) => {
      throw new UserError(`impossibile scaricare le intestazioni dei blocchi: ${e.message}`);
    }));

  // Livello raggiungibile, calcolato prima di firmare.
  const finalSalt = Buffer.from((await store.readSecrets(last.seq)).saltHex, "hex");
  const results = verifyAnchors(anchors, headers);
  const finalOk = results.some((r) => r.seq === last.seq && r.status === "ok");
  const chainOk = verifyChain(links).valid && verifyFinalState(last, text, finalSalt);
  const distributionOk = checkDistribution(links, anchors, results).ok;
  const reachable: Level | null = !finalOk
    ? null
    : options.unpublished || !chainOk
      ? "L0"
      : distributionOk
        ? "L2"
        : "L1";
  if (!reachable) throw new UserError("l'ancoraggio dell'ultima versione non risulta valido sulle intestazioni dei blocchi");
  let level: Level = reachable;
  if (options.level) {
    if (!(LEVELS as readonly string[]).includes(options.level)) throw new UserError(`livello "${options.level}" non previsto`);
    if (LEVELS.indexOf(options.level as Level) > LEVELS.indexOf(reachable)) {
      throw new UserError(`il livello ${options.level} non è raggiungibile con i dati disponibili: il massimo è ${reachable}`);
    }
    level = options.level as Level;
  }

  const { keys, created } = await loadOrCreateKeys(ctx.keysPath);
  if (created) ctx.out(`Create nuove chiavi dell'autore in ${ctx.keysPath}: conservale con cura e non condividerle.`);

  const now = ctx.now().toISOString();
  const certificate = issueCertificate(
    {
      ...(options.name ? { issuerName: options.name } : {}),
      validFrom: now,
      work: {
        ...(options.title ? { title: options.title } : {}),
        ...(options.language ? { language: options.language } : {}),
        ...(options.isbn ? { isbn: options.isbn } : {}),
        ...(options.unpublished ? {} : { text: textDigest(text) }),
        length: { characters: [...text].length },
      },
      process: describeProcess(links, options.unpublished ? undefined : finalSalt, anchors),
      profile: computeProfile({ links, finalText: text, anchors: anchors.length, observation: "snapshots" }),
      modes,
      tools,
      claimedLevel: level,
      declaration: options.declaration ?? DEFAULT_DECLARATION,
    },
    keys,
    { created: now },
  );
  await writeFile(options.out, JSON.stringify(certificate, null, 2) + "\n");

  // Controllo finale: il certificato emesso deve verificarsi al livello dichiarato.
  const check = verifyCertificate(certificate, { text, chain: links, bitcoinHeaders: headers });
  if (check.verifiedLevel !== reachable) {
    throw new UserError(`controllo interno non superato: livello verificato ${check.verifiedLevel ?? "nessuno"} invece di ${reachable}`);
  }

  ctx.out(`Certificato scritto in ${options.out} (livello dichiarato: ${level}).`);
  if (pending > 0) ctx.out(`${pending} ancoraggi ancora in attesa non sono stati inclusi.`);
  if (options.withChain) {
    const chainPath = options.out.replace(/\.json$/, "") + ".chain.json";
    await writeFile(chainPath, JSON.stringify({ links }, null, 2) + "\n");
    ctx.out(`Catena di processo scritta in ${chainPath}: contiene solo impegni, contatori e date, non il testo.`);
  } else if (level !== "L0") {
    ctx.out("Senza la catena di processo (opzione --with-chain), chi verifica potrà confermare solo il livello L0.");
  }
  return level;
}

export interface VerifyCommandOptions {
  textPath?: string;
  chainPath?: string;
  headers?: BlockHeaderSource;
  offline?: boolean;
}

/** Verifica un certificato e stampa il rapporto. Restituisce il codice d'uscita. */
export async function verify(ctx: Context, certPath: string, options: VerifyCommandOptions = {}): Promise<number> {
  let certificate: unknown;
  try {
    certificate = JSON.parse(await readFile(certPath, "utf8"));
  } catch (e) {
    throw new UserError(`impossibile leggere il certificato ${certPath}: ${(e as Error).message}`);
  }
  const text = options.textPath ? await readFile(options.textPath, "utf8") : undefined;
  const chain = options.chainPath ? JSON.parse(await readFile(options.chainPath, "utf8")).links : undefined;

  let headers: BlockHeaderSource = options.headers ?? {};
  if (!options.headers && !options.offline) {
    const heights = bitcoinHeights(certificate);
    if (heights.length > 0) {
      try {
        headers = await fetchBlockHeaders(heights, ctx.fetch, ctx.headerSources);
      } catch (e) {
        ctx.out(`Attenzione: impossibile scaricare le intestazioni dei blocchi (${(e as Error).message}).`);
        ctx.out("Gli ancoraggi non saranno verificati. Se usi un proxy HTTP, prova con NODE_USE_ENV_PROXY=1.");
        ctx.out("");
      }
    }
  }

  const report = verifyCertificate(certificate, {
    ...(text !== undefined ? { text } : {}),
    ...(chain !== undefined ? { chain } : {}),
    bitcoinHeaders: headers,
  });
  for (const line of formatReport(report)) ctx.out(line);
  return Object.values(report.steps).some((s) => s.status === "failed") ? 1 : 0;
}

/** Altezze dei blocchi citate dagli ancoraggi di un certificato, se leggibili. */
function bitcoinHeights(certificate: unknown): number[] {
  const anchors = (certificate as { credentialSubject?: { process?: { anchors?: unknown } } })?.credentialSubject?.process
    ?.anchors;
  if (!Array.isArray(anchors)) return [];
  const heights: number[] = [];
  for (const a of anchors) {
    try {
      const proof = (a as { proof: string }).proof;
      const file = parseDetachedTimestamp(new Uint8Array(Buffer.from(proof.slice(1), "base64url")));
      for (const f of listAttestations(file.timestamp)) if (f.attestation.kind === "bitcoin") heights.push(f.attestation.height);
    } catch {
      // Le prove illeggibili sono segnalate dal verificatore.
    }
  }
  return [...new Set(heights)];
}

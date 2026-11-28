#!/usr/bin/env node
/**
 * codex-humanus: strumento a riga di comando del protocollo Human-Origin.
 */

import { parseArgs } from "node:util";
import { readFile, stat } from "node:fs/promises";
import { certify, snapshot, stamp, status, upgrade, verify } from "./commands.js";
import { defaultKeysPath } from "./keys.js";
import { DocumentStore } from "./store.js";
import { UserError, type Context, type Fetch } from "./context.js";

const HELP = `codex-humanus — evidenza verificabile del processo di scrittura (protocollo Human-Origin)

Uso:
  codex-humanus snapshot <file>         registra la versione attuale del file
  codex-humanus watch <file>            registra una versione a ogni salvataggio e ancora periodicamente
  codex-humanus stamp <file>            invia l'ultima versione ai calendari OpenTimestamps
  codex-humanus upgrade <file>          completa le prove in attesa con la conferma su Bitcoin
  codex-humanus status <file>           riassume versioni e ancoraggi
  codex-humanus certify <file> --out <certificato.json> [opzioni]
  codex-humanus verify <certificato.json> [--text <file>] [--chain <catena.json>]

Opzioni di certify:
  --title <titolo>  --language <codice>  --isbn <isbn>  --name <nome o pseudonimo>
  --mode <modalità>          ripetibile: keyboard, manuscript-transcription, dictation, assistive, mixed
  --tool <cat:est:nome:scopo> ripetibile, per esempio "spellcheck:suggestions:correttore:refusi"
  --declaration <testo>      dichiarazione dell'autore (ce n'è una predefinita)
  --level <L0|L1|L2>         dichiara un livello più basso di quello raggiungibile
  --unpublished              opera inedita: non include l'hash del testo
  --with-chain               scrive anche la catena di processo, necessaria per verificare L1 e L2

Opzioni di watch:
  --interval <secondi>       ogni quanto controllare il file (predefinito 30)
  --stamp-every <minuti>     ogni quanto ancorare l'ultima versione (predefinito 60)

Opzioni di verify:
  --headers <file.json>      intestazioni dei blocchi { altezza: "esadecimale" } da una fonte propria
  --offline                  non scaricare le intestazioni dei blocchi

Opzioni generali:
  --keys <file>              file delle chiavi dell'autore (predefinito ${defaultKeysPath()})

Le versioni del testo restano nella cartella .humanus accanto al file: non pubblicarla.
Ai servizi esterni arrivano solo hash. Se usi un proxy HTTP, imposta NODE_USE_ENV_PROXY=1.`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      title: { type: "string" },
      language: { type: "string" },
      isbn: { type: "string" },
      name: { type: "string" },
      mode: { type: "string", multiple: true },
      tool: { type: "string", multiple: true },
      declaration: { type: "string" },
      level: { type: "string" },
      unpublished: { type: "boolean" },
      "with-chain": { type: "boolean" },
      text: { type: "string" },
      chain: { type: "string" },
      headers: { type: "string" },
      offline: { type: "boolean" },
      keys: { type: "string" },
      interval: { type: "string" },
      "stamp-every": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, target] = positionals;
  if (values.help || !command) {
    console.log(HELP);
    return 0;
  }
  if (!target) throw new UserError(`manca il file per il comando "${command}"`);

  const ctx: Context = {
    keysPath: values.keys ?? defaultKeysPath(),
    fetch: globalThis.fetch as unknown as Fetch,
    now: () => new Date(),
    out: (line) => console.log(line),
  };

  switch (command) {
    case "snapshot":
      await snapshot(ctx, target);
      return 0;
    case "stamp":
      await stamp(ctx, target);
      return 0;
    case "upgrade":
      await upgrade(ctx, target);
      return 0;
    case "status":
      await status(ctx, target);
      return 0;
    case "watch":
      return watch(ctx, target, Number(values.interval ?? 30), Number(values["stamp-every"] ?? 60));
    case "certify":
      if (!values.out) throw new UserError("certify richiede --out <certificato.json>");
      await certify(ctx, target, {
        out: values.out,
        ...(values.title ? { title: values.title } : {}),
        ...(values.language ? { language: values.language } : {}),
        ...(values.isbn ? { isbn: values.isbn } : {}),
        ...(values.name ? { name: values.name } : {}),
        ...(values.mode ? { modes: values.mode } : {}),
        ...(values.tool ? { tools: values.tool } : {}),
        ...(values.declaration ? { declaration: values.declaration } : {}),
        ...(values.level ? { level: values.level } : {}),
        unpublished: values.unpublished ?? false,
        withChain: values["with-chain"] ?? false,
      });
      return 0;
    case "verify":
      return verify(ctx, target, {
        ...(values.text ? { textPath: values.text } : {}),
        ...(values.chain ? { chainPath: values.chain } : {}),
        ...(values.headers ? { headers: JSON.parse(await readFile(values.headers, "utf8")) } : {}),
        offline: values.offline ?? false,
      });
    default:
      throw new UserError(`comando sconosciuto "${command}". Usa --help per l'elenco dei comandi.`);
  }
}

/** Registra una versione a ogni modifica salvata e ancora l'ultima periodicamente. */
async function watch(ctx: Context, path: string, intervalSeconds: number, stampMinutes: number): Promise<number> {
  if (!(intervalSeconds >= 1) || !(stampMinutes >= 1)) throw new UserError("--interval e --stamp-every devono essere positivi");
  ctx.out(`Osservo ${path}: una versione a ogni salvataggio, ancoraggio ogni ${stampMinutes} minuti. Ctrl+C per terminare.`);
  let lastMtime = 0;
  let lastStamp = Date.now();
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const mtime = (await stat(path)).mtimeMs;
      if (mtime !== lastMtime) {
        lastMtime = mtime;
        await snapshot(ctx, path);
      }
      if (Date.now() - lastStamp >= stampMinutes * 60_000 && (await new DocumentStore(path).exists())) {
        lastStamp = Date.now();
        await stamp(ctx, path).catch((e: Error) => ctx.out(`Ancoraggio non riuscito: ${e.message}`));
      }
    } catch (e) {
      ctx.out(`Errore: ${(e as Error).message}`);
    } finally {
      busy = false;
    }
  };
  await tick();
  const timer = setInterval(tick, intervalSeconds * 1000);
  return new Promise((resolve) => {
    process.once("SIGINT", () => {
      clearInterval(timer);
      ctx.out("");
      ctx.out('Interrotto. Ricorda di eseguire "stamp" sull\'ultima versione prima di chiudere il lavoro.');
      resolve(0);
    });
  });
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e: unknown) => {
    if (e instanceof UserError || (e as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")) {
      console.error(`Errore: ${(e as Error).message}`);
      process.exit(2);
    }
    console.error(e);
    process.exit(3);
  },
);

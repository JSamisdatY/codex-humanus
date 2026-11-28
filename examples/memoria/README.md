# Esempio: "Appunti sulla memoria"

Un esempio reale e completo del flusso dello strumento a riga di comando, con un ancoraggio vero su Bitcoin.

> **Attenzione: questo non è un testo scritto da una persona.** È stato generato automaticamente durante lo sviluppo del progetto, per provare lo strumento. Il certificato lo dichiara apertamente: nella dichiarazione dell'autore e tra gli strumenti usati ("passi generati" da un assistente). È proprio così che il protocollo deve funzionare: il certificato documenta e dichiara il processo, non giudica l'origine del testo.

## Che cosa è successo

| Quando (UTC) | Che cosa |
|---|---|
| 28/11/2026, 15:04 | Due versioni di `saggio.md` registrate con `codex-humanus snapshot`, a un decimo di secondo l'una dall'altra |
| 28/11/2026, 15:04 | Ultima versione inviata ai calendari OpenTimestamps con `codex-humanus stamp` |
| 28/11/2026, 17:18 | Conferma nel blocco Bitcoin 977958 |
| 28/11/2026, 17:57 | `codex-humanus upgrade`, poi `certify --with-chain` e `verify` |

## I file

| File | Contenuto |
|---|---|
| `saggio.md` | Il testo |
| `saggio.cert.json` | Il certificato, firmato con Ed25519 e SLH-DSA |
| `saggio.cert.chain.json` | La catena di processo: impegni, contatori e date delle versioni, senza testo |
| `verifica.txt` | Il rapporto di verifica |

La cartella `.humanus`, con le versioni del testo e i salt, è rimasta sul computer dove è stato creato l'esempio e non è pubblicata.

## Verificarlo

Dalla radice del repository, dopo `npm install` e `npm run build`:

```bash
node packages/cli/dist/src/main.js verify examples/memoria/saggio.cert.json --text examples/memoria/saggio.md --chain examples/memoria/saggio.cert.chain.json
```

## Che cosa insegna questo esempio

Il certificato è verificato a **livello L2**, anche se il "processo" è durato un decimo di secondo e il testo non è umano. Non è un errore: il livello attesta che le prove sono coerenti, firmate e ancorate nel tempo, non quanto sia stato lungo o umano il lavoro. Lo stesso limite è descritto nel threat model (minacce T3 e T4).

Quello che distingue questo certificato da quello di un lavoro reale sta nella **radiografia** e nella **dichiarazione**:

- il Profilo di Processo mostra 2 versioni in una sola sessione, nessuna cancellazione e un rapporto 1 tra caratteri scritti e caratteri finali, cioè nessuna riscrittura;
- la dichiarazione e gli strumenti dichiarati dicono come è nato il testo.

Questo esempio ha fatto emergere un miglioramento da fare: il rapporto di verifica dovrebbe mostrare anche la **durata del processo** (prima e ultima versione, intervallo coperto dagli ancoraggi), così da renderla evidente a colpo d'occhio.

# @codex-humanus/cli

Strumento a riga di comando del protocollo Human-Origin. Accompagna la scrittura di un file di testo (per esempio Markdown), registra le versioni salvate, le ancora nel tempo con OpenTimestamps ed emette un certificato verificabile da chiunque.

> **Stato:** versione 0.1, bozza. Il formato può ancora cambiare: non usarla per opere che vuoi certificare davvero.

## Come si usa

Mentre scrivi, lascia che lo strumento osservi il file:

```bash
codex-humanus watch saggio.md
```

Registra una versione a ogni salvataggio e invia ai calendari OpenTimestamps l'ultima versione ogni ora. In alternativa puoi farlo a mano, quando vuoi:

```bash
codex-humanus snapshot saggio.md
```

```bash
codex-humanus stamp saggio.md
```

La conferma su Bitcoin arriva di solito entro qualche ora. Poi:

```bash
codex-humanus upgrade saggio.md
```

Quando il testo è finito, dopo l'ultimo `stamp` e il relativo `upgrade`:

```bash
codex-humanus certify saggio.md --out saggio.cert.json --title "Il mio saggio" --language it --with-chain
```

Chiunque può verificare il certificato:

```bash
codex-humanus verify saggio.cert.json --text saggio.md --chain saggio.cert.chain.json
```

`codex-humanus --help` elenca tutte le opzioni, compresa la dichiarazione degli strumenti di supporto (`--tool`) e delle modalità di scrittura (`--mode`).

## Che cosa resta sul tuo computer

| Dove | Che cosa | Si può pubblicare? |
|---|---|---|
| `.humanus/` accanto al file | Tutte le versioni del testo, i salt e le prove di ancoraggio | **No**: contiene le bozze. Lo strumento ci mette un `.gitignore` |
| `~/.config/codex-humanus/keys.json` | Le chiavi segrete dell'autore | **No**: chi le ha può firmare a tuo nome |
| `*.cert.json` | Il certificato | Sì |
| `*.cert.chain.json` | La catena di processo: impegni, contatori e date di ogni versione, senza testo | Sì, se vuoi che si possano verificare i livelli L1 e L2 |

Ai servizi esterni (calendari OpenTimestamps e fonti delle intestazioni dei blocchi) arrivano solo hash.

## Limiti di questa versione

- Lo strumento vede solo le **versioni salvate** del file, non le singole modifiche. Il Profilo di Processo lo dichiara (`observation: snapshots`) e omette le metriche che richiederebbero di osservare la scrittura, come le ore di attività e la quota di testo incollato. L'editor previsto dal progetto potrà registrarle.
- Il livello massimo raggiungibile è **L2**: le controfirme dei testimoni (L3) e le marche temporali eIDAS non sono ancora implementate.
- L'identità dell'autore non è verificata: il certificato dimostra il possesso delle chiavi, non chi le possiede.

## Rete

`stamp`, `upgrade`, `certify` e `verify` contattano i calendari OpenTimestamps e due fonti indipendenti di intestazioni dei blocchi Bitcoin (blockstream.info e mempool.space), che devono concordare. Dietro un proxy HTTP, Node richiede la variabile `NODE_USE_ENV_PROXY=1`. `verify --offline` non usa la rete, ma senza intestazioni non può verificare gli ancoraggi. `verify --headers` usa invece intestazioni prese da una fonte propria.

## Codici d'uscita

| Codice | Significato |
|---|---|
| 0 | Nessun controllo non superato |
| 1 | `verify`: almeno un controllo non superato |
| 2 | Errore d'uso o dati mancanti, con un messaggio che spiega cosa fare |
| 3 | Errore inatteso |

## Licenza

Apache 2.0.

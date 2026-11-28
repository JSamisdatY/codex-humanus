# Protocollo Human-Origin — Specifica

```
Versione:   0.1 (bozza, draft-00)
Data:       28 novembre 2026
Stato:      BOZZA DI LAVORO — non stabile, non implementare in produzione
Licenza:    CC BY 4.0
```

## Sommario

Questo documento definisce il formato e le regole di verifica del **Certificato di Genesi** Human-Origin: un documento che lega il testo finale di un'opera a una catena di stati intermedi del documento, impegnati crittograficamente e ancorati nel tempo durante la scrittura, e a una dichiarazione firmata dall'autore.

Il certificato fornisce un'**evidenza di processo verificabile**. **Non** costituisce una prova che il testo sia stato pensato da un essere umano. I limiti del sistema sono descritti in `docs/threat-model.md`.

## Indice

1. Introduzione
2. Terminologia
3. Panoramica
4. Normalizzazione del testo
5. Hash e identificatori di algoritmo
6. Impegni crittografici
7. Catena di processo
8. Ancoraggi temporali
9. Profilo di Processo
10. Modalità di scrittura e dichiarazione degli strumenti
11. Livelli di garanzia
12. Il Certificato di Genesi
13. Firme
14. Procedura di verifica
15. Conservazione a lungo termine
16. Considerazioni sulla privacy
17. Considerazioni sulla sicurezza
18. Vettori di test
19. Questioni aperte
20. Riferimenti

---

## 1. Introduzione

### 1.1 Obiettivi

Il protocollo DEVE permettere a chiunque, anche a decenni di distanza, di verificare che:

1. un testo con un determinato contenuto esisteva entro una certa data;
2. quel testo è l'ultimo stato di una catena di stati intermedi, ancorati nel tempo durante la scrittura;
3. una persona identificata ha firmato una dichiarazione sul processo e sugli strumenti usati.

### 1.2 Requisiti di progetto

- **Privacy:** il testo dell'opera, le bozze e i dati grezzi di battitura NON DEVONO lasciare il dispositivo dell'autore, salvo una sua scelta esplicita di rivelazione.
- **Autonomia della verifica:** la verifica NON DEVE richiedere server del progetto, URL remoti o nodi blockchain attivi. Servono soltanto il certificato, il testo da verificare (facoltativo), questa specifica e librerie crittografiche standard.
- **Agilità crittografica:** ogni hash e ogni firma DEVE dichiarare il proprio algoritmo.
- **Durata:** il formato DEVE restare leggibile come JSON semplice da strumenti generici.

### 1.3 Fuori ambito

Opere non testuali, attestazione hardware del dispositivo, certificazione retroattiva di opere scritte prima dell'adozione dello strumento.

## 2. Terminologia

Le parole chiave **DEVE**, **NON DEVE**, **DOVREBBE**, **NON DOVREBBE** e **PUÒ** vanno interpretate come gli equivalenti di MUST, MUST NOT, SHOULD, SHOULD NOT e MAY descritti in RFC 2119 e RFC 8174, quando compaiono in grassetto o in maiuscolo.

| Termine | Definizione |
|---|---|
| **Autore** | La persona che scrive l'opera e firma il certificato |
| **Client** | Il software che accompagna la scrittura e produce la catena di processo |
| **Stato** | Il contenuto completo del documento in un dato istante, normalizzato (§4) |
| **Evento** | Una singola modifica al documento (inserimento, cancellazione, spostamento, incollaggio) |
| **Anello** | Un elemento della catena di processo che impegna uno stato e riassume gli eventi dall'anello precedente |
| **Catena di processo** | La sequenza ordinata degli anelli |
| **Impegno** | Un valore che lega crittograficamente a un dato senza rivelarlo (§6) |
| **Ancoraggio** | Una prova, rilasciata da un terzo, che un hash esisteva entro una certa data (§8) |
| **Testimone** | Un terzo che controfirma il certificato (livello L3) |
| **Verificatore** | Chiunque esegua la procedura del §14 |

## 3. Panoramica

```
 scrittura (sul dispositivo dell'autore)                    pubblico
 ───────────────────────────────────────                    ────────

 eventi ──► stato S1 ──► anello A1 ──┐
 eventi ──► stato S2 ──► anello A2 ──┼──► ancoraggio (ogni ora/giorno)
 eventi ──► stato S3 ──► anello A3 ──┘          │
   ...                                          │
 eventi ──► stato Sn ──► anello An ─────────────┤
                                                ▼
                         Certificato di Genesi (firmato)
                         ├─ hash del testo finale (= Sn)
                         ├─ hash dell'ultimo anello
                         ├─ prove di ancoraggio incorporate
                         ├─ Profilo di Processo aggregato
                         ├─ modalità e strumenti dichiarati
                         └─ livello di garanzia
```

Gli stati intermedi e gli eventi restano sul dispositivo. Nel certificato compaiono solo impegni con salt, hash degli anelli e statistiche aggregate.

## 4. Normalizzazione del testo

Prima di qualsiasi hash o impegno, un testo DEVE essere normalizzato così:

1. se il testo inizia con un BOM (U+FEFF), il BOM iniziale viene rimosso; un U+FEFF in altre posizioni resta;
2. tutte le sequenze di fine riga (`CR LF`, `CR`) sostituite da `LF` (U+000A); `CR LF` conta come una sola fine riga;
3. forma di normalizzazione Unicode **NFC**;
4. codifica **UTF-8**.

Un testo che contiene surrogati UTF-16 isolati (o, in UTF-8, sequenze non valide) non è testo Unicode valido e DEVE essere rifiutato, non corretto.

Il client NON DEVE applicare altre trasformazioni (rimozione di spazi, maiuscole, punteggiatura).

> **Nota.** Questa forma è adatta al testo semplice e al Markdown. La normalizzazione di formati ricchi (DOCX, ODT, EPUB) è una questione aperta (§19).

## 5. Hash e identificatori di algoritmo

### 5.1 Algoritmi

| Identificatore | Algoritmo | Riferimento | Stato |
|---|---|---|---|
| `sha256` | SHA-256 | FIPS 180-4 | OBBLIGATORIO |
| `sha3-256` | SHA3-256 | FIPS 202 | OBBLIGATORIO |

### 5.2 Digest multiplo

Ogni hash pubblicato in un certificato DEVE essere rappresentato come **digest multiplo**: un oggetto JSON che contiene il risultato di entrambi gli algoritmi obbligatori, in esadecimale minuscolo.

```json
{
  "sha256":   "<64 caratteri esadecimali>",
  "sha3-256": "<64 caratteri esadecimali>"
}
```

Un verificatore DEVE controllare tutti gli algoritmi che conosce tra quelli presenti, e DEVE considerare non valido il digest se anche uno solo non corrisponde. Versioni future della specifica POSSONO aggiungere algoritmi.

### 5.3 Separazione dei domini

Per evitare che un hash calcolato per uno scopo venga riutilizzato per un altro, ogni hash del protocollo DEVE essere calcolato su:

```
etichetta_dominio || 0x00 || dati
```

dove `etichetta_dominio` è una stringa ASCII della forma `human-origin/v0/<uso>`. Etichette definite:

| Etichetta | Uso |
|---|---|
| `human-origin/v0/text` | Testo finale normalizzato |
| `human-origin/v0/commit` | Impegno su uno stato intermedio |
| `human-origin/v0/events` | Riassunto degli eventi di un anello |
| `human-origin/v0/link` | Anello della catena |
| `human-origin/v0/key` | Identificativo delle chiavi dell'autore (§13.1) |
| `human-origin/v0/proof` | Messaggio firmato dalle prove (§13.2) |

> **Nota.** Il prefisso `v0` indica che i valori non sono ancora stabili. Diventerà `v1` con la prima versione stabile della specifica.

## 6. Impegni crittografici

Uno stato intermedio NON DEVE mai essere pubblicato con un hash semplice: chi indovinasse una bozza breve potrebbe confermarla. Si usa invece un **impegno con salt**:

```
salt    = 32 byte casuali, generati con un generatore crittograficamente sicuro
impegno = H("human-origin/v0/commit" || 0x00 || salt || stato_normalizzato)
```

calcolato con entrambi gli algoritmi del §5.1. Il client DEVE conservare in locale il salt e lo stato di ogni impegno, se l'autore vuole poterli **rivelare** in seguito (§12.7). Un salt DEVE essere usato una sola volta.

## 7. Catena di processo

### 7.1 Struttura di un anello

Un anello è un oggetto JSON:

```json
{
  "seq": 42,
  "prev": { "sha256": "...", "sha3-256": "..." },
  "declaredTime": "2026-11-28T15:04:05Z",
  "state": { "sha256": "...", "sha3-256": "..." },
  "events": { "sha256": "...", "sha3-256": "..." },
  "stats": {
    "inserted": 312,
    "deleted": 87,
    "moved": 0,
    "pasted": 0,
    "activeSeconds": 640
  }
}
```

| Campo | Contenuto |
|---|---|
| `seq` | Numero progressivo, a partire da 0 |
| `prev` | Digest multiplo dell'anello precedente; `null` solo per `seq = 0` |
| `declaredTime` | Ora dichiarata dal client (RFC 3339, in UTC con suffisso `Z`). **Indicativa**: vale solo se confermata da un ancoraggio |
| `state` | Impegno (§6) sullo stato del documento alla chiusura dell'anello |
| `events` | Hash del registro locale degli eventi dell'anello, con etichetta `human-origin/v0/events` |
| `stats` | Contatori aggregati dell'anello (caratteri inseriti, cancellati, spostati, incollati; secondi di attività) |

Regole di forma:
- un anello DEVE contenere esattamente i sei campi della tabella, e `stats` esattamente i cinque contatori dell'esempio (`inserted`, `deleted`, `moved`, `pasted`, `activeSeconds`); campi non previsti rendono l'anello non valido;
- `seq` e tutti i contatori DEVONO essere interi non negativi rappresentabili esattamente in JSON (al massimo 2^53 − 1);
- `declaredTime` DOVREBBE essere non decrescente lungo la catena. Un client conforme NON DEVE produrre date che tornano indietro; un verificatore che le trova lo segnala come **avviso**, non come errore, perché le date dichiarate non hanno valore probatorio.

### 7.2 Hash dell'anello

```
hash_anello = H("human-origin/v0/link" || 0x00 || JCS(anello))
```

dove `JCS` è la canonicalizzazione JSON definita in RFC 8785.

### 7.3 Chiusura degli anelli

Il client DOVREBBE chiudere un anello:
- a ogni salvataggio esplicito;
- dopo una pausa di scrittura superiore a una soglia (valore indicativo: 5 minuti);
- comunque almeno ogni 30 minuti di attività.

### 7.4 Registro locale degli eventi

Il registro degli eventi di un anello resta sul dispositivo dell'autore. Il suo hash compare nell'anello (campo `events`), quindi il registro DEVE essere serializzato in modo deterministico: un perito deve poterne ricalcolare l'hash in caso di rivelazione (§12.7).

**Formato di riferimento (v0).** Il registro è la codifica UTF-8 della forma JCS di:

```json
{
  "format": "human-origin/events/v0",
  "source": "<identificativo del client, per esempio codex-humanus-cli/0.1.0>",
  "events": [ ... ]
}
```

Tipi di evento:

| `type` | Campi | Significato |
|---|---|---|
| `insert` | `t`, `pos`, `length`, `origin` | Inserimento di `length` caratteri alla posizione `pos`. `origin` è `typed`, `paste`, `dictation` oppure `other` |
| `delete` | `t`, `pos`, `length` | Cancellazione di `length` caratteri dalla posizione `pos` |
| `move` | `t`, `from`, `to`, `length` | Spostamento di un blocco di `length` caratteri |
| `snapshot` | `t`, `inserted`, `deleted` | Evento sommario, per i client che osservano solo le versioni salvate di un file e non le singole modifiche: caratteri inseriti e cancellati rispetto allo stato precedente |

- `t` è l'istante dell'evento in millisecondi dall'1/1/1970 UTC; gli eventi sono in ordine di `t` non decrescente.
- Posizioni e lunghezze sono in **caratteri Unicode** (punti di codice) dello stato normalizzato (§4).
- Il registro NON contiene il testo: il contenuto si ricava dagli stati, se l'autore li rivela.
- Un client PUÒ aggiungere tipi di evento propri, con nome che inizia per `x-`.

**Coerenza con i contatori.** I contatori `stats` dell'anello (§7.1) DEVONO corrispondere al registro:

| Contatore | Calcolo |
|---|---|
| `inserted` | Somma di `length` degli `insert` più somma di `inserted` degli `snapshot` |
| `deleted` | Somma di `length` dei `delete` più somma di `deleted` degli `snapshot` |
| `moved` | Somma di `length` dei `move` |
| `pasted` | Somma di `length` degli `insert` con `origin` uguale a `paste` |
| `activeSeconds` | Somma, arrotondata per difetto al secondo, degli intervalli tra eventi consecutivi dell'anello che non superano 300 secondi. Con soli eventi `snapshot` vale 0, perché l'attività non è osservabile |

> **Nota sulla privacy.** Gli istanti `t` sono dati comportamentali. Rivelare il registro a un perito è una scelta dell'autore, distinta dal rivelare gli stati; per molti scopi bastano gli stati.

### 7.5 Anello finale

L'ultimo anello di una catena DEVE avere come `state` un impegno sul testo finale. Il certificato contiene inoltre l'hash semplice del testo finale (§12.4) e il salt dell'ultimo impegno, così che il verificatore possa controllare il legame tra testo e catena.

## 8. Ancoraggi temporali

### 8.1 Cosa si ancora

Si ancora l'**hash di un anello**. Grazie al campo `prev`, ancorare un anello prova l'esistenza di tutta la catena che lo precede.

### 8.2 Frequenza e distribuzione

Per il livello L2 e superiori, il client DEVE ancorare la catena durante la scrittura e DOVREBBE ancorarla almeno ogni ora di attività. Gli ancoraggi DEVONO essere richiesti mentre si scrive, non ricostruiti alla fine.

Un verificatore considera **ben distribuiti** gli ancoraggi di una catena se:

1. per ogni **giorno di attività** D, cioè ogni data UTC in cui cade il `declaredTime` di almeno un anello, esiste un ancoraggio verificato su un anello con `seq` maggiore o uguale a quello dell'ultimo anello dichiarato in D, con data attestata anteriore all'inizio del giorno D più 48 ore;
2. esiste un ancoraggio verificato sull'anello finale.

Il margine di 48 ore assorbe i ritardi di conferma di Bitcoin e i cambi di fuso orario. La regola garantisce che le date dichiarate di ogni giorno di lavoro siano confermate, con lo scarto massimo di un giorno, da una prova indipendente.

### 8.3 Metodi

| Identificatore | Metodo | Ruolo | Stato in questa versione |
|---|---|---|---|
| `opentimestamps` | Prova OpenTimestamps ancorata su Bitcoin | Ancoraggio pubblico e decentralizzato | Definito (§8.5) |
| `rfc3161` | Marca temporale RFC 3161, preferibilmente da un prestatore qualificato eIDAS | Ancoraggio con valore legale nell'UE | Da definire |

Il certificato DEVE contenere almeno un ancoraggio `opentimestamps` per l'anello finale e DOVREBBE contenerne anche uno `rfc3161`.

### 8.4 Struttura di un ancoraggio

```json
{
  "seq": 42,
  "link": { "sha256": "...", "sha3-256": "..." },
  "method": "opentimestamps",
  "proof": "u<prova completa in multibase base64url>"
}
```

| Campo | Contenuto |
|---|---|
| `seq` | Numero dell'anello ancorato |
| `link` | Digest multiplo dell'anello ancorato (§7.2) |
| `method` | Metodo di ancoraggio (§8.3) |
| `proof` | Prova completa, nel formato del metodo, codificata in multibase base64url (§12.3) |

La data attestata NON compare come campo a sé: il verificatore DEVE ricavarla dalla prova.

### 8.5 OpenTimestamps

**Cosa si marca.** La sequenza di byte marcata è quella su cui si calcola l'hash dell'anello:

```
"human-origin/v0/link" || 0x00 || JCS(anello)
```

Per questo la prova OpenTimestamps ha come operazione iniziale SHA-256 e come impronta iniziale esattamente `link.sha256`. Il verificatore DEVE controllarlo.

**Formato.** `proof` contiene un file di prova OpenTimestamps completo (*detached timestamp file*, versione 1 del formato): intestazione magica, versione, operazione iniziale, impronta iniziale, albero delle operazioni e delle attestazioni.

**Operazioni ammesse:**

| Operazione | Codice |
|---|---|
| `append` (aggiunge byte in coda) | `0xf0` |
| `prepend` (aggiunge byte in testa) | `0xf1` |
| `sha256` | `0x08` |
| `ripemd160` | `0x03` |
| `keccak256` | `0x67` |

Una prova che contiene altre operazioni, in particolare `sha1` (vulnerabile alle collisioni), DEVE essere rifiutata per intero. Valgono i limiti del formato: argomenti e messaggi intermedi di al massimo 4096 byte, profondità dell'albero di al massimo 256 livelli.

**Attestazioni:**

| Attestazione | Trattamento |
|---|---|
| Blocco Bitcoin (altezza h) | Verificata: il messaggio a quel punto dell'albero, di 32 byte, DEVE coincidere con il campo *merkle root* dell'intestazione del blocco h, nell'ordine dei byte interno di Bitcoin |
| In attesa (URL di un calendario) | Ignorata dalla verifica; serve solo per completare la prova |
| Altre (per esempio Litecoin) | Ignorate |

Una prova DEVE contenere almeno un'attestazione Bitcoin verificata. Se ne contiene più di una, vale quella con la data più antica.

**Data attestata.** È il campo `time` dell'intestazione del blocco. La regola di consenso di Bitcoin ammette che sia avanti fino a 2 ore rispetto al momento reale: il verificatore DOVREBBE presentarla come "esisteva entro questa data, con una tolleranza di circa 2 ore".

**Intestazioni dei blocchi.** Il verificatore DEVE procurarsi l'intestazione di 80 byte del blocco h da una fonte di cui si fida (un nodo Bitcoin proprio, un archivio delle intestazioni, oppure almeno due servizi indipendenti che concordano). Le intestazioni NON fanno parte del certificato.

**Creazione.** Per non rivelare l'impronta dell'anello ai calendari, il client DEVE aggiungere un valore casuale di almeno 16 byte (`append`) e ricalcolare SHA-256 prima dell'invio, come fa il client di riferimento di OpenTimestamps. Il client DOVREBBE inviare l'impronta ad almeno due calendari indipendenti.

### 8.6 Privacy degli ancoraggi

Il client NON DEVE inviare ai servizi di ancoraggio altro che hash. OpenTimestamps aggrega gli hash ricevuti in alberi Merkle, così che sulla blockchain compaia solo una radice comune a molti utenti.

## 9. Profilo di Processo

### 9.1 Natura del profilo

Il Profilo di Processo è una **descrizione aggregata** del processo di scrittura. NON è un punteggio, NON contiene soglie e NON DEVE essere presentato come un giudizio sull'umanità dell'autore.

### 9.2 Metriche (provvisorie)

Le metriche si calcolano dalla catena (contatori e date dichiarate degli anelli) e dal testo finale:

| Metrica | Calcolo |
|---|---|
| `observation` | `events` se il client ha registrato le singole modifiche, `snapshots` se ha osservato solo le versioni salvate (solo eventi `snapshot`, §7.4) |
| `links` | Numero di anelli |
| `anchors` | Numero di ancoraggi |
| `sessions` | 1 più il numero di intervalli superiori a 30 minuti tra i `declaredTime` di anelli consecutivi |
| `activeHours` | Somma degli `activeSeconds` diviso 3600, arrotondata all'intero più vicino. Omessa con `observation` uguale a `snapshots` |
| `charsInserted` / `charsDeleted` | Somma dei contatori `inserted` e `deleted` |
| `ratioWrittenToFinal` | `charsInserted` diviso il numero di caratteri del testo finale normalizzato, arrotondato a due decimali; omessa se il testo finale è vuoto |
| `pastedShare` | Quota dei caratteri inseriti tramite incollaggio (`pasted` diviso `inserted`), in punti percentuali interi. Omessa con `observation` uguale a `snapshots` |
| `nonLinearEdits` | Modifiche avvenute lontano dal punto di scrittura più recente. Richiede gli eventi; metodo di calcolo da definire |
| `blockMoves` | Spostamenti di blocchi di testo (numero di eventi `move`). Richiede gli eventi |

Una metrica che il client non può osservare DEVE essere **omessa**, non impostata a zero: zero significherebbe "osservato e assente". Le date del primo e dell'ultimo ancoraggio non fanno parte del profilo: il verificatore le ricava dalle prove (§14).

L'elenco è provvisorio: le metriche vanno validate sperimentalmente (§19).

### 9.3 Regole di privacy

- I valori DEVONO essere arrotondati come indicato e NON DEVONO permettere di ricostruire i tempi di battitura.
- Il profilo NON DEVE contenere intervalli tra tasti, distribuzioni dettagliate o altri dati biometrici grezzi.

## 10. Modalità di scrittura e dichiarazione degli strumenti

### 10.1 Modalità

L'autore DEVE dichiarare una o più modalità:

| Identificatore | Significato |
|---|---|
| `keyboard` | Composizione diretta alla tastiera |
| `manuscript-transcription` | Trascrizione da un manoscritto dell'autore |
| `dictation` | Dettatura vocale |
| `assistive` | Tecnologie assistive |
| `mixed` | Combinazione delle precedenti |

Per `manuscript-transcription` il client DOVREBBE permettere di ancorare nel tempo le scansioni delle pagine manoscritte, con lo stesso meccanismo di impegno del §6.

Un verificatore NON DEVE trattare le modalità diverse da `keyboard` come indizi di minore autenticità.

### 10.2 Strumenti dichiarati

Il certificato contiene un elenco di strumenti di supporto dichiarati dall'autore:

```json
{
  "category": "ai-assistant",
  "name": "<nome dello strumento>",
  "purpose": "verifica di date e citazioni",
  "extent": "consultation"
}
```

| `category` | Esempi |
|---|---|
| `spellcheck` | Correttori ortografici e grammaticali |
| `search` | Motori di ricerca, enciclopedie |
| `translation` | Traduzione di citazioni o passi |
| `ai-assistant` | Assistenti basati su IA |
| `other` | Altro |

| `extent` | Significato |
|---|---|
| `consultation` | Consultato, nessun testo copiato nell'opera |
| `suggestions` | Suggerimenti puntuali accettati o rifiutati dall'autore |
| `generated-passages` | Passi generati inclusi nell'opera (da specificare nel campo `purpose`) |

## 11. Livelli di garanzia

| Livello | Requisiti minimi |
|---|---|
| **L0** — Autodichiarazione | Certificato firmato con hash del testo finale e almeno un ancoraggio dell'hash. Catena di processo assente o non verificata |
| **L1** — Processo registrato | L0 + catena di processo completa e coerente (§14.4), con anello finale legato al testo |
| **L2** — Processo ancorato | L1 + ancoraggi distribuiti durante la scrittura secondo il §8.2 |
| **L3** — Processo testimoniato | L2 + almeno una controfirma valida di un testimone (§13.3) |

Il livello dichiarato nel certificato è quello rivendicato dall'autore. Il verificatore DEVE calcolare il livello **effettivamente verificato** e mostrare quello, segnalando eventuali differenze.

## 12. Il Certificato di Genesi

### 12.1 Involucro

Il certificato è una **W3C Verifiable Credential 2.0** serializzata in JSON. Il primo elemento di `@context` DEVE essere `https://www.w3.org/ns/credentials/v2`, come richiesto dallo standard. Il vocabolario di Human-Origin DEVE essere incluso **come oggetto** nel `@context` (non come URL), così che il certificato non dipenda da risorse remote.

> **Nota.** Il contesto `credentials/v2` è un URL ben noto, ma un verificatore DEVE poter controllare firme e prove anche trattando il certificato come JSON semplice, senza elaborazione JSON-LD. Vedi §19.

### 12.2 Esempio (illustrativo, valori fittizi)

```json
{
  "@context": [
    "https://www.w3.org/ns/credentials/v2",
    { "@vocab": "https://w3id.org/human-origin/v0#" }
  ],
  "type": ["VerifiableCredential", "HumanOriginCertificate"],
  "specVersion": "0.1",
  "issuer": {
    "id": "urn:human-origin:key:<identificativo delle chiavi, §13.1>",
    "name": "<nome o pseudonimo dell'autore>",
    "publicKeys": {
      "ed25519": "u<chiave pubblica in base64url>",
      "slh-dsa-sha2-128s": "u<chiave pubblica in base64url>"
    }
  },
  "validFrom": "2026-11-28T18:00:00Z",
  "credentialSubject": {
    "work": {
      "title": "<titolo>",
      "language": "it",
      "isbn": null,
      "text": { "sha256": "...", "sha3-256": "..." },
      "length": { "characters": 48210 }
    },
    "process": {
      "chainHead": { "sha256": "...", "sha3-256": "..." },
      "chainLength": 412,
      "finalStateSalt": "u<salt in base64url>",
      "anchors": [ { "...": "vedi §8.4" } ]
    },
    "profile": { "...": "vedi §9.2" },
    "modes": ["keyboard"],
    "tools": [ { "...": "vedi §10.2" } ],
    "claimedLevel": "L2",
    "declaration": "Dichiaro sotto la mia responsabilità che il processo documentato corrisponde al mio lavoro di scrittura e che gli strumenti di supporto usati sono quelli elencati."
  },
  "proof": [ { "...": "vedi §13" } ]
}
```

### 12.3 Regole di forma

Un certificato conforme a questa versione:

- ha `@context` esattamente uguale a quello dell'esempio e `type` uguale a `["VerifiableCredential", "HumanOriginCertificate"]`;
- ha `specVersion` uguale a `"0.1"`;
- ha `validFrom` in formato RFC 3339, in UTC con suffisso `Z`;
- ha in `issuer` i campi `id` e `publicKeys` (§13.1) e, facoltativo, `name`;
- ha in `credentialSubject` i campi `work`, `process`, `profile`, `modes`, `tools`, `claimedLevel` e `declaration`;
- in `work` può avere `title`, `language`, `isbn` (stringa o `null`), `text` (digest multiplo) e `length` (con `characters`, intero non negativo);
- in `process` ha `chainHead` (digest multiplo), `chainLength` (intero positivo), `anchors` (elenco, anche vuoto in fase di bozza) e, facoltativo, `finalStateSalt`;
- ha `modes` non vuoto e senza ripetizioni, con i valori del §10.1;
- ha in ogni strumento di `tools` tutti e quattro i campi del §10.2;
- ha `claimedLevel` tra `L0`, `L1`, `L2`, `L3`, e `declaration` non vuota.

Tutti i valori binari (salt, chiavi, firme) sono codificati in **multibase base64url senza padding**: il carattere `u` seguito dalla codifica base64url (RFC 4648, §5). Un verificatore DEVE rifiutare codifiche non canoniche.

Campi non previsti NON rendono il certificato non valido, ma il verificatore DEVE segnalarli come avviso: sono comunque coperti dalle firme.

### 12.4 Hash del testo finale

`work.text` è il digest multiplo del testo finale normalizzato, con etichetta `human-origin/v0/text`. A differenza degli stati intermedi, il testo finale è destinato alla pubblicazione e quindi non richiede salt.

### 12.5 Testo non ancora pubblicato

Se l'opera è inedita, l'autore PUÒ omettere `work.text` e pubblicare solo `chainHead` e gli ancoraggi; il collegamento con il testo si fa al momento della pubblicazione, rivelando il salt dell'ultimo impegno.

### 12.6 Catena di custodia editoriale

Un editor, un traduttore o un editore PUÒ emettere un **certificato di revisione** che fa riferimento al certificato precedente (campo `previousCertificate`, con digest multiplo del certificato) e documenta le modifiche tra il testo dell'autore e la nuova versione. Il formato dettagliato è una questione aperta (§19).

### 12.7 Rivelazione differita

Per dimostrare a un perito che una bozza intermedia corrisponde a un anello, l'autore consegna lo stato, il salt e, se richiesto, il registro locale degli eventi. Il perito ricalcola l'impegno (§6) e l'hash degli eventi (§7.4) e li confronta con l'anello. La rivelazione NON modifica il certificato.

### 12.8 Copia leggibile

Il client DOVREBBE produrre anche una copia del certificato in **PDF/A-3** (ISO 19005-3), leggibile da una persona, con il JSON del certificato incorporato come file allegato. In caso di discordanza, fa fede il JSON.

## 13. Firme

### 13.1 Chiavi dell'autore

L'autore ha due coppie di chiavi:

| Identificatore | Algoritmo | Riferimento | Chiave pubblica | Ruolo |
|---|---|---|---|---|
| `ed25519` | Ed25519 | RFC 8032 | 32 byte | Firma classica, compatta e diffusa |
| `slh-dsa-sha2-128s` | SLH-DSA-SHA2-128s | FIPS 205 | 32 byte | Firma post-quantistica basata solo su funzioni di hash |

Le chiavi pubbliche sono incorporate nel certificato in `issuer.publicKeys`, codificate in multibase base64url (§12.3).

L'**identificativo delle chiavi** è:

```
keyId     = SHA-256("human-origin/v0/key" || 0x00 || JCS(publicKeys))   in esadecimale minuscolo
issuer.id = "urn:human-origin:key:" || keyId
```

L'identificativo serve a riconoscere l'autore tra certificati diversi; la sicurezza delle firme non dipende da esso, perché le firme si verificano con le chiavi incorporate. Il verificatore DEVE ricalcolare `keyId` e rifiutare un certificato in cui non coincide.

Le chiavi segrete NON DEVONO mai lasciare il dispositivo dell'autore.

### 13.2 Prove

Il campo `proof` è un elenco che DEVE contenere **esattamente una prova per ciascuna suite** della tabella seguente. **Entrambe** DEVONO essere valide: così un certificato resta sicuro finché almeno uno dei due algoritmi non è stato violato.

| `cryptosuite` | Algoritmo | `verificationMethod` |
|---|---|---|
| `human-origin-ed25519-jcs-v0` | Ed25519 | `issuer.id` seguito da `#ed25519` |
| `human-origin-slh-dsa-sha2-128s-jcs-v0` | SLH-DSA-SHA2-128s | `issuer.id` seguito da `#slh-dsa-sha2-128s` |

Ogni prova ha questa forma:

```json
{
  "type": "DataIntegrityProof",
  "cryptosuite": "human-origin-ed25519-jcs-v0",
  "created": "2026-11-28T18:00:00Z",
  "verificationMethod": "urn:human-origin:key:<keyId>#ed25519",
  "proofPurpose": "assertionMethod",
  "proofValue": "u<firma in base64url>"
}
```

**Messaggio firmato.** Detti `documento` il certificato privo del campo `proof` e `configurazione` la prova priva del campo `proofValue`:

```
M = JCS({ "document": documento, "proof": configurazione })
```

- **Ed25519:** si firma `"human-origin/v0/proof" || 0x00 || M`.
- **SLH-DSA:** si firma `M` con la variante "pura" di FIPS 205 e la stringa di contesto `"human-origin/v0/proof"`. Sono ammesse sia la variante con casualità aggiuntiva sia quella deterministica: si verificano allo stesso modo.

Ogni prova copre così l'intero certificato e la propria configurazione, ma non le altre prove: le due prove sono indipendenti e si possono rinnovare separatamente.

> **Nota.** La struttura riprende quella di W3C Data Integrity e della suite `eddsa-jcs-2022`, ma con nomi di suite propri: la compatibilità esatta con `eddsa-jcs-2022` e una suite standard per SLH-DSA sono questioni aperte (§19).

### 13.3 Identità

- L'autore PUÒ legare la propria chiave a un'identità forte (SPID, CIE, wallet europeo EUDI, firma qualificata eIDAS) tramite un'attestazione separata.
- Sono ammessi gli pseudonimi. Un certificato pseudonimo DEVE essere presentato come tale.

### 13.4 Controfirme dei testimoni (L3)

Un testimone firma il digest multiplo del certificato dell'autore, aggiungendo:
- il proprio ruolo (`editor`, `publisher`, `institution`, `tutor`, `other`);
- una dichiarazione su cosa ha osservato (per esempio "ho seguito le bozze dal marzo al settembre 2026");
- le proprie firme, con le stesse regole dei §13.1 e §13.2.

## 14. Procedura di verifica

Un verificatore esegue i passi seguenti e produce un **rapporto**, non un verdetto.

1. **Formato:** il certificato è JSON valido, conforme a questa specifica, con `specVersion` riconosciuta.
2. **Firme dell'autore:** `issuer.id` corrisponde alle chiavi incorporate ed entrambe le prove del §13.2 sono valide.
3. **Testo (se fornito):** il testo viene normalizzato (§4) e il suo digest multiplo coincide con `work.text`.
4. **Catena (L1+):** se l'autore fornisce la catena, ogni anello ha `seq` consecutivo, `prev` uguale all'hash dell'anello precedente, e l'hash dell'ultimo anello coincide con `chainHead`. L'impegno finale, ricalcolato con `finalStateSalt` e il testo, coincide con lo `state` dell'ultimo anello.
5. **Ancoraggi:** ogni prova è completa e valida (§8.5), e l'anello finale (`seq` uguale a `chainLength − 1`, `link` uguale a `chainHead`) ha almeno un ancoraggio verificato. Una prova senza intestazione del blocco disponibile rende il passo `not-checked`; una prova non valida lo rende `failed`.
6. **Distribuzione temporale (L2+):** con la catena a disposizione, il `link` di ogni ancoraggio coincide con l'hash dell'anello `seq`, e gli ancoraggi sono ben distribuiti (§8.2).
7. **Testimoni (L3):** ogni controfirma è valida.
8. **Livello verificato:** il livello più alto i cui requisiti (§11) sono tutti soddisfatti.

Ogni passo ha uno di questi esiti:

| Esito | Significato |
|---|---|
| `ok` | Controllo eseguito e superato |
| `failed` | Controllo eseguito e non superato |
| `not-checked` | Controllo non eseguito perché mancano i dati (per esempio il testo o la catena non sono stati forniti) |
| `not-supported` | Controllo non eseguito perché il verificatore non lo implementa ancora |

Un verificatore NON DEVE considerare soddisfatti i requisiti di un livello che dipendono da un passo con esito diverso da `ok`.

Il rapporto DEVE mostrare: livello verificato, date provate dagli ancoraggi, Profilo di Processo, modalità e strumenti dichiarati, esito di ogni passo. Il rapporto NON DEVE contenere formule come "umano", "non umano", "probabilmente generato" o punteggi.

## 15. Conservazione a lungo termine

- **Rinnovo delle prove:** prima che un algoritmo di hash o di firma sia considerato indebolito, le prove DOVREBBERO essere rinnovate aggiungendo una nuova marca temporale sull'insieme delle prove esistenti, secondo RFC 4998 (Evidence Record Syntax).
- **Intestazioni dei blocchi:** un verificatore del futuro ha bisogno solo delle intestazioni dei blocchi Bitcoin, dati piccoli e ampiamente replicati.
- **Archiviazione della specifica:** ogni versione di questa specifica e del verificatore di riferimento DEVE essere depositata in almeno due archivi indipendenti (per esempio Software Heritage e Zenodo).
- **Deposito sigillato (facoltativo):** l'autore PUÒ depositare bozze, salt e registri degli eventi cifrati presso un'istituzione di conservazione, con apertura dopo un periodo stabilito.

## 16. Considerazioni sulla privacy

- Il testo, le bozze e il registro degli eventi restano sul dispositivo dell'autore.
- Gli stati intermedi sono pubblicati solo come impegni con salt (§6).
- Il Profilo di Processo contiene solo valori aggregati e arrotondati (§9.3).
- Sulle blockchain compaiono solo radici Merkle aggregate da OpenTimestamps; nessun dato personale, neppure in forma di hash.
- Nome, pseudonimo e certificato restano fuori dalle blockchain e possono essere ritirati dall'autore; gli ancoraggi già registrati non permettono di risalire a lui.
- Lo strumento DEVE essere usato su base volontaria e i dati appartengono all'autore. Vedi anche `docs/threat-model.md`, minaccia T18.

## 17. Considerazioni sulla sicurezza

Il dispositivo dell'autore non è considerato affidabile: tutto ciò che il client registra può essere falsificato. Il protocollo non impedisce la trascrizione di un testo generato (minacce T3 e T4 del threat model); ne aumenta il costo con l'ancoraggio continuo e affida il resto alla responsabilità personale dell'autore e ai testimoni L3. Le date dichiarate dal client (`declaredTime`) non hanno valore probatorio. Per l'analisi completa: `docs/threat-model.md`.

## 18. Vettori di test

I vettori di test sono in `spec/test-vectors/`:

| File | Copre |
|---|---|
| `v0-core.json` | Normalizzazione (§4), separazione dei domini (§5.3), impegni (§6), JCS (§7.2), catena di processo (§7) |
| `v0-certificate.json` | Chiavi e identificativo (§13.1), certificato (§12), prove Ed25519 e SLH-DSA deterministiche (§13.2) |
| `v0-anchor-real.json` | Ancoraggio reale (§8.5): l'ultimo anello della catena di `v0-core.json`, confermato su Bitcoin nel blocco 977958, con l'intestazione del blocco |

Sono generati dall'implementazione di riferimento (`packages/core`, comando `npm run vectors`) e controllati dai suoi test. Gli hash SHA-256 e SHA3-256 dell'implementazione sono confrontati con un'implementazione indipendente. I salt e i semi delle chiavi dei vettori sono fissi e valgono **solo per i test**.

Per gli ancoraggi, i test della libreria usano prove e intestazioni di blocco sintetiche (valide solo per i test) e il vettore reale `v0-anchor-real.json`. L'intestazione del blocco in quel vettore proviene da due servizi indipendenti che concordano; chi lo usa DOVREBBE confrontarla con una fonte propria, per esempio un nodo Bitcoin. Il lettore del formato OpenTimestamps è stato confrontato con le prove di esempio del client di riferimento e con le intestazioni reali dei blocchi Bitcoin. Restano da produrre i vettori delle controfirme dei testimoni.

**Nessun valore degli esempi nel testo di questa bozza va usato come vettore di test.**

## 19. Questioni aperte

1. **Contesto JSON-LD:** il contesto `credentials/v2` è un URL remoto; va incorporato, o fissato tramite hash con il meccanismo `relatedResource` / `digestSRI` di VC 2.0?
2. **Firme e suite standard:** la versione 0.1 usa suite proprie (§13.2). Va verificata la compatibilità con `eddsa-jcs-2022` sui vettori di test ufficiali W3C, e seguita l'eventuale standardizzazione di una suite Data Integrity per SLH-DSA. Va anche confermata la parametrizzazione SLH-DSA-SHA2-128s (firma di 7856 byte, firma lenta, verifica rapida) rispetto alle varianti "f" (firma più veloce ma di 17 088 byte).
3. **Formati ricchi:** come normalizzare DOCX, ODT ed EPUB in modo stabile?
4. **Registro locale degli eventi:** formato deterministico di riferimento (§7.4).
5. **Metriche del Profilo di Processo:** quali sono informative e difficili da simulare? Serve una validazione sperimentale.
6. **Certificati di revisione:** formato della catena di custodia editoriale (§12.6) e confronto tollerante tra versioni.
7. **Identificatori delle chiavi:** schema `urn:human-origin:key:` o un metodo DID? I metodi DID rischiano di non durare 25 anni.
8. **Successione e revoca delle chiavi** su orizzonti lunghi.
9. **Certificazione retroattiva** di opere già scritte (cronologie Git o Google Docs): come livello separato?
10. **Esportazione C2PA:** mappatura del certificato in un'asserzione C2PA per EPUB e PDF.

## 20. Riferimenti

### Normativi

- RFC 2119, RFC 8174 — Parole chiave per i requisiti.
- RFC 8259 — Il formato JSON.
- RFC 8785 — JSON Canonicalization Scheme (JCS).
- RFC 3339 — Date e orari su Internet.
- RFC 8032 — Ed25519.
- RFC 3161 — Time-Stamp Protocol.
- RFC 4998 — Evidence Record Syntax.
- FIPS 180-4 — SHA-256.
- FIPS 202 — SHA-3.
- FIPS 205 — SLH-DSA.
- Unicode Standard Annex #15 — Forme di normalizzazione Unicode.
- W3C Verifiable Credentials Data Model 2.0.

### Informativi

- W3C Data Integrity EdDSA Cryptosuites (suite `eddsa-jcs-2022`).
- FIPS 204 — ML-DSA.
- OpenTimestamps.
- Regolamento (UE) 910/2014 (eIDAS), art. 41, e successive modifiche.
- ISO 19005-3 — PDF/A-3.
- C2PA Technical Specification.
- `docs/threat-model.md` e `docs/analisi-critica.md` di questo repository.

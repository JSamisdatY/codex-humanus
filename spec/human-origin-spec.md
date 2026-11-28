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

> **Nota.** Il prefisso `v0` indica che i valori non sono ancora stabili. Diventerà `v1` con la prima versione stabile della specifica.

## 6. Impegni crittografici

Uno stato intermedio NON DEVE mai essere pubblicato con un hash semplice: chi indovinasse una bozza breve potrebbe confermarla. Si usa invece un **impegno con salt**:

```
salt    = 32 byte casuali, generati con un generatore crittograficamente sicuro
impegno = H("human-origin/v0/commit" || 0x00 || salt || stato_normalizzato)
```

calcolato con entrambi gli algoritmi del §5.1. Il client DEVE conservare in locale il salt e lo stato di ogni impegno, se l'autore vuole poterli **rivelare** in seguito (§12.6). Un salt DEVE essere usato una sola volta.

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

Il formato del registro locale degli eventi non fa parte della parte pubblica del protocollo, ma DEVE essere deterministico, perché il suo hash compare nell'anello e un perito deve poterlo ricalcolare in caso di rivelazione. Un formato di riferimento sarà definito in un documento separato.

### 7.5 Anello finale

L'ultimo anello di una catena DEVE avere come `state` un impegno sul testo finale. Il certificato contiene inoltre l'hash semplice del testo finale (§12.3) e il salt dell'ultimo impegno, così che il verificatore possa controllare il legame tra testo e catena.

## 8. Ancoraggi temporali

### 8.1 Cosa si ancora

Si ancora l'**hash di un anello**. Grazie al campo `prev`, ancorare un anello prova l'esistenza di tutta la catena che lo precede.

### 8.2 Frequenza

Per il livello L2 e superiori, il client DEVE ancorare la catena durante la scrittura: almeno un ancoraggio per ogni giorno di attività e DOVREBBE ancorarla ogni ora di attività. Gli ancoraggi DEVONO essere richiesti mentre si scrive, non ricostruiti alla fine.

### 8.3 Metodi

| Identificatore | Metodo | Ruolo |
|---|---|---|
| `opentimestamps` | Prova OpenTimestamps ancorata su Bitcoin | Ancoraggio pubblico e decentralizzato |
| `rfc3161` | Marca temporale RFC 3161, preferibilmente da un prestatore qualificato eIDAS | Ancoraggio con valore legale nell'UE |

Il certificato DEVE contenere almeno un ancoraggio `opentimestamps` per l'anello finale e DOVREBBE contenerne anche uno `rfc3161`.

### 8.4 Struttura di un ancoraggio

```json
{
  "seq": 42,
  "link": { "sha256": "...", "sha3-256": "..." },
  "method": "opentimestamps",
  "hashAlgorithm": "sha256",
  "proof": "<prova completa, codificata in base64>",
  "attestedTime": "2026-11-28T16:00:00Z"
}
```

Il campo `proof` DEVE contenere la **prova completa**: per OpenTimestamps il percorso fino all'attestazione nel blocco Bitcoin (non una prova "in attesa"), per RFC 3161 il token di marca temporale con la catena di certificati del prestatore. Il campo `attestedTime` è una comodità di lettura: il verificatore DEVE ricavare la data dalla prova.

### 8.5 Privacy degli ancoraggi

Il client NON DEVE inviare ai servizi di ancoraggio altro che hash. OpenTimestamps aggrega gli hash ricevuti in alberi Merkle, così che sulla blockchain compaia solo una radice comune a molti utenti.

## 9. Profilo di Processo

### 9.1 Natura del profilo

Il Profilo di Processo è una **descrizione aggregata** del processo di scrittura. NON è un punteggio, NON contiene soglie e NON DEVE essere presentato come un giudizio sull'umanità dell'autore.

### 9.2 Metriche (provvisorie)

| Metrica | Descrizione |
|---|---|
| `firstAnchoredTime` | Data del primo ancoraggio della catena |
| `lastAnchoredTime` | Data dell'ultimo ancoraggio |
| `activeHours` | Ore di attività totali, arrotondate all'ora |
| `sessions` | Numero di sessioni di scrittura |
| `links` | Numero di anelli |
| `anchors` | Numero di ancoraggi |
| `charsInserted` / `charsDeleted` | Caratteri inseriti e cancellati in totale |
| `ratioWrittenToFinal` | Caratteri scritti in totale diviso caratteri del testo finale |
| `pastedShare` | Quota del testo finale proveniente da incollaggi, arrotondata al punto percentuale |
| `nonLinearEdits` | Modifiche avvenute lontano dal punto di scrittura più recente |
| `blockMoves` | Spostamenti di blocchi di testo |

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
    "id": "urn:human-origin:key:<identificativo della chiave dell'autore>",
    "name": "<nome o pseudonimo dell'autore>"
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
      "finalStateSalt": "<base64>",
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

### 12.3 Hash del testo finale

`work.text` è il digest multiplo del testo finale normalizzato, con etichetta `human-origin/v0/text`. A differenza degli stati intermedi, il testo finale è destinato alla pubblicazione e quindi non richiede salt.

### 12.4 Testo non ancora pubblicato

Se l'opera è inedita, l'autore PUÒ omettere `work.text` e pubblicare solo `chainHead` e gli ancoraggi; il collegamento con il testo si fa al momento della pubblicazione, rivelando il salt dell'ultimo impegno.

### 12.5 Catena di custodia editoriale

Un editor, un traduttore o un editore PUÒ emettere un **certificato di revisione** che fa riferimento al certificato precedente (campo `previousCertificate`, con digest multiplo del certificato) e documenta le modifiche tra il testo dell'autore e la nuova versione. Il formato dettagliato è una questione aperta (§19).

### 12.6 Rivelazione differita

Per dimostrare a un perito che una bozza intermedia corrisponde a un anello, l'autore consegna lo stato, il salt e, se richiesto, il registro locale degli eventi. Il perito ricalcola l'impegno (§6) e l'hash degli eventi (§7.4) e li confronta con l'anello. La rivelazione NON modifica il certificato.

### 12.7 Copia leggibile

Il client DOVREBBE produrre anche una copia del certificato in **PDF/A-3** (ISO 19005-3), leggibile da una persona, con il JSON del certificato incorporato come file allegato. In caso di discordanza, fa fede il JSON.

## 13. Firme

### 13.1 Firme dell'autore

Il certificato DEVE contenere due prove, calcolate sulla forma canonica JCS (RFC 8785) del certificato privo del campo `proof`:

| Algoritmo | Riferimento | Ruolo |
|---|---|---|
| **Ed25519** | RFC 8032 | Firma classica, compatta e diffusa |
| **SLH-DSA** (SLH-DSA-SHA2-128s, da confermare) | FIPS 205 | Firma post-quantistica basata solo su funzioni di hash |

La prova Ed25519 DOVREBBE seguire la suite `eddsa-jcs-2022` di W3C Data Integrity, per compatibilità con l'ecosistema delle Verifiable Credentials. La rappresentazione della prova SLH-DSA è una questione aperta (§19).

### 13.2 Chiavi e identità

- La chiave pubblica dell'autore DEVE essere incorporata nel certificato, così che la verifica non dipenda da registri esterni.
- L'autore PUÒ legare la propria chiave a un'identità forte (SPID, CIE, wallet europeo EUDI, firma qualificata eIDAS) tramite un'attestazione separata.
- Sono ammessi gli pseudonimi. Un certificato pseudonimo DEVE essere presentato come tale.

### 13.3 Controfirme dei testimoni (L3)

Un testimone firma il digest multiplo del certificato dell'autore, aggiungendo:
- il proprio ruolo (`editor`, `publisher`, `institution`, `tutor`, `other`);
- una dichiarazione su cosa ha osservato (per esempio "ho seguito le bozze dal marzo al settembre 2026");
- le proprie firme, con le stesse regole del §13.1.

## 14. Procedura di verifica

Un verificatore esegue i passi seguenti e produce un **rapporto**, non un verdetto.

1. **Formato:** il certificato è JSON valido, conforme a questa specifica, con `specVersion` riconosciuta.
2. **Firme dell'autore:** entrambe le prove del §13.1 sono valide sulla forma JCS del certificato.
3. **Testo (se fornito):** il testo viene normalizzato (§4) e il suo digest multiplo coincide con `work.text`.
4. **Catena (L1+):** se l'autore fornisce la catena, ogni anello ha `seq` consecutivo, `prev` uguale all'hash dell'anello precedente, e l'hash dell'ultimo anello coincide con `chainHead`. L'impegno finale, ricalcolato con `finalStateSalt` e il testo, coincide con lo `state` dell'ultimo anello.
5. **Ancoraggi:** ogni prova è completa e valida; per OpenTimestamps, la radice coincide con quella registrata nell'intestazione del blocco indicato; per RFC 3161, il token è valido rispetto alla catena di certificati del prestatore al momento della marcatura.
6. **Distribuzione temporale (L2+):** gli ancoraggi rispettano il §8.2.
7. **Testimoni (L3):** ogni controfirma è valida.
8. **Livello verificato:** il livello più alto i cui requisiti (§11) sono tutti soddisfatti.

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

Sono generati dall'implementazione di riferimento (`packages/core`, comando `npm run vectors`) e controllati dai suoi test. Gli hash SHA-256 e SHA3-256 dell'implementazione sono confrontati con un'implementazione indipendente. I salt dei vettori sono fissi e valgono **solo per i test**.

Restano da produrre i vettori per ancoraggi, certificato e firme.

**Nessun valore degli esempi nel testo di questa bozza va usato come vettore di test.**

## 19. Questioni aperte

1. **Contesto JSON-LD:** il contesto `credentials/v2` è un URL remoto; va incorporato, o fissato tramite hash con il meccanismo `relatedResource` / `digestSRI` di VC 2.0?
2. **Firma post-quantistica:** quale parametrizzazione di SLH-DSA (dimensione della firma contro velocità) e come rappresentarla in una prova Data Integrity, in assenza di una suite standard?
3. **Formati ricchi:** come normalizzare DOCX, ODT ed EPUB in modo stabile?
4. **Registro locale degli eventi:** formato deterministico di riferimento (§7.4).
5. **Metriche del Profilo di Processo:** quali sono informative e difficili da simulare? Serve una validazione sperimentale.
6. **Certificati di revisione:** formato della catena di custodia editoriale (§12.5) e confronto tollerante tra versioni.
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

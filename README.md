# Nebbia e Aula Magna

Webapp Vue 3 + Vite + Three.js con backend Cloudflare Worker + Durable Object. Due dispositivi:

- **Display** (computer/proiettore, `/`): mostra l'aula 3D dietro la nebbia, i testi e il QR.
- **Telefono** (controller, `/c/CODICE`): legge i sensori (per ora il microfono), mostra istruzioni e avanzamento.

## Stadio 1: il soffio guida tutto

Sul display c'e' **una sola scena**: l'Aula Magna in 3D e, sopra, uno strato di nebbia che copre tutto lo schermo. Il QR sta sopra la nebbia finche' il telefono non si collega. Poi si soffia nel microfono **del telefono**:

- Un **progresso 0 -> 1** cresce solo quando si soffia: a ogni frame `progresso += forza * dt / durataTotale` (durata totale di default 40 s di soffio pieno). Non scende mai; se non si soffia resta fermo.
- **Camera**: la posizione lungo il percorso dell'aula e' `ease(progresso)` fino al punto di arresto (`stopFraction`, 0.5). La camera reale insegue il bersaglio con uno smorzamento, quindi scivola e non salta. Senza soffio sta ferma (con un lievissimo dondolio).
- **Testi**: 6 passi = "Benvenuto" (titolo grande) + i 5 paragrafi. Il passo corrente e' `floor(progresso * 6)`. Compaiono solo dopo il primo soffio; quando il passo cambia il testo sfuma via (~0,8 s) e il successivo entra (~1 s). Se si smette di soffiare il testo resta. Sono un overlay HTML sopra la nebbia, quindi la nebbia non li copre mai.
- **Nebbia**: soffiando si dirada e svela l'aula; quando si smette si richiude lentamente (`returnSpeed`). Sotto gli sprite c'e' un velo uniforme che garantisce la copertura piena a nebbia chiusa.
- **Fine**: a progresso 1, dopo che l'ultimo paragrafo e' comparso del tutto, la nebbia si richiude fitta e resta (il soffio non conta piu'); l'ultimo paragrafo sfuma dopo pochi secondi. Il telefono riceve `phase: fine-stadio1`, il testo "Non serve più soffiare. Guarda lo schermo" e una vibrazione. Dopo non succede altro (per ora).

Sul telefono, durante lo stadio c'e' il testo "Soffia per andare avanti" e una barra sottile in alto con l'avanzamento.

## Stadio 2: il cilindro

Quando lo stadio 1 finisce e la nebbia e' fitta da circa 2 secondi (`handoffDelay`), `DisplayView.vue` (macchina a stati 1 -> 2) smonta `Stadio1.vue` (che ha emesso `done`) e monta `Stadio2.vue`. Lo stadio 2 parte con un velo opaco dello stesso colore della nebbia, quindi il cambio non si vede.

1. **Transizione**: sotto la nebbia si carica la **seconda aula** (`/models/aula2.glb`, altrimenti lo stesso segnaposto). La camera sta ferma sul punto di arresto dello stadio 1 (o su una posa propria, vedi `variants` in `src/aula/config.js`). Dopo ~0,6 s la nebbia si dirada da sola in ~4 s (`fogSeconds`, nessun soffio), poi il suo strato viene eliminato e **non ricompare piu'**. Il microfono del telefono resta spento. Il telefono mostra "Guarda lo schermo" (`phase: stadio2-attesa`).
2. **Il cilindro**: un tamburo con asse verticale, centrato davanti alla camera, diviso in 3 scomparti da 120 gradi (pareti esterne in vetro trasparente, divisori opachi). Segnaposto: sfera, cubo e torus knot colorati che girano su se' stessi (`src/aula/drum.js`).
3. **Fisica**: velocita' angolare con attrito esponenziale (`friction`). Ogni swipe del telefono aggiunge velocita' proporzionale a quella dello swipe (`swipeGain`). In fase A il cilindro segue il dito mentre trascina (`dragGain`, attrito alto) e a bassa velocita' un richiamo magnetico lo porta sullo scomparto piu' vicino. In fase B il dito **aggiunge** velocita': ogni `drag` ricava una velocita' angolare istantanea (rad / tempo dall'ultimo drag, tetto `dragMaxRate`) e la velocita' del cilindro la insegue (`dragFollow`) senza mai essere frenata da un dito piu' lento nella stessa direzione; niente attrito extra.
4. **Fase A "scopri"**: uno scomparto e' "visto" se e' di fronte alla camera (+-20 gradi) e il cilindro e' lento, di fila per 1 s. A cilindro fermo la sua **didascalia** compare sotto (stesso stile dei paragrafi dello stadio 1) e sfuma quando si rigira. Il telefono mostra "Swipa per girare il cilindro" e 3 pallini che si accendono. Visti tutti e 3 (e dopo `phaseBDelay`, 2 s) si passa alla fase B.
5. **Fase B "piu' veloce"**: niente richiamo, niente didascalie. La **notte** (0..1) sale finche' la velocita' supera `speedThreshold` (4 rad/s; `nightRise` 0,25/s, circa 4-6 s di swipe veloce continuo) e scende piano altrimenti (`nightFall`). Non c'e' un velo nero: scendono le luci (intensita' verso `nightLights`, 6%), ambiente e luci virano al blu, sfondo e nebbia 3D al blu notte, l'esposizione cala, con una vignettatura leggera. Rallentando le luci tornano in proporzione. Il telefono mostra "Più veloce!" e una barra della velocita'.
6. **Fine: la terza stanza**: a notte 1 resta circa 1 s di buio quasi totale (`holdSeconds`, l'ultima parte sfuma a nero pieno); in quel momento si carica la **terza stanza** (`/models/aula3.glb`, altrimenti l'aula segnaposto senza cilindro), si eliminano la seconda aula e il cilindro (risorse liberate) e dal nero la nuova stanza appare in 2,5 s (`revealSeconds`). E' di notte: luce di luna fredda e debole dal lato delle finestre (`tuning.moon`), ambiente quasi spento, sfondo blu notte. La camera resta ferma (solo il lieve dondolio). Dopo non succede altro. Il telefono riceve `phase: stadio3`, il testo "Guarda lo schermo" e una vibrazione; l'area di swipe sparisce e il QR non ricompare piu'.

Sul telefono (`PhoneView.vue`), in fase `stadio2` c'e' un'area grande per lo swipe (pointer events, `touch-action: none`): durante il movimento invia `drag` (max ~30/s) e al rilascio `swipe`. Se il telefono si riconnette, il display rinvia fase, testo e numero di scomparti visti.

### File dello stadio 2

- **Didascalie e parametri**: `src/content/stadio2.js`: `captions` (3 testi, uno per scomparto) e `tuning` (attrito, guadagni, soglie, tempi, dimensioni e posizione del cilindro).
- **Modelli 3D opzionali** (stessa validazione del .glb dell'aula; se mancano o non sono validi si usa il segnaposto):
  - `public/models/aula2.glb`: seconda aula (trasformazione e posa camera in `variants[2]` di `src/aula/config.js`).
  - `public/models/aula3.glb`: terza stanza (finale, di notte). Se manca si usa l'aula segnaposto senza cilindro. Posa camera e trasformazione in `variants[3]` di `src/aula/config.js` (di default la stessa della seconda). Le luci della stanza 3 sono aggiunte dal codice (luna), quindi il modello puo' non averne.
  - `public/models/cilindro.glb`: sostituisce il cilindro segnaposto (e il suo contenuto). Convenzioni: asse Y, centrato nell'origine, scomparto 0 rivolto verso +Z, gli altri a 120 e 240 gradi; scala/posizione in `tuning.cilindro.transform`. Dimensioni e distanza dalla camera: `tuning.drum` (usate per il segnaposto e per la distanza).

## Come funziona l'abbinamento

1. Il display genera un codice di 4 caratteri (senza O/0/I/1), lo salva in `sessionStorage` (un reload mantiene la stanza) e mostra un QR con `https://<host>/c/CODICE` piu' il codice scritto.
2. Il telefono inquadra il QR (oppure apre `/c` e digita il codice). Entrambi aprono un WebSocket verso `/api/room/CODICE/ws?role=display|phone`, che il Worker inoltra al Durable Object `Room` di quel codice (API Hibernation).
3. Alla connessione del telefono il QR sparisce e (prima del primo soffio) il display mostra "Soffia nel telefono". Se il telefono si disconnette riappare il QR con "Telefono disconnesso". I client si riconnettono da soli (backoff esponenziale). Quando un telefono (ri)compare, il display rinvia fase, testo e progresso correnti.
4. Sul telefono si tocca "Tocca per iniziare" (gesto necessario per il microfono, soprattutto su iOS) e si soffia. Il telefono invia il livello ~20 volte al secondo; **soglia e calibrazione restano sul display** (`params.threshold` in `Stadio1.vue`).

Una stanza ha al massimo un telefono: un nuovo telefono sostituisce il precedente (che viene chiuso con codice 4000 e non si riconnette). Il microfono funziona solo su **HTTPS** o `localhost`.

## Formato dei messaggi

JSON `{ "t": "tipo", ... }`. Il server inoltra al ruolo opposto qualunque messaggio con `t` stringa, senza interpretarlo.

| Tipo | Direzione | Contenuto |
|------|-----------|-----------|
| `peer` | server -> client | `{role, connected}`: stato dell'altro ruolo (inviato anche al momento della connessione) |
| `mic` | telefono -> display | `{level}` 0..1, gia' smussato |
| `hint` | display -> telefono | `{text}` testo grande sul telefono |
| `vibrate` | display -> telefono | `{pattern}` per `navigator.vibrate` |
| `phase` | display -> telefono | `{phase}`: `stadio1` (si soffia) o `fine-stadio1` (il telefono ferma il microfono) |
| `progress` | display -> telefono | `{value}` 0..1, circa 5 volte al secondo quando cambia |
| `phase` (stadio 2, 3) | display -> telefono | `stadio2-attesa` (transizione), `stadio2` (si fa girare il cilindro), `stadio3` (terza stanza, notte: fine) |
| `drag` | telefono -> display | `{dx}` pixel trascinati dall'ultimo invio (+ = destra), max ~30/s: il cilindro segue il dito |
| `swipe` | telefono -> display | `{v}` velocita' orizzontale in px/ms al rilascio (segno = direzione): aggiunge velocita' angolare |
| `seen` | display -> telefono | `{count}` 0..3 scomparti visti (pallini sul telefono) |
| `speed` | display -> telefono | `{value}` 0..1 velocita' del cilindro rispetto alla soglia (fase B), ~10/s |

## Aula Magna

- **Testi**: `src/content/intro.js`: `title` ("Benvenuto"), `paragraphs` (5, segnaposto) e `timing` (`fadeOut`, `fadeIn`, `endHold`). Con `prefers-reduced-motion` le dissolvenze sono molto piu' brevi, niente spostamento dei testi e il dondolio della camera e' spento.
- **Modello 3D**: metti il file in `public/models/aula.glb` (vedi `public/models/README.txt`), poi `npm run build`. Se manca, o non e' un .glb valido, si usa l'aula segnaposto procedurale (`src/aula/placeholder.js`). Niente Draco/Meshopt per ora.
- **Camera**: `src/aula/config.js`. `camera.placeholder` e `camera.model` hanno `start`, `end` (posizione dell'occhio) e `lookStart`, `lookEnd` (punto guardato), in metri. `stopFraction` (0..1, default 0.5) e' la frazione del percorso a cui ci si ferma. Altri parametri: `fov`, nebbia 3D, dondolio, `modelTransform` (scala/posizione/rotazione del .glb).

## Sviluppo e test in locale

```bash
npm install
npm run dev:full   # vite build + wrangler dev su http://localhost:8787 (app + Worker + Durable Object)
```

Test su un solo computer: apri `http://localhost:8787/?debug` (display), poi dal pannello **Telefono finto > Apri telefono finto** (apre `/c/CODICE?debug` in un'altra finestra). Sul telefono finto premi "Avvia senza microfono" e porta lo slider "livello finto" sopra la soglia (0,7 di default) per soffiare. Oppure, senza telefono, usa **Tieni premuto per soffiare** sul display.

In alternativa `npm run dev` (solo Vite, http://localhost:5173) con `wrangler dev --port 8787` in un altro terminale: Vite inoltra `/api` (anche WebSocket) alla porta 8787. Dopo modifiche al frontend `dev:full` richiede di rifare la build.

Per provare il microfono vero da telefono serve HTTPS (es. dopo il deploy, o un tunnel).

## Telefono finto da terminale

`scripts/telefono-finto.mjs` simula il telefono senza telefono vero (Node 24, WebSocket globale): `node scripts/telefono-finto.mjs localhost:8787 CODICE` (oppure `wss://mio-worker.workers.dev CODICE`). Stadio 1: soffia (`mic` 0,8, 20/s). Stadio 2 fase A: uno swipe lento ogni 4 s finche' i 3 scomparti sono visti. Fase B: dito frenetico (colpi di 250 ms con `drag` dx=35 a 30/s, rilascio `swipe` v 2,5, pausa 80 ms). Stampa i messaggi con il tempo, esce con 0 alla fase `stadio3`, con 1 dopo 180 s.

## Parametro `?debug`

- Display: pannello Tweakpane con soglia, forza, **durata totale del soffio (s)**, velocita' di richiusura della nebbia, **punto di arresto** della camera, densita'/opacita' nebbia, lettura di **progresso** e livello in ingresso, e i pulsanti **Tieni premuto per soffiare** (soffio simulato a piena forza finche' e' premuto), **Salta alla fine**, **Ricomincia stadio** (progresso a 0, nebbia chiusa, fase `stadio1`) e la cartella **Telefono finto**.
- `?debug&scena=aula`: salta l'abbinamento (niente QR): si parte subito e si soffia col pulsante di debug.
- Display, cartella **Stadio 2** (nel pannello dello stadio 1): pulsante **Vai al secondo stadio** (salta alla transizione con la nebbia fitta). `?debug&stadio=2` parte direttamente dallo stadio 2.
- Display nello stadio 2: cartella **Stadio 2** con attrito, guadagno swipe, soglia velocita', velocita' di scurimento/schiarimento, **salita/discesa notte**, letture di velocita'/**Notte**/visti e i pulsanti **Salta alla fase B** e **Salta alla notte** (porta la notte a 1 e fa il cambio di stanza). `?debug&stadio=3` parte direttamente dalla terza stanza, di notte. Le frecce **sinistra/destra** simulano gli swipe (ogni pressione aggiunge velocita', tenendole premute si ripete).
- Telefono: slider "livello finto" e pulsante "Avvia senza microfono"; nello stadio 2 i pulsanti **◀ swipe / swipe ▶** per provare col mouse.

## Aggiungere un nuovo sensore

1. Sul telefono (`src/components/PhoneView.vue`) leggi il sensore e invia `net.send({ t: 'tilt', beta, gamma })` con un throttle (es. 20 Hz). Non serve alcuna modifica al server.
2. Sul display registra `net.on('tilt', (m) => ...)` (vedi `Stadio1.vue` per `mic`) e usa i valori; la logica/soglie restano sul display.
3. Se serve un permesso con gesto utente (es. `DeviceOrientationEvent.requestPermission` su iOS), chiamalo dentro `onStart`.
4. Per dare feedback al telefono, il display invia `hint`, `vibrate` o nuovi tipi gestiti con `net.on` in `PhoneView.vue`.

## Struttura

- `src/App.vue`: routing (`/`, `/c`, `/c/CODICE`).
- `src/components/DisplayView.vue`: stanza, connessione e macchina a stati degli stadi (1 -> 2).
- `src/components/Stadio2.vue`: stadio 2 sul display (seconda aula, nebbia che si dirada, cilindro, fisica, fasi A/B, didascalie, notte e terza stanza). `PairCard.vue`: QR e codice.
- `src/aula/drum.js`: cilindro segnaposto. `src/content/stadio2.js`: didascalie e parametri dello stadio 2.
- `src/components/Stadio1.vue`: tutto lo stadio 1 sul display (aula, nebbia, progresso, testi, QR, pannello debug, messaggi al telefono).
- `src/components/PhoneView.vue`, `PhoneCode.vue`: controller e inserimento codice.
- `src/aula/` (`scene.js`, `loadRoom.js`, `placeholder.js`, `config.js`): scena 3D dell'aula e percorso della camera. `src/content/intro.js`: testi.
- `src/fog.js`, `src/fogLayer.js`: nebbia Three.js (sprite) su un canvas trasparente sopra l'aula.
- `src/net.js`: client WebSocket con riconnessione. `src/mic.js`: rilevamento del soffio.
- `src/worker/index.js`: Worker e Durable Object `Room`.

## Deploy su Cloudflare

```bash
npx wrangler login   # solo la prima volta
npm run deploy       # vite build && wrangler deploy
```

`wrangler.jsonc`: asset statici in `dist` con fallback SPA; solo `/api/*` passa dal Worker (`run_worker_first`). Il Durable Object `Room` usa SQLite (`new_sqlite_classes`), disponibile nel piano gratuito.

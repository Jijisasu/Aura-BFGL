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

## Parametro `?debug`

- Display: pannello Tweakpane con soglia, forza, **durata totale del soffio (s)**, velocita' di richiusura della nebbia, **punto di arresto** della camera, densita'/opacita' nebbia, lettura di **progresso** e livello in ingresso, e i pulsanti **Tieni premuto per soffiare** (soffio simulato a piena forza finche' e' premuto), **Salta alla fine**, **Ricomincia stadio** (progresso a 0, nebbia chiusa, fase `stadio1`) e la cartella **Telefono finto**.
- `?debug&scena=aula`: salta l'abbinamento (niente QR): si parte subito e si soffia col pulsante di debug.
- Telefono: slider "livello finto" e pulsante "Avvia senza microfono".

## Aggiungere un nuovo sensore

1. Sul telefono (`src/components/PhoneView.vue`) leggi il sensore e invia `net.send({ t: 'tilt', beta, gamma })` con un throttle (es. 20 Hz). Non serve alcuna modifica al server.
2. Sul display registra `net.on('tilt', (m) => ...)` (vedi `Stadio1.vue` per `mic`) e usa i valori; la logica/soglie restano sul display.
3. Se serve un permesso con gesto utente (es. `DeviceOrientationEvent.requestPermission` su iOS), chiamalo dentro `onStart`.
4. Per dare feedback al telefono, il display invia `hint`, `vibrate` o nuovi tipi gestiti con `net.on` in `PhoneView.vue`.

## Struttura

- `src/App.vue`: routing (`/`, `/c`, `/c/CODICE`).
- `src/components/DisplayView.vue`: stanza e connessione; mostra `Stadio1.vue`.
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

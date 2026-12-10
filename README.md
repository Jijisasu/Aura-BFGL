# Nebbia e Benvenuto

Webapp Vue 3 + Vite + Three.js con backend Cloudflare Worker + Durable Object. Due dispositivi:

- **Display** (computer/proiettore, `/`): mostra la nebbia e le transizioni.
- **Telefono** (controller, `/c/CODICE`): legge i sensori (per ora il microfono), mostra istruzioni e feedback.

Soffiando nel microfono **del telefono** la nebbia sul display si dirada e, superata circa meta' dello sforzo, si dissolve da sola (~1,5 s) e non torna piu'. Poi compare "Benvenuto" per ~2,5 s, che sfuma nell'**Aula Magna** in 3D (vedi sotto).

## Come funziona l'abbinamento

1. Il display genera un codice di 4 caratteri (senza O/0/I/1), lo salva in `sessionStorage` (un reload mantiene la stanza) e mostra un QR con `https://<host>/c/CODICE` piu' il codice scritto.
2. Il telefono inquadra il QR (oppure apre `/c` e digita il codice). Entrambi aprono un WebSocket verso `/api/room/CODICE/ws?role=display|phone`, che il Worker inoltra al Durable Object `Room` di quel codice (API Hibernation).
3. Alla connessione del telefono il QR sparisce e il display mostra "Soffia nel telefono". Se il telefono si disconnette riappare il QR con "Telefono disconnesso". I client si riconnettono da soli (backoff esponenziale).
4. Sul telefono si tocca "Tocca per iniziare" (gesto necessario per il microfono, soprattutto su iOS) e si soffia. Il telefono invia il livello ~20 volte al secondo; la **soglia resta sul display** (`threshold` in `IntroNebbia.vue`).
5. A nebbia dissolta il display invia `phase: benvenuto`, una vibrazione e il testo "Guarda lo schermo"; il telefono ferma il microfono.

Una stanza ha al massimo un telefono: un nuovo telefono sostituisce il precedente (che viene chiuso con codice 4000 e non si riconnette). Il microfono funziona solo su **HTTPS** o `localhost`.

## Formato dei messaggi

JSON `{ "t": "tipo", ... }`. Il server inoltra al ruolo opposto qualunque messaggio con `t` stringa, senza interpretarlo.

| Tipo | Direzione | Contenuto |
|------|-----------|-----------|
| `peer` | server -> client | `{role, connected}`: stato dell'altro ruolo (inviato anche al momento della connessione) |
| `mic` | telefono -> display | `{level}` 0..1, gia' smussato |
| `hint` | display -> telefono | `{text}` testo grande sul telefono |
| `vibrate` | display -> telefono | `{pattern}` per `navigator.vibrate` |
| `phase` | display -> telefono | `{phase}`: `intro`, `benvenuto` o `aula` (il telefono mostra solo il testo di `hint`) |

## Aula Magna (dopo Benvenuto)

Flusso sul display: nebbia + QR -> soffio -> **Benvenuto** (2,5 s) -> **Aula Magna**. Nell'aula la camera parte dall'ingresso, guarda lungo il corridoio verso il palco e avanza lentamente (ease-in-out) fino a fermarsi a meta' sala, proprio quando finisce l'ultimo paragrafo. Poi resta ferma (con un lievissimo dondolio); per ora non succede altro. Il telefono riceve `phase: aula` e il testo "Guarda lo schermo".

- **Testi**: `src/content/intro.js` (massimo 5 paragrafi) e i tempi: `fade` (dissolvenza in/out), `hold` (tempo a schermo), `gap` (pausa tra paragrafi), `leadIn` (attesa iniziale). La durata del percorso della camera e' la durata totale della sequenza dei paragrafi. Con `prefers-reduced-motion` le dissolvenze sono piu' brevi e il dondolio e' spento.
- **Modello 3D**: metti il file in `public/models/aula.glb` (vedi `public/models/README.txt`), poi `npm run build`. Se manca, o non e' un .glb valido, si usa l'aula segnaposto procedurale (`src/aula/placeholder.js`). Niente Draco/Meshopt per ora.
- **Camera**: `src/aula/config.js`. `camera.placeholder` e `camera.model` hanno `start`, `end` (posizione dell'occhio) e `lookStart`, `lookEnd` (punto guardato), in metri. `stopFraction` (0..1, default 0.5) e' la frazione del percorso a cui ci si ferma. Altri parametri: `fov`, nebbia, dondolio, `modelTransform` (scala/posizione/rotazione del .glb).
- **Debug** (`?debug`): sulla schermata della nebbia il pulsante **Salta alla stanza** porta subito all'aula (senza telefono). `?debug&scena=aula` parte direttamente nell'aula. Nell'aula la cartella **Aula** ha durata paragrafo, durata fade, punto di arresto e **Ricomincia introduzione**.

## Sviluppo e test in locale

```bash
npm install
npm run dev:full   # vite build + wrangler dev su http://localhost:8787 (app + Worker + Durable Object)
```

Test su un solo computer: apri `http://localhost:8787/?debug` (display), poi dal pannello **Telefono finto > Apri telefono finto** (apre `/c/CODICE?debug` in un'altra finestra). Sul telefono finto premi "Avvia senza microfono" e muovi lo slider "livello finto" sopra la soglia (0,7 di default). "Simula soffio" sul display funziona ancora in locale.

In alternativa `npm run dev` (solo Vite, http://localhost:5173) con `wrangler dev --port 8787` in un altro terminale: Vite inoltra `/api` (anche WebSocket) alla porta 8787. Dopo modifiche al frontend `dev:full` richiede di rifare la build.

Per provare il microfono vero da telefono serve HTTPS (es. dopo il deploy, o un tunnel).

## Parametro `?debug`

- Display: pannello Tweakpane con soglia, forza, velocita' di ritorno, densita'/opacita' nebbia, livello in ingresso, **Simula soffio** e cartella **Telefono finto**.
- Telefono: slider "livello finto" e pulsante "Avvia senza microfono".

## Aggiungere un nuovo sensore

1. Sul telefono (`src/components/PhoneView.vue`) leggi il sensore e invia `net.send({ t: 'tilt', beta, gamma })` con un throttle (es. 20 Hz). Non serve alcuna modifica al server.
2. Sul display registra `net.on('tilt', (m) => ...)` (vedi `IntroNebbia.vue` per `mic`) e usa i valori; la logica/soglie restano sul display.
3. Se serve un permesso con gesto utente (es. `DeviceOrientationEvent.requestPermission` su iOS), chiamalo dentro `onStart`.
4. Per dare feedback al telefono, il display invia `hint`, `vibrate` o nuovi tipi gestiti con `net.on` in `PhoneView.vue`.

## Struttura

- `src/App.vue`: routing (`/`, `/c`, `/c/CODICE`).
- `src/components/DisplayView.vue`: stanza, connessione, alterna intro, Benvenuto e aula.
- `src/components/IntroNebbia.vue`: nebbia, QR, pannello debug (display).
- `src/components/PhoneView.vue`, `PhoneCode.vue`: controller e inserimento codice.
- `src/components/Benvenuto.vue`: schermata di benvenuto (poi passa all'aula).
- `src/components/AulaIntro.vue`: aula 3D + paragrafi. `src/aula/` (`scene.js`, `loadRoom.js`, `placeholder.js`, `config.js`), `src/content/intro.js`.
- `src/net.js`: client WebSocket con riconnessione. `src/mic.js`: rilevamento del soffio.
- `src/fogIntro.js`, `src/fog.js`: scena Three.js della nebbia.
- `src/worker/index.js`: Worker e Durable Object `Room`.

## Deploy su Cloudflare

```bash
npx wrangler login   # solo la prima volta
npm run deploy       # vite build && wrangler deploy
```

`wrangler.jsonc`: asset statici in `dist` con fallback SPA; solo `/api/*` passa dal Worker (`run_worker_first`). Il Durable Object `Room` usa SQLite (`new_sqlite_classes`), disponibile nel piano gratuito.
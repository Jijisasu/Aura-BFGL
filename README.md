# CRYPTA 1565 (Nebbia e Aula Magna)

Webapp Vue 3 + Vite + Three.js con backend Cloudflare Worker + Durable Object. Due dispositivi:

- **Display** (computer/proiettore, `/`): mostra l'aula 3D dietro la nebbia, i sottotitoli e il QR.
- **Telefono** (controller, `/c/CODICE`): legge i sensori (per ora il microfono), mostra istruzioni e avanzamento.

## Layout, font e logo

Il layout segue il wireframe "CRYPTA 1565" in 5 fasi: **01** ingresso e sincronizzazione (QR), **02** livello 01 La Superficie (soffio), **03** livello 02 Il Sottosuolo (swipe), **04** livello 03 L'Eco (giroscopio), **05** chiusura e reset (automatica).

- **Font** (dichiarati in `src/style.css`, file in `public/fonts/`): `Garabosse-Nonpareille.otf` (serif, variabile CSS `--font-serif`) per titoli grandi, nomi dei livelli, testi di narrazione, didascalie e sottotitoli; `AlteHaasGroteskBold.ttf` (grottesco bold, `--font-ui`) per etichette, badge, pulsanti, contatori e suggerimenti. Hanno un solo peso: `font-synthesis: none` evita grassetti e corsivi finti.
- **Logo**: `src/assets/logo-crypta.svg` (tracciati neri senza riempimento), usato dal componente `Logo.vue` come maschera CSS: prende il `color` del contenitore, quindi si legge sia sulla nebbia chiara sia sulle scene scure. Titolo del display: logo + "CRYPTA 1565".
- **Badge**: `LevelBadge.vue`, pillola con bordo in alto a sinistra, maiuscolo grottesco ("LIVELLO 01 · SUPERFICIE", "LIVELLO 02 · SOTTOSUOLO", "LIVELLO 03 · L'ECO").

## Fase 01: ingresso e sincronizzazione

Display: nebbia chiara, logo, "CRYPTA 1565", QR e "Scansiona per entrare" (`PairCard.vue`, modalita' `entry`). Appena il telefono si collega al posto del QR compare "Premi INIZIA sul telefono". Il soffio viene **ignorato** finche' il telefono non invia `{t:'inizia'}` (nel frattempo il display manda al telefono `phase: ingresso`).

Telefono: titolo "Web-app CRYPTA", "Connesso allo schermo", elenco dei 3 sensori (Microfono, Touch, Giroscopio / IMU) e grande pulsante **INIZIA**. Un solo tocco chiede tutti i permessi nello stesso gesto: microfono (`getUserMedia` + `AudioContext`) e, su iOS, `DeviceOrientationEvent.requestPermission`. Poi ogni voce mostra OK / Non disponibile. Il **microfono e' obbligatorio** (se manca resta l'errore e il pulsante diventa "Riprova"); il **giroscopio no**: se non c'e' si guarda trascinando il dito (stadio 3). Con il permesso dato, il giroscopio e' gia' attivo nello stadio 3 e il pulsante "Tocca per usare il movimento" non compare; resta come ripiego se il permesso non e' stato dato. Con `?debug&scena=aula` si parte subito, e il pulsante debug "Tieni premuto per soffiare" avvia comunque.

## Stadio 1: il soffio guida tutto (Fase 02)

Sul display c'e' **una sola scena**: l'Aula Magna in 3D e, sopra, uno strato di nebbia che copre tutto lo schermo. Il QR sta sopra la nebbia finche' il telefono non si collega. Poi si soffia nel microfono **del telefono**:

- Un **progresso 0 -> 1** cresce solo quando si soffia: a ogni frame `progresso += forza * dt / durataTotale` (durata totale di default 20 s di soffio pieno). Non scende mai; se non si soffia resta fermo.
- **Camera**: la posizione lungo il percorso dell'aula e' `ease(progresso)` fino al punto di arresto (`stopFraction`, 0.5). La camera reale insegue il bersaglio con uno smorzamento, quindi scivola e non salta. Senza soffio sta ferma (con un lievissimo dondolio).
- **Voci e testi: la narrazione segue il soffio.** Il soffio e' **attivo fin dall'inizio** del Livello 01 (nessun "Ascolta…"; il telefono mostra "Soffia nel microfono"). Dopo `intro` (che non cambia), le righe di `livello1-a` seguite da quelle di `livello1-b` formano **un unico elenco di tratti** (`src/content/stadio1.js`, `buildSegments()`; 11 tratti). Il tratto k ha una soglia di sblocco sul progresso cumulativo p (0..1), proporzionale al tempo di parlato cumulato (a meta' della riga; l'ultimo si sblocca a p = 1). Regola del lettore (`narrationStep` in `Stadio1.vue`): quando nessun tratto suona e il successivo e' sbloccato parte (audio + sottotitolo); **un tratto iniziato arriva sempre in fondo**; se si smette di soffiare la narrazione aspetta dopo il tratto in corso. Camera, nebbia e barra seguono p.
- **Nebbia**: soffiando si dirada e svela l'aula; quando si smette si richiude lentamente (`returnSpeed`). Sotto gli sprite c'e' un velo uniforme che garantisce la copertura piena a nebbia chiusa.
- **Fine**: lo stadio finisce solo quando **p = 1 E l'ultimo tratto e' finito** (se si soffia piu' in fretta della voce, la nebbia resta aperta e si aspetta la voce). Allora la nebbia si richiude fitta e resta (il soffio non conta piu'). Il telefono riceve `phase: fine-stadio1`, il testo "Non serve più soffiare. Guarda lo schermo" e una vibrazione. Poi si passa allo stadio 2.

Sul display: badge "LIVELLO 01 · SUPERFICIE", **barra verticale** sul bordo sinistro con l'avanzamento cumulativo e i sottotitoli in basso. Sul telefono: icona del microfono, "Soffia nel microfono" e una barra orizzontale "Intensita' del soffio" con il livello del microfono in tempo reale.

## Stadio 2: il cilindro (Fase 03)

Sul display: badge "LIVELLO 02 · SOTTOSUOLO", cilindro al centro, a destra il contatore **GIRO n / 3** con 3 pallini (pieno = scomparto visto) e le didascalie come sottotitoli in un riquadro in basso al centro. Sul telefono: area tratteggiata con "← swipe →" e "impulso → rotazione della ruota", sotto "STORIA n / 3" con 3 pallini, il pulsante **SKIP** e la nota "swipe veloce = ribaltamento". **SKIP** e' attivo solo dopo la 1a storia vista (e finche' non le ha viste tutte): invia `{t:'skip'}` e `Stadio2.vue` fa come il pulsante debug "Salta alla fase B" (segna tutti gli scomparti visti e passa subito alla fase veloce).

Quando lo stadio 1 finisce e la nebbia e' fitta da circa 2 secondi (`handoffDelay`), `DisplayView.vue` (macchina a stati 1 -> 2) smonta `Stadio1.vue` (che ha emesso `done`) e monta `Stadio2.vue`. Lo stadio 2 parte con un velo opaco dello stesso colore della nebbia, quindi il cambio non si vede.

1. **Transizione**: sotto la nebbia si carica la **seconda aula** (`/models/finali/aula_L2.glb`, ripiego: `/models/aula2.glb`, poi segnaposto). La camera sta ferma sul punto di arresto dello stadio 1 (o su una posa propria, vedi `variants` in `src/aula/config.js`). Dopo ~0,6 s la nebbia si dirada da sola in ~4 s (`fogSeconds`, nessun soffio), poi il suo strato viene eliminato e **non ricompare piu'**. Il microfono del telefono resta spento. Il telefono mostra "Guarda lo schermo" (`phase: stadio2-attesa`).
2. **Il cilindro** (segnaposto): un tamburo con asse verticale, centrato davanti alla camera, diviso in 3 scomparti da 120 gradi (pareti esterne in vetro trasparente, divisori opachi). Segnaposto: sfera, cubo e torus knot colorati che girano su se' stessi (`src/aula/drum.js`).
2b. **Avvicinamento della camera**: a nebbia dissolta la camera parte **dall'ingresso della stanza, dietro le colonne del portico** (occhio a z -8,4, quota 1,6 m, guarda la ruota in z = 1) e durante la voce `livello2` scivola piano (ease sinusoidale) fino all'inquadratura "davanti al tamburo", arrivando **a fine narrazione** (la durata del movimento e' la durata della clip; se la voce viene saltata o non parte, il movimento si completa in 0,8 s). Solo allora il tamburo si attiva: swipe abilitati e suggerimento "Swipa per girare il cilindro" sul telefono. Pannello debug "Camera, ruota e polvere": posizione di partenza (x, quota, z) e quota guardata alla partenza (`approach` in `src/content/stadio2.js`).
3. **Fisica** (cilindro segnaposto e fase B): velocita' angolare con attrito esponenziale (`friction`). Ogni swipe del telefono aggiunge velocita' proporzionale a quella dello swipe (`swipeGain`). In fase A il cilindro segue il dito mentre trascina (`dragGain`, attrito alto) e a bassa velocita' un richiamo magnetico lo porta sullo scomparto piu' vicino. In fase B il dito **aggiunge** velocita': ogni `drag` ricava una velocita' angolare istantanea (rad / tempo dall'ultimo drag, tetto `dragMaxRate`) e la velocita' del cilindro la insegue (`dragFollow`) senza mai essere frenata da un dito piu' lento nella stessa direzione; niente attrito extra.
4. **Fase A "scopri" (ruota finale: un oggetto alla volta)**: dopo l'avvicinamento l'apertura del tamburo guarda la camera **vuota**. Ogni swipe fa fare al tamburo **una rivoluzione completa** (360 gradi, ease in-out cubico, `revolutionSeconds` 2,8 s, verso dato dal segno dello swipe; i `drag` in fase A sono ignorati). **A meta' giro**, con l'apertura girata di spalle, l'oggetto visibile cambia: 1o swipe `ferro_ostie` -> Suor Angela (`suora-1`), 2o `gomitolo_ago` -> Suor Lucia (`suora-2`), 3o `spezie` -> Suor Chiara Maria (`suora-3`). Un solo oggetto e' visibile alla volta, sul ripiano davanti all'apertura. A giro finito l'oggetto guarda la camera e parte **la clip della suora** con i sottotitoli col nome; la storia conta come vista (STORIA n/3, pallini) in quel momento. Gli swipe durante un giro o durante una clip sono **ignorati** (nessuna coda). Il telefono mostra "Ascolta…" durante giro e clip e poi di nuovo "Swipa per girare il cilindro". **SKIP** ferma la clip in corso (`stop`) e va alla fase B. Dopo la 3a clip (e `phaseBDelay`, 2 s) si passa alla fase B. (Il cilindro segnaposto a 3 scomparti, senza modello finale, usa ancora le 3 soste con tenuta di 1 s.)
5. **Fase B "piu' veloce"**: niente richiamo, niente didascalie. La **notte** (0..1) sale finche' la velocita' supera `speedThreshold` (4 rad/s; `nightRise` 0,25/s, circa 4-6 s di swipe veloce continuo) e scende piano altrimenti (`nightFall`). Non c'e' un velo nero: scendono le luci (intensita' verso `nightLights`, 6%), ambiente e luci virano al blu, sfondo e nebbia 3D al blu notte, l'esposizione cala, con una vignettatura leggera. Rallentando le luci tornano in proporzione. Il telefono mostra "Più veloce!" e una barra della velocita'.
6. **Fine: la terza stanza**: a notte 1 resta circa 1 s di buio quasi totale (`holdSeconds`, l'ultima parte sfuma a nero pieno); in quel momento si carica la **terza stanza** (punti + occlusore + fantasmi in `/models/finali/`, ripiego: `/models/aula3.glb`, poi aula segnaposto senza cilindro), si eliminano la seconda aula e il cilindro (risorse liberate) e dal nero la nuova stanza appare in 2,5 s (`revealSeconds`). E' di notte: luce di luna fredda e debole dal lato delle finestre (`tuning.moon`), ambiente quasi spento, sfondo blu notte. La camera resta ferma (solo il lieve dondolio). Il telefono riceve una vibrazione, l'area di swipe sparisce e il QR non ricompare piu'. Da qui parte lo stadio 3.

## Stadio 3: le suore (Fase 04)

Sul display: scena scura, badge "LIVELLO 03 · L'ECO", fascio della torcia, suore e Santa Chiara. Sul telefono: icona del mirino, "Inclina e orienta", "il telefono e' la lanterna", pallini delle suore, Stabilizza e joystick.

Continua **nella stessa scena** della terza stanza (nessun ricaricamento): `Stadio2.vue` monta `Stadio3.vue` appena la stanza di notte e' pronta (il cilindro e' gia' stato eliminato, quindi non c'e' alcun cilindro). Stadio3 non ha un suo ciclo di rendering: si aggancia al frame con `scene.onFrame()`.

1. **Sguardo**: il telefono invia `look` (yaw e pitch relativi a un riferimento del telefono); il display li segue con smorzamento (`damp`). Pitch limitato a +-60 gradi, yaw illimitato. Il pulsante **Stabilizza** del telefono prende la posizione attuale come "dritto davanti" e invia `recenter`: il display riallinea la vista in ~0,8 s (`recenterSeconds`, parte piano e accelera, senza salti) verso il palco (-Z), pitch 0.
2. **Camminata**: la camera si muove sul piano XZ con il joystick del telefono (`move`, x destra, y avanti, -1..1), rispetto alla direzione della vista proiettata sul piano. Velocita' a stick pieno `walkSpeed` (2,2 m/s) con smorzamento (`walkDamp`) in accelerazione e decelerazione; l'altezza dell'occhio e' fissa (quella della posa della variante 3), con un lievissimo ondeggiamento del passo (`bobAmount`, spento con `prefers-reduced-motion`). La posizione e' limitata a `variants[3].walk` in `src/aula/config.js` (vedi sotto); le file di sedili non fermano il passo. Se per 500 ms (`moveStaleMs`) non arrivano `move`, ci si ferma.
3. **Torcia**: una `SpotLight` calda attaccata alla camera (angolo = `beamAngleDeg`, penombra morbida, caduta con la distanza), piu' una vignettatura al centro dello schermo. Resta sempre accesa. La luce di luna resta bassissima.
4. **Le 3 suore** (`src/content/stadio3.js`, `suore`): una tra i sedili a sinistra, una vicino alla parete di destra, una sul palco in fondo. Segnaposto: sagoma scura con tunica, spalle, velo svasato e mani (`src/aula/suora.js`). Si possono trovare in qualunque momento, prima o dopo Santa Chiara.
5. **Rivelazione**: a ogni frame si calcola l'angolo tra la direzione della camera e la suora. Dentro il fascio il contatore sale, fuori scende (`focusDecay`). A `revealSeconds` (1,5 s) la suora e' rivelata: bagliore caldo che sfuma in 0,6 s (poi resta un bagliore basso). **Le suore trovate sono mute**; restano il contatore delle trovate sul telefono e il **popup** (vedi sotto).
   **Popup delle suore**: quando una suora e' rivelata compare **vicino a lei** (posizione sopra la testa proiettata sullo schermo, tenuta dentro i bordi, la segue) un riquadro con un testo in serif che si **scrive lettera per lettera** (`popupTuning.typeSpeed`, 32 lettere/s). Una frase iniziata si scrive **sempre fino in fondo**; poi sfuma dopo `hold` (4 s) oppure se la suora esce dal fascio per piu' di 0,5 s. Nessuna voce. I testi sono in `popupSuore` (`src/content/stadio3.js`): **4 frasi assegnate in ordine di scoperta** (la prima suora illuminata dice la prima frase, ecc.); le suore scoperte dopo la quarta non hanno popup. Quando la quarta frase e' completa il **telefono** mostra la frase del narratore `fraseTelefono` ("Qualcuno ti aspetta in fondo. Tieni ferma la luce."), se Santa Chiara non ha ancora parlato. **Santa Chiara non ha popup** (ha voce e sottotitoli).
6. **Santa Chiara** (la 4a figura, `santaChiara` in `stadio3.js`): sta al centro del palco ed e' **in scena fin dall'inizio dello stadio**, sempre visibile: sagoma con aureola e tenue luce calda a un livello basso (`idleLevel`, 0,3) per vedersi al buio. **Non si rivela con la torcia.** Quando la posizione del giocatore arriva entro `speakDistance` (4 m, distanza orizzontale) bagliore, luce e aureola salgono a pieno in `intensifySeconds` (1,5 s; mentre parla "respirano" appena) e, dopo `arrivalDelay` (0,3 s), suona la clip `santa-chiara` con i sottotitoli (una volta sola). Il telefono riceve `hint` "Guarda lo schermo", una vibrazione `[80,40,80]` e `phase: santa-chiara`. Si puo' continuare a camminare e a cercare le suore. All'inizio dello stadio suona `livello3`.
   Segnaposto: come la suora ma piu' alta (x1,15), veste e velo avorio (`src/aula/santaChiara.js`). Se esiste `public/models/santa-chiara.glb` (stessa validazione di `suora.glb`: piedi nell'origine, rivolta verso +Z, ~1,7 m prima della scala; trasformazione in `santaChiara.model.transform`) sostituisce la sagoma; aureola e luce restano.
   **Limiti di camminata**: `variants[3].walk` in `src/aula/config.js`, un rettangolo `{minX, maxX, minZ, maxZ}` in metri per `placeholder` e per `model`. Segnaposto: x tra -8,5 e 8,5 (pareti a +-9, margine 0,5 m), z tra -14 (2,5 m davanti a Santa Chiara, mai sul palco) e 12 (l'occhio e' a quota fissa e il pavimento sale verso l'ingresso: oltre sarebbe troppo basso). Regola `model` per `aula3.glb`.
7. **Ricollegamento**: se il telefono si riconnette, il display rinvia fase (`stadio3` o `santa-chiara`), testo e numero di suore trovate.

Sul telefono (fasi `stadio3` e `santa-chiara`, che restano attive entrambe): suggerimento "Illumina le suore e raggiungi Santa Chiara" (dopo aver raggiunto Santa Chiara: "Guarda lo schermo"), 3 pallini (`found`) e il pulsante **Tocca per usare il movimento**. Al tocco (su iOS si chiede il permesso dentro il gesto, `DeviceOrientationEvent.requestPermission`) si ascolta `deviceorientation`; il pulsante **Stabilizza** (in alto a destra) prende la direzione attuale come nuovo "avanti" e invia `recenter`. In basso al centro c'e' il **joystick** (cerchio ~38vw, max 180 px; la manopola segue il pollice, `touch-action: none`, sicuro con piu' dita via `pointerId`, zona morta 0,12): invia `move` a ~20/s mentre e' attivo e `{x:0, y:0}` al rilascio. Se non arrivano eventi del giroscopio entro 1,5 s, o il permesso e' negato, si passa al **trascinamento** nella zona alta dello schermo (0,005 rad/px; trascinare a destra = guardare a destra), mentre il joystick resta in basso.

### Giroscopio: note

- Serve **HTTPS** (o `localhost`): senza, i browser non danno i dati dei sensori. Su iOS serve anche il permesso (un tocco).
- `src/orientation.js` converte alpha/beta/gamma in quaternione (stessa matematica di `DeviceOrientationControls` di three.js, con l'angolo dello schermo) e ne ricava yaw/pitch dal vettore "avanti": niente problemi di scambio degli assi con il telefono in verticale.
- Il riferimento e' preso al primo evento e a ogni **Stabilizza**, quindi la bussola assoluta non conta. Su alcuni Android l'imbardata puo' derivare lentamente: si corregge con Stabilizza.
- Convenzione degli angoli nei messaggi: radianti, `yaw` positivo = verso sinistra (antiorario dall'alto, come three.js), `pitch` positivo = in su.

### File dello stadio 3

- `src/content/stadio3.js`: `suore` (id, `position` dei piedi in coordinate dell'aula segnaposto, `name`, `model` opzionale) e `tuning` (tempo di rivelazione, angolo del fascio, sensibilita', torcia, bagliore). Testi e tempi delle voci: `src/content/voci.js`.
- `public/models/santa-chiara.glb` (opzionale): vedi sopra (Santa Chiara).
- `public/models/suora.glb` (opzionale): sostituisce la sagoma segnaposto di tutte le suore (stessa validazione del .glb dell'aula; se manca o non e' valido resta il segnaposto). Convenzioni: piedi nell'origine, rivolta verso +Z, alta circa 1,7 m; scala/posizione in `tuning.model.transform`. Per usare un modello diverso per una suora: `model: '/models/altra.glb'` nella sua voce. Il bagliore agisce sull'emissivo dei materiali (cloni, quindi il modello originale non cambia).

Sul telefono (`PhoneView.vue`), in fase `stadio2` c'e' un'area grande per lo swipe (pointer events, `touch-action: none`): durante il movimento invia `drag` (max ~30/s) e al rilascio `swipe`. Se il telefono si riconnette, il display rinvia fase, testo e numero di scomparti visti.

### File dello stadio 2

- **Parametri**: `src/content/stadio2.js`: `tuning` (attrito, guadagni, soglie, tempi, dimensioni e posizione del cilindro). Le didascalie lorem non ci sono piu': i testi delle suore sono in `src/content/voci.js`.
- **Modelli 3D opzionali** (stessa validazione del .glb dell'aula; se mancano o non sono validi si usa il segnaposto):
  - `public/models/aula2.glb`: seconda aula (trasformazione e posa camera in `variants[2]` di `src/aula/config.js`).
  - `public/models/aula3.glb`: terza stanza (finale, di notte). Se manca si usa l'aula segnaposto senza cilindro. Posa camera e trasformazione in `variants[3]` di `src/aula/config.js` (di default la stessa della seconda). Le luci della stanza 3 sono aggiunte dal codice (luna), quindi il modello puo' non averne.
  - `public/models/cilindro.glb`: sostituisce il cilindro segnaposto (e il suo contenuto). Convenzioni: asse Y, centrato nell'origine, scomparto 0 rivolto verso +Z, gli altri a 120 e 240 gradi; scala/posizione in `tuning.cilindro.transform`. Dimensioni e distanza dalla camera: `tuning.drum` (usate per il segnaposto e per la distanza).

## Fase 05: chiusura e reset

1. **Chiusura**: quando la clip di Santa Chiara e' finita e passano `chiusura.closeDelay` (2 s, in `src/content/stadio3.js`), `Stadio3.vue` emette `chiusura`. In debug c'e' il pulsante **Vai alla chiusura** (cartella Stadio 3; ferma la sua voce).
2. **Risalita luminosa** (`Stadio2.vue`, ~7 s, `chiusura.riseSeconds`): la camera sale (`lift`) e si inclina verso l'alto (`tilt`) mentre la scena sfuma nella nebbia bianca (si ricrea lo strato di nebbia e sale un velo bianco); poi ~1 s di bianco (`holdWhite`); il reset parte solo quando sono passati entrambi e la voce `chiusura` e' finita. All'inizio parte la voce `chiusura` (con sottotitolo) e il telefono riceve `phase: fine`, "Grazie per la visita" e una vibrazione (l'audio sul telefono finisce comunque).
3. **Telefono**: schermata "Sessione conclusa" / "Grazie per la visita" con il logo. Si ferma tutto e si **chiude la connessione** (niente riconnessione); il fatto e' ricordato in `sessionStorage` (`ended-CODICE`), quindi ricaricando la pagina del vecchio codice resta la schermata finale.
4. **Reset** (`DisplayView.vue`, `Stadio2` emette `fine`): chiude la connessione, genera un **nuovo codice** con `randomCode()`, lo salva in `sessionStorage`, si riconnette e torna alla Fase 01 (nebbia bianca, logo, QR nuovo) con una dissolvenza dal bianco. Tutti gli stadi si rimontano da zero.

## Come funziona l'abbinamento

1. Il display genera un codice di 4 caratteri (senza O/0/I/1), lo salva in `sessionStorage` (un reload mantiene la stanza) e mostra un QR con `https://<host>/c/CODICE` piu' il codice scritto.
2. Il telefono inquadra il QR (oppure apre `/c` e digita il codice). Entrambi aprono un WebSocket verso `/api/room/CODICE/ws?role=display|phone`, che il Worker inoltra al Durable Object `Room` di quel codice (API Hibernation).
3. Alla connessione del telefono il QR sparisce e il display mostra "Connesso / Premi INIZIA sul telefono"; dopo INIZIA e prima del primo soffio, "Soffia nel microfono". Se il telefono si disconnette riappare il QR con "Telefono disconnesso". I client si riconnettono da soli (backoff esponenziale). Quando un telefono (ri)compare, il display rinvia fase, testo e progresso correnti.
4. Sul telefono si tocca **INIZIA** (gesto necessario per i permessi, soprattutto su iOS) e si soffia. Il telefono invia il livello ~20 volte al secondo; **soglia e calibrazione restano sul display** (`params.threshold` in `Stadio1.vue`).

Una stanza ha al massimo un telefono: un nuovo telefono sostituisce il precedente (che viene chiuso con codice 4000 e non si riconnette). Il microfono funziona solo su **HTTPS** o `localhost`.

## Formato dei messaggi

JSON `{ "t": "tipo", ... }`. Il server inoltra al ruolo opposto qualunque messaggio con `t` stringa, senza interpretarlo.

| Tipo | Direzione | Contenuto |
|------|-----------|-----------|
| `peer` | server -> client | `{role, connected}`: stato dell'altro ruolo (inviato anche al momento della connessione) |
| `mic` | telefono -> display | `{level}` 0..1, gia' smussato |
| `hint` | display -> telefono | `{text}` testo grande sul telefono |
| `vibrate` | display -> telefono | `{pattern}` per `navigator.vibrate` |
| `phase` | display -> telefono | `{phase}`: `ingresso`, `stadio1` (si soffia) o `fine-stadio1` (il telefono ferma il microfono) |
| `progress` | display -> telefono | `{value}` 0..1, circa 5 volte al secondo quando cambia |
| `phase` (stadio 2, 3) | display -> telefono | `stadio2-attesa` (transizione), `stadio2` (si fa girare il cilindro), `stadio3` (terza stanza, notte: fine) |
| `drag` | telefono -> display | `{dx}` pixel trascinati dall'ultimo invio (+ = destra), max ~30/s: il cilindro segue il dito |
| `swipe` | telefono -> display | `{v}` velocita' orizzontale in px/ms al rilascio (segno = direzione): aggiunge velocita' angolare |
| `seen` | display -> telefono | `{count}` 0..3 scomparti visti (pallini sul telefono) |
| `look` | telefono -> display | stadio 3: `{yaw, pitch}` radianti relativi alla vista iniziale (yaw + = sinistra, pitch + = su), ~30/s solo se cambia |
| `recenter` | telefono -> display | stadio 3: nessun contenuto. Il telefono ha preso la posizione attuale come "dritto davanti" (look torna a 0,0): il display riallinea la vista verso il palco in ~0,8 s |
| `move` | telefono -> display | stadio 3: `{x, y}` joystick, ciascuno -1..1 (x destra, y avanti), ~20/s mentre e' attivo e `{0,0}` al rilascio; senza messaggi per 500 ms il display si ferma |
| `found` | display -> telefono | stadio 3: `{count}` 0..3 suore trovate (pallini) |
| `phase` (stadio 3) | display -> telefono | `stadio3` (si cammina e si cercano le suore), `santa-chiara` (raggiunta Santa Chiara: sguardo e joystick restano attivi, suggerimento "Guarda lo schermo") |
| `inizia` | telefono -> display | nessun contenuto: INIZIA premuto, permessi concessi. Il display parte (stadio 1) e risponde con `phase: stadio1`. Se il telefono si ricarica puo' essere inviato di nuovo: il display riallinea lo stato |
| `skip` | telefono -> display | nessun contenuto: stadio 2, salta la scoperta e va alla fase B (il telefono lo abilita solo dopo la 1a storia vista) |
| `phase` (ingresso, intro, fine) | display -> telefono | `ingresso` (fase 01, in attesa di INIZIA), `intro` (suona l'introduzione dopo INIZIA) e `fine` (fase 05: sessione conclusa, il telefono si disconnette) |
| `play` | display -> telefono | `{id}` riproduci subito la clip intera (id in `voci.js`: `intro`, `livello1-a`, `livello1-b`, `livello2`, `suora-1/2/3`, `livello3`, `santa-chiara`, `chiusura`). Se non e' ancora decodificata parte appena pronta. **Tratto**: `{id, from, to, n}` suona solo da `from` a `to` secondi (il telefono fa `source.start(0, from, to - from)`); `n` e' un numero progressivo che il telefono rimanda in `audio-started`/`audio-ended`, cosi' il display non confonde un tratto col successivo. Usato nello stadio 1: da `max(fine riga precedente, t0 - 0,15)` a `t1 + 0,25` s, cosi' le pause restano naturali |
| `stop` | display -> telefono | nessun contenuto: ferma la clip in corso (SKIP, salti di debug) |
| `audio-started` | telefono -> display | `{id, late[, n]}` la clip e' partita; `late` = secondi trascorsi tra `play` e l'avvio (decodifica in ritardo). Il display ne tiene conto per i sottotitoli |
| `audio-ended` | telefono -> display | `{id[, n]}` fine naturale della clip (o del tratto) |
| `speed` | display -> telefono | `{value}` 0..1 velocita' del cilindro rispetto alla soglia (fase B), ~10/s |

## Voci, audio e sottotitoli

- **Audio**: i file mp3 stanno in `public/audio/` (serviti come `/audio/<file>`): `intro`, `livello1-a` e `livello1-b` (riproduzione a tratti, una riga per volta, guidata dal soffio), `livello2`, `suora-1` (Suor Angela, ferro per le ostie), `suora-2` (Suor Lucia, ago e filo), `suora-3` (Suor Chiara Maria, erbe dell'orto), `livello3`, `santa-chiara`, `chiusura`.
- **Contenuto**: `src/content/voci.js` (generato). Per ogni clip: `id`, `file`, `speaker` (`null` = narratore, altrimenti il nome mostrato sopra la riga), `duration` (s) e `lines: [{t0, t1, text}]` (secondi dall'inizio della clip). In testa: `subtitleOffset` (anticipo/ritardo globale in s, positivo = sottotitoli piu' tardi, regolabile da Tweakpane) e `subtitleHold` (quanto resta una riga dopo la sua fine). I tempi sono numeri semplici: si possono ritoccare a mano.
- **Allineamento**: `node scripts/allinea-sottotitoli.mjs` rigenera `voci.js` dal copione esatto (senza i tag ElevenLabs) e dai blocchi di parlato misurati (separati da pause >= 0,3 s), scritti nello script. Divide il testo in righe corte (una frase, al massimo ~72 caratteri, tagli a fine frase / puntini / virgole) e assegna i blocchi alle righe in proporzione ai caratteri, preferendo i tagli sulle pause (programmazione dinamica). `--stampa` mostra il risultato senza scrivere. **Attenzione**: rilanciarlo sovrascrive i ritocchi a mano di `voci.js`; per cambiare testi o blocchi modifica lo script.
- **Riproduzione sul telefono** (`src/phoneAudio.js`): dentro il gesto INIZIA si usa lo stesso `AudioContext` del microfono (`startMic()` lo restituisce e `mic.stop()` non lo chiude piu'). Subito si scaricano e decodificano tutte le clip in ordine di esperienza (`intro` per prima) in `AudioBuffer`; si suona con `AudioBufferSourceNode` -> `GainNode` -> uscita. Il telefono mostra "♪ in ascolto" o il nome di chi parla, e "Ascolta…" dove non si deve fare nulla. Mentre l'audio suona (e per 0,5 s dopo) il livello del microfono inviato e' 0: niente falsi soffi. **Eccezione: nello stadio 1** (`phase: stadio1`) il livello NON si azzera, perche' la voce suona mentre si soffia (il progresso si bloccherebbe): `getUserMedia` e' richiesto con `echoCancellation: true` (`noiseSuppression` e `autoGainControl` restano `false`, `src/mic.js`) per togliere la voce dal microfono; la soglia (`threshold`, pannello debug) resta quella e va tarata sul telefono vero. A fine sessione (`phase: fine`) il contesto si chiude solo quando la clip `chiusura` ha finito.
- **Regia sul display** (`src/voice.js`, un solo controllore per connessione creato in `DisplayView.vue`): `voice.play(id)` invia `{t:'play', id}` e risolve quando la clip finisce; `voice.playSegment(id, riga)` invia `{t:'play', id, from, to, n}` per una sola riga (i sottotitoli mostrano quella riga; l'orologio parte da `from`); `voice.stop()` invia `{t:'stop'}`. I sottotitoli (componente condiviso `Subtitles.vue`: in basso al centro, Garabosse, riquadro scuro, dissolvenza ~0,25 s, nome in grottesco sopra la riga) vanno a un **orologio proprio** che parte quando si invia `play` e si corregge con `late` di `audio-started`. La clip e' finita a `audio-ended` oppure a durata + 0,3 s: se il telefono non risponde il display non si blocca.
- **Flusso**: INIZIA -> `intro` (nebbia bianca, logo) -> Livello 01: soffio + narrazione a tratti (`livello1-a` poi `livello1-b`, una riga per volta) -> nebbia fitta -> Livello 02: nebbia che si dirada, `livello2` con la camera che avanza verso la ruota, poi cilindro: una clip per suora (a fine giro, un oggetto per swipe) -> SKIP o 3a clip -> fase B (notte) -> Livello 03: `livello3`; Santa Chiara: `santa-chiara` (+2 s) -> fase 05: risalita luminosa con `chiusura`; il reset aspetta la fine della voce.
- **Debug** (`?debug` sul display, cartella **Voci** del pannello): **Audio anche sullo schermo** (acceso di default in debug: stesse clip, anche i tratti con `from`/`to` (`currentTime` + timer di stop), con `HTMLAudioElement` sul display, per provare senza telefono; spegnilo se c'e' un telefono vero), **Offset sottotitoli (s)** e **Salta la voce** (fa finire subito la clip in corso). Con `?debug&scena=aula` si parte dal Livello 01 senza intro.
- **iPhone**: con il microfono attivo l'audio puo' uscire dall'altoparlante dell'auricolare (piano) invece che dalle casse: si consigliano le **cuffie**.

## Modelli finali (public/models/finali/)

Dal momento in cui i modelli del modellatore sono nel progetto, **tutte e tre le aule, la ruota, gli oggetti, i fantasmi e Santa Chiara sono quelli veri**. Il vecchio codice segnaposto resta come ripiego: se un file principale manca o non e' un .glb valido (si controllano i 4 byte `glTF`) si prova il vecchio percorso (`/models/aula*.glb`) e poi l'aula procedurale. Note del modellatore: `docs/LEGGIMI-modellatore.md`; anteprime: `docs/anteprime-modelli/`. Tutto e' in **scala di grigi** (non aggiungere colori). Unita' metri, Y verso l'alto, i 3 livelli hanno la stessa origine: navata x -3,5..3,5, portico z = -9, abside z = +8.

| File | Dove si usa |
|---|---|
| `aula_L1.glb` | Livello 01 (Stadio1): aula chiara, materiali con emissivo. Luci neutre (`finali.l1`) e nebbia chiara |
| `aula_L2.glb` | Livello 02 (Stadio2). **Contiene gia' la ruota**: nodo `ruota_drum` (gira attorno a Y) e `ruota_frame` (il muro con l'apertura). `ruota.glb` (la stessa ruota da sola) non e' usato |
| `aula_L2_points.glb` | Polvere/memoria sopra il livello 02: punti additivi con opacita' bassa (`finali.dust`, `opacity: 0` per toglierla) |
| `ferro_ostie.glb`, `gomitolo_ago.glb`, `spezie.glb` | Oggetti sul ripiano della ruota: scomparto 0 -> ferro (Suor Angela, `suora-1`), 1 -> gomitolo (Suor Lucia, `suora-2`), 2 -> spezie (Suor Chiara Maria, `suora-3`). Sono figli di `ruota_drum`, quindi girano con la ruota |
| `aula_L3_points.glb` | Livello 03: l'aula e' solo una nuvola di ~275k punti (shader della lanterna, vedi sotto) |
| `aula_L3_shell.glb` | Occlusore nero del livello 03: scrive solo la profondita' (`colorWrite=false`), cosi' i punti dietro i muri non si vedono |
| `aula_L3_ghosts.glb` | Le 6 suore (`monaca_01..06`) e `santa_chiara`, come punti. I nodi sono ai piedi e **non** contengono la posizione: la posizione e la rotazione (da `aula_L3_info.json`, `ghost_placement`) stanno in `src/content/stadio3.js` |
| `aula_L3_info.json`, `santa_chiara.glb` | `santa_chiara.glb` e' la stessa figura che sta gia' in `aula_L3_ghosts.glb` (non caricato); il JSON e' solo documentazione (posizioni, percorso camera) |

**Codice**: `src/aula/finali.js` (carica e prepara ogni livello: lightshafts additivi, edera a cutout, ruota, oggetti, fantasmi), `src/aula/pointsReveal.js` (shader dei punti e cono della lanterna), `src/aula/config.js` (sezione `finali`, camere e limiti di camminata), `src/content/stadio3.js` (suore, lanterna, Santa Chiara). Un livello alla volta: la stanza vecchia viene smaltita (geometrie, materiali, texture) quando arriva la nuova, e la terza si precarica sotto il buio. `setPixelRatio(min(dpr, 2))`; col livello 03, se i frame durano piu' di ~34 ms la risoluzione scende da sola di un quarto di pixel ratio alla volta (minimo 1).

### Livello 01
Camera dal portico (z -8,4, occhio 1,6 m) verso +Z, il soffio la porta avanti lungo la navata e si ferma a circa meta' (`stopFraction` 0,55 = z circa -0,5): `camera.model` in `config.js`. Luci: `finali.l1` (`hemi`, `sun`, colore di sfondo/nebbia). Pannello debug: partenza z, arrivo z, quota occhio, punto di arresto.

### Livello 02: la ruota
- **Una sola apertura**: il tamburo e' un cilindro con un'apertura larga ~140 gradi (centrata su +Z nel modello) e un ripiano a mezzaluna. Non ha tre scomparti. I 3 oggetti (ferro, gomitolo, spezie) stanno **tutti nello stesso punto**, al centro dell'apertura sul ripiano, ma **se ne vede uno alla volta**: `wheel.stepDeg` non esiste piu'. Nodi `scomparto_0..2` (`visible` acceso a turno da `Stadio2.vue`).
- In fase A il tamburo parte con l'apertura verso la camera (theta = PI) **vuota** e ogni swipe fa un giro completo (vedi "Stadio 2"); in fase B gira libero (la notte sale con la velocita', come prima); l'ultimo oggetto resta nel tamburo.
- Camera: parte dall'ingresso (dietro le colonne) e arriva davanti all'apertura (muro della ruota a z circa 0,43, tamburo in z = 1). Pannello debug "Camera, ruota e polvere": partenza della camera, distanza dalla ruota, quota dell'occhio, quota guardata, opacita' e dimensione della polvere, scala di ogni oggetto. Il ferro e' inclinato di 65 gradi verso la camera (`tiltXDeg`) perche' piatto si leggeva male.
- Luci: `finali.l2` (ambiente, sole e un faro `wheelLight` davanti alla ruota). La notte (luci che scendono) resta neutra, in grigio, con i modelli finali.

### Livello 03: la lanterna a punti
- Ogni punto ha una luminosita' = colore x (base + forza x fascio). Il fascio e' un cono attorno alla direzione della camera (il telefono e' la lanterna), sfumato ai bordi e con la distanza. Le uniformi sono condivise (`beamUniforms`) e le aggiorna `Stadio3.vue` a ogni frame.
- **Aula**: base 0,1 (si intuisce la navata al buio); **suore**: base 0 = invisibili finche' non le illumini; mentre tieni il fascio su una suora si accende, dopo `revealSeconds` (1,5 s) e' "trovata" (contatore e pallini sul telefono: **6**) e resta tenue. Fluttuano piano (`y = 0,08 sin(1,5 t) + 0,08`).
- **Santa Chiara**: sempre visibile (non dipende dalla lanterna), a (0, 0,3, 7,7) rivolta alla navata; l'aureola e i raggi (i punti oltre `haloInnerR` dal centro `haloCenterY`) pulsano, di piu' mentre parla; quando si arriva a `speakDistance` (4 m) la luminosita' sale a pieno.
- **Camminata**: parte dal portico (z -8,4) guardando +Z; limiti |x| <= 1, z da -8,4 a 6 (`variants[3].walk.model`); la quota dell'occhio sale da 1,6 a 1,95 sul palco (z > 4,5). "Stabilizza" riallinea la vista a +Z, verso Santa Chiara.
- **Come regolare** (pannello `?debug`, cartella "Stadio 3 > Lanterna a punti"): livello al buio, forza e bordo del fascio, portata, dimensione dei punti, luminosita' delle suore, Santa Chiara e pulsazione. Valori di partenza in `src/content/stadio3.js` (`beamAngleDeg` 13, `beam`, `ghost`, `santa`) e `finali.l3` in `config.js` (`base`, `size`...).
- Per le prove: `?debug&scena=aula&stadio=3` parte dal livello 03 (pulsante "Teletrasporta davanti a Santa Chiara"); `?debug&scena=aula&stadio=2` dal 02 ("Salta alla fase B", "Salta alla notte").

## Aula Magna

- **Testi**: non ci sono piu' testi nello stadio 1 (`src/content/intro.js` e' stato eliminato): le parole sono nelle voci e nei sottotitoli (`src/content/voci.js`). Con `prefers-reduced-motion` il dondolio della camera e' spento.
- **Modello 3D**: i modelli veri sono in `public/models/finali/` (vedi "Modelli finali"). In alternativa (ripiego) metti il file in `public/models/aula.glb` (vedi `public/models/README.txt`), poi `npm run build`. Se manca, o non e' un .glb valido, si usa l'aula segnaposto procedurale (`src/aula/placeholder.js`). Niente Draco/Meshopt per ora.
- **Camera**: `src/aula/config.js`. `camera.placeholder` e `camera.model` hanno `start`, `end` (posizione dell'occhio) e `lookStart`, `lookEnd` (punto guardato), in metri. `stopFraction` (0..1, default 0.5) e' la frazione del percorso a cui ci si ferma. Altri parametri: `fov`, nebbia 3D, dondolio, `modelTransform` (scala/posizione/rotazione del .glb).

## Sviluppo e test in locale

```bash
npm install
npm run dev:full   # vite build + wrangler dev su http://localhost:8787 (app + Worker + Durable Object)
```

Test su un solo computer: apri `http://localhost:8787/?debug` (display), poi dal pannello **Telefono finto > Apri telefono finto** (apre `/c/CODICE?debug` in un'altra finestra). Sul telefono finto premi "Avvia senza microfono" (equivale a INIZIA) e porta lo slider "livello finto" sopra la soglia (0,7 di default) per soffiare. Oppure, senza telefono, usa **Tieni premuto per soffiare** sul display.

In alternativa `npm run dev` (solo Vite, http://localhost:5173) con `wrangler dev --port 8787` in un altro terminale: Vite inoltra `/api` (anche WebSocket) alla porta 8787. Dopo modifiche al frontend `dev:full` richiede di rifare la build.

Per provare il microfono vero da telefono serve HTTPS (es. dopo il deploy, o un tunnel).

## Telefono finto da terminale

`scripts/telefono-finto.mjs` simula il telefono senza telefono vero (Node 24, WebSocket globale): `node scripts/telefono-finto.mjs localhost:8787 CODICE` (oppure `wss://mio-worker.workers.dev CODICE`). **Non riproduce audio**: a `{t:'play', id[, from, to, n]}` risponde `audio-started` (late 0, con `n`) e, dopo la durata della clip o del tratto (`to - from`, letta da `src/content/voci.js`), `audio-ended`; `stop` annulla. Stadio 1: soffia (`mic` 0,8, 20/s) per tutto lo stadio, solo quando il suggerimento dice "Soffia…". Stadio 2 fase A: **uno swipe per oggetto** (v 1,2); il successivo solo quando e' arrivato `seen` (giro finito) e la clip della suora e' finita (`audio-ended` finto). Fase B: dito frenetico (colpi di 250 ms con `drag` dx=35 a 30/s, rilascio `swipe` v 2,5, pausa 80 ms). Stadio 3: prima spazza lo sguardo (`look`, yaw da -pi a +pi e ritorno a 0,25 rad/s, pitch -0,1, 30/s: il fascio resta ~1,9 s su ogni suora) per al massimo ~25 s o finche' ha trovato 2 suore; poi invia `recenter` e `look` 0,0 e cammina in avanti (`move` x 0, y 1, 20/s) verso Santa Chiara finche' non arriva la fase `santa-chiara` (ne stampa il tempo). Allora rilascia il joystick (`move` 0,0) e aspetta la fase `fine` (chiusura: ~2 s dopo la fine della voce di Santa Chiara, piu' ~7 s di risalita): ricevuta quella esce con 0; con 1 dopo **420 s** (le voci allungano l'esperienza: ~5-6 minuti in tutto). All'ingresso invia `{t:'inizia'}` (come INIZIA) finche' lo schermo non passa a `intro`. L'opzione `--una` non esiste piu'.

## Parametro `?debug`

- Display: pannello Tweakpane con soglia, forza, **durata totale del soffio (s)**, velocita' di richiusura della nebbia, **punto di arresto** della camera, densita'/opacita' nebbia, lettura di **progresso** e livello in ingresso, e i pulsanti **Tieni premuto per soffiare** (soffio simulato a piena forza finche' e' premuto), **Salta alla fine**, **Ricomincia stadio** (progresso a 0, nebbia chiusa, fase `stadio1`) e la cartella **Telefono finto**.
- `?debug&scena=aula`: salta l'abbinamento (niente QR): si parte subito e si soffia col pulsante di debug.
- Display, cartella **Stadio 2** (nel pannello dello stadio 1): pulsante **Vai al secondo stadio** (salta alla transizione con la nebbia fitta). `?debug&stadio=2` parte direttamente dallo stadio 2.
- Display nello stadio 2: cartella **Stadio 2** con attrito, guadagno swipe, soglia velocita', velocita' di scurimento/schiarimento, **salita/discesa notte**, letture di velocita'/**Notte**/visti e i pulsanti **Salta alla fase B** e **Salta alla notte** (porta la notte a 1 e fa il cambio di stanza). `?debug&stadio=3` parte direttamente dalla terza stanza, di notte, con lo stadio 3 attivo (fase telefono `stadio3`). Le frecce **sinistra/destra** simulano gli swipe (ogni pressione aggiunge velocita', tenendole premute si ripete).
- Display nello stadio 3: cartella **Stadio 3** con **velocita' camminata**, **distanza parlata Santa Chiara**, sensibilita', angolo del fascio, intensita' della torcia, tempo di rivelazione, letture **Trovate** e **Posizione**, pulsanti **Rivela tutte**, **Vai alla chiusura** (salta alla fase 5: risalita luminosa e reset) e **Teletrasporta davanti a Santa Chiara** (mette il giocatore a ~75% di `speakDistance` da lei, quindi la fa parlare). Il mouse (tasto premuto e trascinamento) gira lo sguardo e **W/A/S/D** camminano.
- `?debug&stadio=4` e' solo un alias di `?debug&stadio=3` (l'avvicinamento automatico non esiste piu'). Il pannello non ha piu' attese minima/massima ne' durata avvicinamento.
- Telefono nello stadio 3: pulsante **Usa trascinamento** (sguardo col dito/mouse anche se c'e' il giroscopio).
- Telefono: slider "livello finto" e pulsante "Avvia senza microfono"; nello stadio 2 i pulsanti **◀ swipe / swipe ▶** per provare col mouse.

## Aggiungere un nuovo sensore

1. Sul telefono (`src/components/PhoneView.vue`) leggi il sensore e invia `net.send({ t: 'tilt', beta, gamma })` con un throttle (es. 20 Hz). Non serve alcuna modifica al server.
2. Sul display registra `net.on('tilt', (m) => ...)` (vedi `Stadio1.vue` per `mic`) e usa i valori; la logica/soglie restano sul display.
3. Se serve un permesso con gesto utente (es. `DeviceOrientationEvent.requestPermission` su iOS), chiamalo dentro `onStart`.
4. Per dare feedback al telefono, il display invia `hint`, `vibrate` o nuovi tipi gestiti con `net.on` in `PhoneView.vue`.

## Struttura

- `src/components/Logo.vue`, `LevelBadge.vue`: logo (maschera CSS) e badge dei livelli. `src/assets/logo-crypta.svg`, `public/fonts/`: logo e font.
- `src/App.vue`: routing (`/`, `/c`, `/c/CODICE`).
- `src/components/DisplayView.vue`: stanza, connessione e macchina a stati degli stadi (1 -> 2 -> reset -> 1; lo stadio 3 e' dentro `Stadio2.vue`, che lo monta; a fine sessione genera un nuovo codice e si riconnette).
- `src/components/Stadio2.vue`: stadio 2 sul display (seconda aula, nebbia che si dirada, cilindro, fisica, fasi A/B, voci delle suore, notte e terza stanza). `PairCard.vue`: QR e codice.
- `src/components/Stadio3.vue`: stadio 3 (suore, torcia, sguardo, rivelazione, voci, camminata, Santa Chiara). `src/aula/suora.js`, `src/aula/santaChiara.js`: suora e Santa Chiara segnaposto. `src/orientation.js`: giroscopio -> yaw/pitch. `src/content/stadio3.js`: suore, parametri e testi dei popup delle suore e frase del narratore sul telefono. `src/content/stadio1.js`: tratti di narrazione e soglie dello stadio 1.
- `src/aula/finali.js`, `src/aula/pointsReveal.js`: caricamento dei modelli finali e shader dei punti (vedi "Modelli finali"). `src/aula/drum.js`: cilindro segnaposto (ripiego). `src/content/stadio2.js`: parametri dello stadio 2.
- `src/components/Stadio1.vue`: tutto lo stadio 1 sul display (aula, nebbia, progresso, sequenza delle voci, QR, pannello debug, messaggi al telefono).
- `src/components/PhoneView.vue`, `PhoneCode.vue`: controller e inserimento codice.
- `src/aula/` (`scene.js`, `loadRoom.js`, `placeholder.js`, `config.js`): scena 3D dell'aula e percorso della camera.
- `src/fog.js`, `src/fogLayer.js`: nebbia Three.js (sprite) su un canvas trasparente sopra l'aula.
- `src/net.js`: client WebSocket con riconnessione. `src/mic.js`: rilevamento del soffio. `src/voice.js`, `src/phoneAudio.js`, `src/components/Subtitles.vue`, `src/content/voci.js`, `scripts/allinea-sottotitoli.mjs`: voci e sottotitoli (vedi "Voci, audio e sottotitoli").
- `src/worker/index.js`: Worker e Durable Object `Room`.

## Deploy su Cloudflare

```bash
npx wrangler login   # solo la prima volta
npm run deploy       # vite build && wrangler deploy
```

`wrangler.jsonc`: asset statici in `dist` con fallback SPA; solo `/api/*` passa dal Worker (`run_worker_first`). Il Durable Object `Room` usa SQLite (`new_sqlite_classes`), disponibile nel piano gratuito.

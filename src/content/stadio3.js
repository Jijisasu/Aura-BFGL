// Stadio 3 (le suore): posizioni e parametri (le voci e i sottotitoli stanno in src/content/voci.js; le suore trovate sono mute). Modifica qui testi e valori.
//
// MODELLI FINALI: le 6 suore e Santa Chiara stanno in public/models/finali/aula_L3_ghosts.glb (nodi monaca_01..06 e
// santa_chiara, con l'origine ai piedi e rivolte verso +Z nel nodo). I nodi NON contengono la posizione: si applicano
// qui position (piedi, metri) e rotY (gradi attorno a Y), presi da aula_L3_info.json (ghost_placement).
// Coordinate dell'aula finale: la navata va da z = -4,5 a 7,5, il portico (dove si parte) e' a z = -9, l'abside a z = +8.
// height = altezza della figura (m), serve per puntare il fascio al centro del corpo.
export const suore = [
  { id: 'monaca_01', name: 'In piedi vicino all\'ingresso', node: 'monaca_01', position: [-1.1, 0, -4.0], rotY: 165, height: 1.65 },
  { id: 'monaca_02', name: 'Tre quarti, mani in preghiera', node: 'monaca_02', position: [1.3, 0, -1.5], rotY: 190, height: 1.7 },
  { id: 'monaca_03', name: 'In ginocchio accanto alle tombe', node: 'monaca_03', position: [0.9, 0, 1.3], rotY: 170, height: 1.28 },
  { id: 'monaca_04', name: 'Curva con le mani giunte', node: 'monaca_04', position: [-1.1, 0, 3.3], rotY: 15, height: 1.47 },
  { id: 'monaca_05', name: 'Capo chino', node: 'monaca_05', position: [1.2, 0, 4.4], rotY: 200, height: 1.63 },
  { id: 'monaca_06', name: 'Di profilo, attraversa la navata', node: 'monaca_06', position: [-0.5, 0, 5.9], rotY: 0, height: 1.66 },
]

// POPUP DELLE SUORE: quando una suora viene rivelata dalla lanterna compare vicino a lei un riquadro con un testo breve che si
// scrive lettera per lettera (macchina da scrivere): il nome/titolo piccolo sopra (grottesco), il testo in serif.
// Le suore non hanno voce. Santa Chiara NON ha popup (ha voce e sottotitoli).
// ===== TESTI SEGNAPOSTO: SOSTITUIRE =====
// Qui sotto ci sono 6 voci PROVVISORIE, ricavate dalle note del modellatore (aula_L3_info.json, ghost_placement). L'ordine e'
// quello delle suore sopra (monaca_01 .. monaca_06). Sostituisci `titolo` e `testo` con i testi veri.
// Frasi delle suore (popup, senza voce): assegnate in ORDINE DI SCOPERTA (la prima suora illuminata dice la prima frase, ecc.) e
// legate a quella suora; dopo l'ultima si riparte dalla prima (5a suora = frase 1, 6a = frase 2). Il popup ricompare ogni volta
// che la suora rientra nel fascio.
export const popupSuore = [
  { titolo: '', testo: 'Ero qui prima di te.' },
  { titolo: '', testo: 'Non avere paura del silenzio.' },
  { titolo: '', testo: 'Fuori c\'era il mondo. Qui dentro, c\'eravamo noi.' },
  { titolo: '', testo: 'Ho contato queste pietre. Una per ogni giorno.' },
]
// Frase del narratore mostrata sul TELEFONO quando l'ultima frase delle suore ha finito di scriversi
export const fraseTelefono = 'Qualcuno ti aspetta in fondo. Tieni ferma la luce.'
// comportamento dei popup: velocita' di scrittura (lettere al secondo), secondi con il testo completo prima della dissolvenza,
// durata della dissolvenza, secondi fuori dal fascio dopo i quali il popup si spegne, distanza sopra la testa (px)
// reenterDwell = secondi nel fascio dopo i quali il popup ricompare quando la suora rientra
export const popupTuning = { typeSpeed: 32, hold: 4, fade: 0.7, leaveAfter: 0.5, lift: 28, reenterDwell: 0.4 }

// SEGNAPOSTO (si usa solo se i modelli finali non si caricano: aula segnaposto con ingresso a z = +22, palco a z = -22).
// La camera sta ferma a circa (0, 2.6, 0) e guarda verso il palco (-Z).
export const suorePlaceholder = [
  { id: 'sinistra', name: 'La suora tra i sedili', position: [-5.2, 0.84, 0.5], height: 1.7 },
  { id: 'destra', name: 'La suora vicino alla parete', position: [7.4, 0.24, -5], height: 1.7 },
  { id: 'palco', name: 'La suora sul palco', position: [-6.5, 0.9, -15.5], height: 1.7 },
  { id: 'sinistra2', name: 'Seconda suora a sinistra', position: [-3.2, 0.6, -7], height: 1.7 },
  { id: 'destra2', name: 'Seconda suora a destra', position: [4.6, 0.5, -9], height: 1.7 },
  { id: 'fondo', name: 'La suora in fondo', position: [2.5, 0.9, -14], height: 1.7 },
]

// Santa Chiara: la quarta e ultima figura. Sta sul palco, al centro, sempre visibile fin dall'inizio dello stadio con
// un bagliore tenue (idleLevel). Non si trova con la torcia: quando il giocatore arriva a speakDistance metri da lei
// (distanza orizzontale) bagliore e luce salgono a pieno in intensifySeconds e parte la sua voce 'santa-chiara' (una volta sola). `position` = punto dei PIEDI (coordinate dell'aula segnaposto).
// Segnaposto: come la suora ma piu' alta (scale), veste avorio, aureola e luce calda. Modello opzionale: /models/santa-chiara.glb
// (stesse convenzioni di suora.glb: piedi nell'origine, rivolta verso +Z, alta ~1,7 m prima della scala `scale`).
export const santaChiara = {
  name: 'Santa Chiara',
  position: [0, 0.3, 7.7], // modelli finali: sul palco in fondo all'abside
  rotY: 180, // gradi: rivolta verso la navata (-Z)
  haloCenterY: 1.85, // modelli finali: centro dell'aureola (m, locale) e raggio interno oltre il quale i punti sono aureola/raggi (pulsano)
  haloInnerR: 0.3,
  placeholderPosition: [0, 0.9, -16.5],
  speakDistance: 4, // m (orizzontali): entro questa distanza si illumina e parla
  // AVVICINAMENTO FINALE: mentre parla si puo' continuare a camminare. Negli ultimi `lead` secondi della sua clip (o subito se
  // si preme "Salta") il telefono perde joystick e sguardo e la camera, in `seconds` secondi con andamento dolce, va e si gira
  // verso un punto fisso davanti a lei: `distance` metri dai suoi piedi (verso la navata), occhio alla quota della navata
  // sul palco; guarda il suo volto/aureola a `lookY` metri sopra i suoi piedi
  approach: { lead: 4, seconds: 3.5, distance: 1.6, lookY: 1.95 },
  idleLevel: 0.2, // livello di bagliore/luce/aureola prima di parlare (0..1): fioco ma ancora rintracciabile al buio
  intensifySeconds: 1.5, // tempo per salire da idleLevel a 1
  scale: 1.15, // rispetto alla suora
  color: 0xe9e0cc, // veste avorio
  glowColor: 0xffd9a0,
  glowIntensity: 0.55, // emissivo a glow = 1
  haloColor: 0xffd98a,
  haloRadius: 0.27, // m, prima della scala
  lightColor: 0xffc880,
  lightIntensity: 5, // PointLight a glow = 1
  lightDistance: 14,
  model: {
    url: '/models/santa-chiara.glb',
    transform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
  },
}

export const tuning = {
  // camminata (stadio 3): velocita' a stick pieno (m/s), smorzamento di accelerazione/decelerazione (piu' alto = piu'
  // pronto), ritardo oltre il quale senza messaggi `move` ci si ferma (ms), lieve ondeggiamento del passo (m; spento con
  // prefers-reduced-motion) e sua frequenza (passi/s a stick pieno)
  walkSpeed: 2.2,
  walkDamp: 6,
  moveStaleMs: 500,
  bobAmount: 0.02,
  bobFreq: 1.8,
  // dopo `recenter` dal telefono la vista torna avanti (verso il palco) con una dissolvenza di questa durata (s)
  recenterSeconds: 0.8,
  // pausa (s) tra l'arrivo da Santa Chiara (che comincia ad illuminarsi) e l'inizio della sua voce
  arrivalDelay: 0.3,

  // rivelazione: tempo (s) con il fascio sulla suora; fuori dal fascio il contatore scende di focusDecay s al secondo
  revealSeconds: 1.5,
  beamAngleDeg: 13, // semi-apertura del fascio (gradi): vale per la luce, per i punti rivelati e per il riconoscimento
  focusDecay: 1.5,
  maxDistance: 60, // aula segnaposto: oltre questa distanza (m) non si rivela (con i modelli finali vale beam.maxDist)

  // bagliore della suora rivelata: dissolvenza in entrata (s), valore col fascio sopra, valore di riposo
  glowFade: 0.6,
  glowLit: 1,
  glowRest: 0.04, // suora gia' trovata ma fuori dal fascio: quasi invisibile
  glowColor: 0xffb877,
  glowIntensity: 0.9, // intensita' emissiva a glow = 1

  // sguardo
  gyroSensitivity: 1, // moltiplicatore degli angoli ricevuti dal telefono
  // sguardo fluido: tempo di smorzamento critico (s; piu' basso = piu' pronto, piu' alto = piu' morbido) e zona morta (rad)
  // sotto la quale le variazioni del giroscopio (tremolio) vengono ignorate
  lookSmooth: 0.09,
  lookDeadzone: 0.0012,
  pitchLimitDeg: 60, // su e giu' rispetto alla vista iniziale; l'imbardata (yaw) e' illimitata
  debugDragSensitivity: 0.004, // rad per pixel (trascinamento del mouse sul display, solo ?debug)

  // LANTERNA A PUNTI (modelli finali, livello 03): i punti dell'aula hanno un livello base al buio (config.finali.l3.base)
  // piu' il contributo del fascio. softness = quanto e' sfumato il bordo del cono (0 netto .. 1 tutto sfumato);
  // maxDist = portata (m) oltre la quale il fascio sfuma a zero; gain = forza del fascio sui punti dell'aula e sulle suore
  // cono: bordo morbido (angolo) + attenuazione con la distanza. gain 1,8 = piu' contrasto: il buio resta quasi nero (aula base 0,02)
  // softness bassa = bordo stretto: la zona illuminata coincide con il fascio, con una stretta fascia di sfumatura
  beam: { softness: 0.22, maxDist: 9, gain: 1.8 },
  // cono di luce visibile (polvere nel fascio, additivo): opacita' massima. 0 = spento
  coneOpacity: 0.16,
  // suore fantasma: base al buio (0 = invisibili finche' non le illumini), bagliore da rivelata (glowLit con il fascio sopra, un quarto a riposo),
  // e quanto si accendono mentre il fascio e' su di loro (prima di trovarle)
  ghost: { hidden: 0.0, glowLit: 0.45, focusBoost: 0.3 },
  // Santa Chiara (punti): luminosita' di base sempre accesa; l'alone pulsa (velocita' rad/s, ampiezza a riposo e mentre parla)
  // Mentre parla l'aureola pulsa in modo ritmico e CRESCENTE: ampiezza da pulseSpeaking a pulseMax e velocita' da pulseSpeed a
  // pulseSpeedMax, in proporzione al tempo di parlato (poi resta al massimo fino al finale)
  santa: { base: 0.12, pulseSpeed: 2.2, pulseSpeedMax: 6, pulseIdle: 0.35, pulseSpeaking: 0.9, pulseMax: 3.2, float: 0.04 },

  // torcia: luce a faro attaccata alla camera. decay 1.2 e distance 45 danno una caduta dolce con la distanza
  flashlight: { color: 0xffe2b8, intensity: 40, decay: 1.2, distance: 45, penumbra: 0.85 },
  // vignettatura al centro dello schermo (sensazione di fascio): 0 = spenta
  vignette: 0.55,

  // suora segnaposto
  nun: { height: 1.7, headHeight: 1.62, color: 0x07070a },
  // modello opzionale (se manca si usa il segnaposto). Convenzioni: piedi nell'origine, rivolta verso +Z, alta ~1,7 m
  model: {
    url: '/models/suora.glb',
    transform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
  },
}

// FASE 05 (chiusura e reset): mentre Santa Chiara parla l'aureola pulsa sempre piu'. Quando ha finito e passa closeDelay secondi
// parte il CRESCENDO: per bloomSeconds il bagliore (bloom) sale sempre piu' intenso fino a coprire tutto lo schermo e un velo
// bianco additivo arriva al 100% (suona la voce 'chiusura'); poi resta bianco ancora holdWhite secondi e l'installazione si
// resetta con un nuovo QR (nuovo codice stanza). "Salta" porta subito al bianco.
export const chiusura = {
  closeDelay: 1,
  bloomSeconds: 6, // crescendo del bagliore (e del bianco) fino al bianco pieno
  bloomStrength: 4, // intensita' del bagliore a fine crescendo (la soglia scende a 0, il raggio sale a 1)
  holdWhite: 1,
}

// Stadio 3 (le suore): posizioni, didascalie e parametri. Modifica qui testi e valori.
//
// Coordinate: sono quelle dell'aula segnaposto (ingresso a z = +22, palco a z = -22, y verso l'alto).
// `position` = punto dei PIEDI della suora. La camera sta ferma a circa (0, 2.6, 0) e guarda verso il palco (-Z):
//   - sinistra, tra i sedili: serve girarsi di circa 95 gradi
//   - destra, vicino alla parete: circa 55 gradi
//   - sul palco, in fondo: quasi di fronte, ma lontana (si trova solo puntando bene la luce)
// Se usi un modello vero dell'aula (aula3.glb) regola le posizioni di conseguenza.

export const suore = [
  {
    id: 'sinistra',
    name: 'La suora tra i sedili',
    position: [-5.2, 0.84, 0.5],
    caption: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore.',
  },
  {
    id: 'destra',
    name: 'La suora vicino alla parete',
    position: [7.4, 0.24, -5],
    caption: 'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris. Duis aute irure dolor in reprehenderit.',
  },
  {
    id: 'palco',
    name: 'La suora sul palco',
    position: [-6.5, 0.9, -15.5], // fuori dal fascio iniziale (~23 gradi a sinistra): va cercata
    caption: 'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.',
  },
  // opzionale per ogni suora: model: '/models/altra-suora.glb' (altrimenti vale tuning.model.url)
]

// Santa Chiara: la quarta e ultima figura. Sta sul palco, al centro, sempre visibile fin dall'inizio dello stadio con
// un bagliore tenue (idleLevel). Non si trova con la torcia: quando il giocatore arriva a speakDistance metri da lei
// (distanza orizzontale) bagliore e luce salgono a pieno in intensifySeconds e compare la sua didascalia (una volta sola). `position` = punto dei PIEDI (coordinate dell'aula segnaposto).
// Segnaposto: come la suora ma piu' alta (scale), veste avorio, aureola e luce calda. Modello opzionale: /models/santa-chiara.glb
// (stesse convenzioni di suora.glb: piedi nell'origine, rivolta verso +Z, alta ~1,7 m prima della scala `scale`).
export const santaChiara = {
  name: 'Santa Chiara',
  position: [0, 0.9, -16.5],
  caption:
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip.',
  speakDistance: 4, // m (orizzontali): entro questa distanza si illumina e parla
  idleLevel: 0.3, // livello di bagliore/luce/aureola prima di parlare (0..1), cosi' si vede al buio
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
  captionScale: 1.25, // didascalia piu' grande di quelle delle suore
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
  // didascalia di Santa Chiara: pausa dopo che comincia ad illuminarsi (s)
  arrivalDelay: 0.3,

  // rivelazione: tempo (s) con il fascio sulla suora; fuori dal fascio il contatore scende di focusDecay s al secondo
  revealSeconds: 1.5,
  beamAngleDeg: 14, // semi-apertura del fascio (gradi): vale per la luce e per il riconoscimento
  focusDecay: 1.5,
  maxDistance: 60, // oltre questa distanza (m) non si rivela

  // didascalia: caratteri al secondo, secondi di pausa dopo la scrittura, durata della dissolvenza
  typeSpeed: 28,
  captionHold: 3,
  captionFade: 0.6,

  // bagliore della suora rivelata: dissolvenza in entrata (s), valore col fascio sopra, valore di riposo
  glowFade: 0.6,
  glowLit: 1,
  glowRest: 0.25,
  glowColor: 0xffb877,
  glowIntensity: 0.9, // intensita' emissiva a glow = 1

  // sguardo
  gyroSensitivity: 1, // moltiplicatore degli angoli ricevuti dal telefono
  damp: 10, // smorzamento dell'orientamento della camera (piu' alto = piu' pronto)
  pitchLimitDeg: 60, // su e giu' rispetto alla vista iniziale; l'imbardata (yaw) e' illimitata
  debugDragSensitivity: 0.004, // rad per pixel (trascinamento del mouse sul display, solo ?debug)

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

// FASE 05 (chiusura e reset): dopo che Santa Chiara ha finito di parlare e passa closeDelay secondi parte la
// "risalita luminosa": per riseSeconds la camera sale (lift, metri) e si inclina verso l'alto (tilt, radianti)
// mentre la scena sfuma nella nebbia bianca; poi resta bianco ancora holdWhite secondi e l'installazione si resetta.
export const chiusura = {
  closeDelay: 4,
  riseSeconds: 7,
  holdWhite: 1.2,
  lift: 6,
  tilt: 0.9,
}

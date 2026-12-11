// Configurazione della stanza (Aula Magna) e del percorso della camera.
// Per il modello vero (public/models/aula.glb) regola SOLO la sezione `camera.model`
// (e, se serve, `modelTransform`). I punti sono in metri, nel sistema di coordinate del modello:
//   start / end   = posizione dell'occhio all'inizio e alla fine del percorso (linea retta)
//   lookStart / lookEnd = punto guardato all'inizio e alla fine (interpolati insieme)
// La camera si ferma alla frazione `stopFraction` (0..1) del percorso start -> end.

export const aulaConfig = {
  modelUrl: '/models/aula.glb',

  // frazione del percorso a cui la camera si ferma (0 = ingresso, 1 = punto `end`)
  stopFraction: 0.55,

  fov: 55,
  background: 0x1a1410,

  // nebbia leggera per dare profondita' (density = 0 per spegnerla)
  fog: { color: 0x1a1410, density: 0.014 },

  // BAGLIORE (bloom, src/aula/bloom.js) per stadio: threshold = luminosita' sopra cui si accende, strength = intensita',
  // radius = ampiezza dell'alone. Nello stadio 3 (punti su nero) serve soprattutto a Santa Chiara e al finale.
  bloom: {
    1: { enabled: true, threshold: 0.8, strength: 0.6, radius: 0.6 },
    // stadio 2: stanza gia' molto chiara, soglia alta: il bagliore prende soprattutto l'oggetto che fluttua (emissivo + luce)
    // bagliore SELETIVO (selective): solo l'oggetto che fluttua (livello BLOOM_LAYER) emana l'alone; la stanza non brilla
    2: { enabled: true, selective: true, threshold: 0.12, strength: 0.9, radius: 0.5 },
    // stadio 3 (punti additivi): clamp = il bagliore lavora sull'immagine gia' limitata a 1; di norma leggero, il finale lo fa salire
    3: { enabled: true, selective: false, threshold: 0.9, strength: 0.25, radius: 0.5, clamp: true },
  },

  // oscillazione molto lieve della camera (in metri); ignorata con prefers-reduced-motion
  sway: { amount: 0.018, speed: 0.55 },

  camera: {
    // Aula segnaposto: lunga 44 m (z da +22 ingresso a -22 palco), file che salgono verso l'ingresso
    placeholder: {
      start: { x: 0, y: 3.15, z: 19 },
      end: { x: 0, y: 2.0, z: -19 },
      lookStart: { x: 0, y: 2.3, z: -18 },
      lookEnd: { x: 0, y: 2.0, z: -18 },
    },
    // Modello FINALE aula_L1 (e vecchio modello unico): parte dal portico (z -8,4, occhio 1,6 m) e cammina lungo la navata
    // verso +Z. Si ferma a stopFraction del percorso (vedi sopra): start -> end e' lungo 14,4 m, 0,55 = circa z -0,5.
    model: {
      start: { x: 0, y: 1.6, z: -8.4 },
      end: { x: 0, y: 1.6, z: 6 },
      lookStart: { x: 0, y: 1.65, z: -4 },
      lookEnd: { x: 0, y: 2.0, z: 10 },
    },
  },

  // Varianti della stanza. La 1 e' quella sopra; la 2 (stadio 2) e la 3 (finale notturno) hanno un modello loro.
  //  modelUrl / modelTransform: come sopra, per /models/aula2.glb (se manca si usa il segnaposto)
  //  camera.<placeholder|model>: posa FISSA della camera { pos:{x,y,z}, look:{x,y,z} } in questa stanza;
  //  null = stessa posa del punto di arresto dello stadio 1 (percorso della stanza 1 alla frazione stopFraction)
  variants: {
    2: {
      modelUrl: '/models/aula2.glb',
      modelTransform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
      // modello FINALE: camera ferma davanti alla ruota (che sta in z=1, apertura sul lato -Z). distance = metri tra la
      // camera e il centro della ruota; eye = quota dell'occhio (leggermente sopra il ripiano, y 1,75, per vedere gli oggetti)
      camera: { placeholder: null, model: { pos: { x: 0, y: 2.05, z: -0.75 }, look: { x: 0, y: 1.72, z: 1 } } },
    },
    // terza stanza (finale, di notte): /models/aula3.glb, altrimenti l'aula segnaposto senza cilindro.
    // Stessa posa della 2 per default (null = punto di arresto dello stadio 1)
    3: {
      modelUrl: '/models/aula3.glb',
      modelTransform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
      // modello FINALE: si parte dal portico (z -8,4) guardando +Z (verso l'abside e Santa Chiara)
      camera: { placeholder: null, model: { pos: { x: 0, y: 1.6, z: -8.4 }, look: { x: 0, y: 1.6, z: -4 } } },
      // Limiti di camminata (stadio 3), in metri, sul piano XZ: { minX, maxX, minZ, maxZ }. La camera resta all'altezza
      // d'occhio della posa e si muove solo dentro questo rettangolo. Segnaposto: pareti a x = +-9 (margine 0,5 m);
      // minZ = 2,5 m davanti a Santa Chiara (z = -16,5), quindi mai sul palco; maxZ resta nella parte alta delle file
      // (il pavimento sale verso l'ingresso e l'occhio e' a quota fissa). Regola `model` per aula3.glb.
      walk: {
        placeholder: { minX: -8.5, maxX: 8.5, minZ: -14, maxZ: 12 },
        // modello FINALE: restare nella navata, |x| <= 1 (ai lati tombe e pozzi). eye = quota dell'occhio in funzione di z
        // (pavimento 0 in navata, palco a 0,30 per z > 4,5), interpolata linearmente
        model: {
          minX: -1.0,
          maxX: 1.0,
          minZ: -8.4,
          maxZ: 6.0,
          eye: [
            [-8.4, 1.6],
            [4.0, 1.6],
            [5.3, 1.9],
            [6.0, 1.95],
          ],
        },
      },
    },
  },
  // MODELLI FINALI (public/models/finali/, vedi README). Se un file manca/non e' valido si ripiega sul vecchio percorso
  // (/models/aula*.glb) e poi sul segnaposto. enabled: false li esclude tutti.
  finali: {
    enabled: true,
    url: {
      L1: '/models/finali/aula_L1.glb',
      L2: '/models/finali/aula_L2.glb',
      L2points: '/models/finali/aula_L2_points.glb',
      L3points: '/models/finali/aula_L3_points.glb',
      L3shell: '/models/finali/aula_L3_shell.glb',
      L3ghosts: '/models/finali/aula_L3_ghosts.glb',
      ferro: '/models/finali/ferro_ostie.glb',
      gomitolo: '/models/finali/gomitolo_ago.glb',
      spezie: '/models/finali/spezie.glb',
      // nuovo tamburo (solo geometria e materiale: sostituiscono quelli del nodo ruota_drum di aula_L2)
      drum: '/models/finali/ruota_rotante.glb',
    },
    // livello 01: luce neutra e chiara (la superficie) e nebbia chiara
    l1: { background: 0xc8d1db, fog: { color: 0xc8d1db, density: 0.012 }, hemi: 1.1, sun: 1.7 },
    // livello 02: grigio medio, luce piu' bassa e un faro sulla ruota
    l2: { background: 0x2a2a2a, fog: { color: 0x2a2a2a, density: 0.016 }, hemi: 0.9, sun: 0.9, wheelLight: 3.5 },
    // polvere/memoria (aula_L2_points) sopra il livello 02: opacita' bassa; se non piace: opacity 0
    dust: { opacity: 0.15, size: 0.012 },
    // ruota (nodo ruota_drum di aula_L2): UNA apertura da ~140 gradi e un ripiano a mezzaluna. Gli oggetti (0 ferro, 1 gomitolo,
    // 2 spezie) stanno tutti al centro dell'apertura, sul ripiano (y locale shelfY) a radius dal centro, ma se ne vede UNO
    // alla volta: a ogni swipe il tamburo fa un giro completo e a meta' giro (apertura girata di spalle) si cambia oggetto.
    // scale = ingrandimento per leggibilita'
    wheel: {
      shelfY: 0.1,
      radius: 0.2,
      objects: [
        { scale: 1.1, rotYDeg: 0, tiltXDeg: 65, lift: 0.05 },
        { scale: 1.6, rotYDeg: 0 },
        { scale: 1.6, rotYDeg: 0 },
      ],
    },
    // livello 03: punti bianchi su nero. base = luminosita' al buio dell'aula (quasi nera: il resto lo fa il fascio);
    // gain = forza del fascio (contrasto); size = metri
    l3: {
      base: 0.007, // quasi buio totale: il resto della stanza lo illumina solo il fascio
      gain: 1.8,
      size: 0.022,
      grow: 0.3,
      ghost: { hidden: 0.0, gain: 0.6, size: 0.016 },
      santa: { base: 0.7, size: 0.02 }, // (base di Santa Chiara: vedi tuning.santa.base in content/stadio3.js)
    },
  },

  // Trasformazione applicata al modello .glb caricato (scala, posizione, rotazione Y in radianti)
  modelTransform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
}

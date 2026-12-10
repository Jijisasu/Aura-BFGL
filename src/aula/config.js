// Configurazione della stanza (Aula Magna) e del percorso della camera.
// Per il modello vero (public/models/aula.glb) regola SOLO la sezione `camera.model`
// (e, se serve, `modelTransform`). I punti sono in metri, nel sistema di coordinate del modello:
//   start / end   = posizione dell'occhio all'inizio e alla fine del percorso (linea retta)
//   lookStart / lookEnd = punto guardato all'inizio e alla fine (interpolati insieme)
// La camera si ferma alla frazione `stopFraction` (0..1) del percorso start -> end.

export const aulaConfig = {
  modelUrl: '/models/aula.glb',

  // frazione del percorso a cui la camera si ferma (0 = ingresso, 1 = punto `end`)
  stopFraction: 0.5,

  fov: 55,
  background: 0x1a1410,

  // nebbia leggera per dare profondita' (density = 0 per spegnerla)
  fog: { color: 0x1a1410, density: 0.014 },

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
    // Modello .glb: valori di partenza, da regolare guardando il modello vero
    model: {
      start: { x: 0, y: 1.7, z: 15 },
      end: { x: 0, y: 1.7, z: -15 },
      lookStart: { x: 0, y: 1.8, z: -15 },
      lookEnd: { x: 0, y: 1.8, z: -15 },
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
      camera: { placeholder: null, model: null },
    },
    // terza stanza (finale, di notte): /models/aula3.glb, altrimenti l'aula segnaposto senza cilindro.
    // Stessa posa della 2 per default (null = punto di arresto dello stadio 1)
    3: {
      modelUrl: '/models/aula3.glb',
      modelTransform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
      camera: { placeholder: null, model: null },
      // Avvicinamento a Santa Chiara (fine stadio 3): punto d'arrivo dell'occhio (m), in linea retta dalla posa
      // della camera (lungo il corridoio centrale); la camera guarda verso il palco. Regola `model` per aula3.glb.
      approach: {
        placeholder: { x: 0, y: 1.9, z: -7.5 },
        model: { x: 0, y: 1.7, z: -7.5 },
      },
    },
  },

  // Trasformazione applicata al modello .glb caricato (scala, posizione, rotazione Y in radianti)
  modelTransform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
}

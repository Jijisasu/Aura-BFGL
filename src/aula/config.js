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

  // Trasformazione applicata al modello .glb caricato (scala, posizione, rotazione Y in radianti)
  modelTransform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
}

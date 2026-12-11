// Stadio 2 (cilindro rotante): parametri di default. Modifica qui i valori.

// Le didascalie lorem sono sostituite dalle voci reali: testi e tempi dei sottotitoli stanno in src/content/voci.js
// (scomparto 0, 1, 2 -> suora-1 Angela, suora-2 Lucia, suora-3 Chiara Maria).

export const tuning = {
  // secondi tra "nebbia fitta" (fine stadio 1) e il cambio di stanza
  handoffDelay: 0.5,
  // transizione: attesa dopo il caricamento, poi la nebbia si dirada da sola in fogSeconds
  fogDelay: 0.6,
  fogSeconds: 4,

  // fisica (velocita' angolare in rad/s)
  friction: 1.2, // attrito: omega *= exp(-friction * dt)
  swipeGain: 3.2, // rad/s aggiunti per ogni px/ms di velocita' dello swipe
  dragGain: 0.006, // rad per pixel trascinato (il cilindro segue il dito)
  snapStrength: 8, // richiamo magnetico verso lo scomparto piu' vicino (solo fase A)
  snapDamp: 5, // smorzamento extra durante il richiamo
  snapBelow: 0.9, // sotto questa velocita' (rad/s) il richiamo si attiva
  keyKick: 2.2, // debug: rad/s aggiunti da ogni pressione di freccia

  // AVVICINAMENTO: a nebbia dissolta la camera parte dall'ingresso della stanza, dietro le colonne del portico (start: occhio in
  // metri, guarda la ruota in z = 1 alla quota lookY) e durante la voce 'livello2' scivola piano verso la ruota, arrivando
  // all'inquadratura "davanti al tamburo" esattamente a fine narrazione (durata = durata della clip)
  approach: { start: { x: 0, y: 1.6, z: -8.4 }, lookY: 1.65 },
  // fase A (ruota finale): ogni swipe = una rivoluzione completa del tamburo in questi secondi; a meta' si cambia oggetto
  revolutionSeconds: 2.8,
  minSwipe: 0.05, // sotto questa forza (v * swipeGain) lo swipe e' ignorato

  // OGGETTO CHE FLUTTUA (ruota finale): dopo il giro l'oggetto esce dallo scomparto e va verso la camera, al centro dello schermo,
  // dove resta (con dondolio e rotazione lenta) finche' suona la clip della suora; poi torna nello scomparto prima del prossimo swipe.
  // distance = metri dalla camera; scale = ingrandimento generale rispetto allo scomparto (e scales = per oggetto: ferro, gomitolo, spezie); bob/sway = ampiezza del dondolio (m) e della rotazione (rad);
  // glow = forza dell'emissivo (cosi' il bloom lo prende; glows = per oggetto); light = intensita' della luce puntiforme che lo illumina
  float: { outSeconds: 1.5, backSeconds: 1.2, distance: 0.9, scale: 1, scales: [0.8, 0.85, 0.8], bob: 0.025, sway: 0.55, glow: 1, glows: [0.8, 0.5, 0.1], light: 1 },

  // fase A (segnaposto a 3 scomparti): uno scomparto e' "visto" se e' di fronte (+-facingDeg), il cilindro e' lento e resta cosi' per dwell secondi
  facingDeg: 20,
  settleSpeed: 0.35,
  dwell: 1,
  phaseBDelay: 2, // pausa tra l'ultimo scomparto visto e l'inizio della fase B

  // fase B: la notte (0..1) sale mentre |omega| > speedThreshold, scende piano altrimenti (al secondo)
  speedThreshold: 4,
  nightRise: 0.25, // ~4 s di swipe veloce continuo per arrivare alla notte piena
  nightFall: 0.06,
  dragFollow: 0.5, // fase B: quanto omega segue la velocita' del dito a ogni messaggio drag (0..1)
  dragMaxRate: 30, // fase B: tetto della velocita' dedotta dal dito (rad/s)

  // notte: a night=1 le luci scendono a nightLights (frazione), l'esposizione a nightExposure
  nightLights: 0.06,
  nightExposure: 0.5,
  holdSeconds: 1.2, // buio quasi totale prima del cambio di stanza (l'ultima parte sfuma a nero pieno)
  revealSeconds: 2.5, // dal nero alla terza stanza
  // stanza 3 (luce di luna): colore, intensita' della luce direzionale e dell'ambiente, sfondo
  moon: { color: 0xa9c4ff, intensity: 0.2, ambient: 0.04, ambientSky: 0x2b3d70, ambientGround: 0x0b1020, roomLights: 0.04, background: 0x060a14 },

  // cilindro segnaposto (metri) e posizione davanti alla camera
  drum: { distance: 4.6, radius: 1.1, height: 2.2, lift: 0.15 },
  // modello opzionale: se esiste sostituisce il cilindro segnaposto (compartimenti a 0/120/240 gradi,
  // il numero 0 rivolto verso +Z del modello; asse verticale Y; centrato nell'origine)
  cilindro: {
    url: '/models/cilindro.glb',
    transform: { scale: 1, x: 0, y: 0, z: 0, rotY: 0 },
  },
}

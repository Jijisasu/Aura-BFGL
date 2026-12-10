// Stadio 1: la narrazione segue il soffio. Le righe di 'livello1-a' e poi quelle di 'livello1-b' formano UN elenco ordinato
// di tratti. Ogni tratto k si sblocca quando il progresso cumulativo del soffio p (0..1) arriva alla sua soglia: il tratto
// parte solo se nessun altro sta suonando, e una volta partito arriva sempre in fondo. Se si smette di soffiare la
// narrazione aspetta dopo il tratto in corso. Lo stadio finisce a p = 1 E a ultimo tratto concluso.
import { vociById } from './voci.js'

// clip, nell'ordine in cui si raccontano
export const clipsStadio1 = ['livello1-a', 'livello1-b']

// Soglia di sblocco di ogni tratto: proporzionale al tempo di parlato cumulato, a meta' della sua riga; scalata in modo che
// l'ultimo si sblocchi esattamente a p = 1.
export function buildSegments(ids = clipsStadio1) {
  const segs = []
  for (const id of ids) {
    const clip = vociById[id]
    if (!clip) continue
    clip.lines.forEach((l, i) => segs.push({ id, line: i, dur: Math.max(0.1, l.t1 - l.t0), thr: 0 }))
  }
  const total = segs.reduce((a, s) => a + s.dur, 0)
  const last = segs[segs.length - 1]
  const denom = Math.max(0.01, total - (last ? last.dur / 2 : 0))
  let acc = 0
  for (const s of segs) {
    s.thr = Math.min(1, (acc + s.dur / 2) / denom)
    acc += s.dur
  }
  if (last) last.thr = 1
  return segs
}

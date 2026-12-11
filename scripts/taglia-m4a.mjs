// Taglia un file .m4a (AAC) copiando i frame senza ricodificare: node scripts/taglia-m4a.mjs ingresso.m4a uscita.m4a inizioSec fineSec
// Serve perche' non c'e' ffmpeg. Il file originale non viene toccato.
import { taglia } from './lib-m4a.mjs'
const [,, inp, out, a, b] = process.argv
if (!inp || !out || !(+b > +a)) {
  console.error('Uso: node scripts/taglia-m4a.mjs ingresso.m4a uscita.m4a inizioSec fineSec')
  process.exit(2)
}
const r = taglia(inp, out, +a, +b)
console.log('ok', out, 'frame', r.frames, 'durata', r.secondi.toFixed(1) + ' s', (r.byte / 1e6).toFixed(1) + ' MB')

// Genera i file delle 4 sezioni musicali (public/audio/musica/*.m4a) tagliando i brani d'origine secondo src/content/musica.js
// (campi `sorgente`, `da`, `a`). I frame AAC sono copiati senza ricodificare: niente ffmpeg.
//   node scripts/dividi-musica.mjs <spiegel.m4a> <hildegard.m4a>
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { musica } from '../src/content/musica.js'
import { taglia } from './lib-m4a.mjs'

const [spiegel, hildegard] = process.argv.slice(2)
if (!spiegel || !hildegard) {
  console.error('Uso: node scripts/dividi-musica.mjs <spiegel.m4a> <hildegard.m4a>')
  process.exit(2)
}
const src = { spiegel, hildegard }
const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')
let tot = 0
for (const [k, s] of Object.entries(musica.sections)) {
  const out = path.join(pub, s.file)
  const r = taglia(src[s.sorgente], out, s.da, s.a)
  tot += r.byte
  console.log(k, s.nome.padEnd(26), path.basename(out).padEnd(30), r.secondi.toFixed(1).padStart(6) + ' s', (r.byte / 1e6).toFixed(1).padStart(5) + ' MB')
}
console.log('totale', (tot / 1e6).toFixed(1), 'MB (ogni file deve restare sotto i 25 MB per Cloudflare)')

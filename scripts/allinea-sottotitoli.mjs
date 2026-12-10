// Genera src/content/voci.js: sottotitoli (righe con tempi) per ogni clip audio.
//   node scripts/allinea-sottotitoli.mjs          (scrive src/content/voci.js)
//   node scripts/allinea-sottotitoli.mjs --stampa (stampa soltanto, senza scrivere)
//
// "Allineamento leggero": per ogni clip si parte dal testo esatto del copione e dai blocchi di parlato misurati
// (secondi inizio-fine, separati da pause >= 0,3 s). Il testo si divide in righe corte (una frase, al massimo ~72
// caratteri, tagliando alle frasi, ai puntini di sospensione e alle virgole). Poi si assegnano blocchi consecutivi a
// ogni riga in modo che il rapporto fra caratteri e tempo di parlato sia il piu' proporzionale possibile (programmazione
// dinamica). Una riga va dall'inizio del suo primo blocco alla fine del suo ultimo blocco.
// I tempi finiscono come numeri semplici in voci.js: li si puo' ritoccare a mano. ATTENZIONE: rilanciare lo script
// sovrascrive voci.js (anche i ritocchi a mano). Per cambiare testi o blocchi modifica i dati qui sotto e rilancia.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'content', 'voci.js')
const MAX_CHARS = 72 // oltre questa lunghezza una frase viene divisa
const DROP_BLOCK = 0.1 // blocchi piu' brevi (s) sono solo rumore: scartati
const MIN_BLOCK = 0.15 // blocchi piu' brevi (s) vengono fusi con il vicino
const MIN_RIGA = 22 // righe piu' corte (caratteri) si uniscono alla successiva
const SOFT_MAX = 62 // ...purche' il totale non superi questo
const MIN_RIGA_S = 0.5 // durata minima di una riga (s di parlato)
const LIBERO = 1.0 // costo (s) di un taglio libero dentro un blocco, invece che su una pausa
// parole che si pronunciano molto piu' lunghe di come si scrivono (solo per proporzionare i tempi)
const PRONUNCIA = { 1565: 'millecinquecentosessantacinque' }

// Copione esatto (con i tag di ElevenLabs, che non si mostrano) e blocchi di parlato misurati.
const CLIPS = [
  {
    id: 'intro',
    file: 'intro.mp3',
    speaker: null,
    duration: 12.04,
    text: '[softly] Sotto i tuoi piedi… la pietra custodisce un silenzio lungo tre secoli. … Il Monastero di Santa Chiara… ti aspetta.',
    blocks: '0.22-1.66 2.16-5.82 6.4-8.1 8.62-9.34',
  },
  {
    id: 'livello1-a',
    file: 'livello1-a.mp3',
    speaker: null,
    duration: 27.72,
    text: 'Qui, dove oggi si insegna e si discute… la luce entra libera dalle finestre. … Ma ogni luce… poggia su qualcosa. Sotto questo pavimento, la nebbia trattiene un tempo che non è mai passato. Preghiere sussurrate. Passi lenti. Porte… che non si aprivano mai. [whispers] Il passato non è sepolto. Aspetta soltanto… un respiro.',
    blocks:
      '0.14-0.48 0.84-3.02 3.5-5.52 6.1-7.1 7.44-8.46 8.96-10.44 10.76-13.78 14.26-15.6 16.14-16.96 17.52-17.98 18.32-19.48 20.02-22.06 22.56-23.76 24.24-25.04',
  },
  {
    id: 'livello1-b',
    file: 'livello1-b.mp3',
    speaker: null,
    duration: 11.15,
    text: 'Era il 1565. Su questa rupe, alcune donne scelsero di non uscire… mai più.',
    blocks: '0.06-0.28 0.66-3 3.58-4.5 4.82-7.32 7.82-8.6',
  },
  {
    id: 'livello2',
    file: 'livello2.mp3',
    speaker: null,
    duration: 20.92,
    text: 'Tre secoli di clausura. Nessuno entrava. Nessuna usciva. Tra il mondo e il monastero c’era soltanto lei… la ruota. Da fuori si posava un dono, si girava… e dall’altra parte arrivava. Senza vedersi. [whispers] Senza parlarsi.',
    blocks: '0.08-1.72 2.26-4.9 5.52-7.18 7.52-8.74 9.3-10.1 10.74-12.22 12.54-13.28 13.62-15.28 15.62-16.7 17.06-18.24',
  },
  {
    id: 'suora-1',
    file: 'suora-1.mp3',
    speaker: 'Suor Angela',
    duration: 29.31,
    text: 'Questo è il ferro per le ostie. Due piastre bollenti, un po’ di farina e acqua… e tanta pazienza. Le facevamo noi, per tutte le chiese qui intorno. Io, lo confesso… le bruciavo spesso. [laughs softly] La Madre mi guardava storto, e io le dicevo: "Vuol dire che il Signore quest’anno le vuole croccanti!" Non rideva. … Però, girata la ruota, qualche volta la sentivo ridere.',
    blocks: '0.14-2.04 2.94-6.18 6.48-8.36 8.76-11.64 12.04-13.6 14.04-15.16 15.7-19.12 19.48-22.14 22.84-23.6 24.2-26.04 26.52-29.3',
  },
  {
    id: 'suora-2',
    file: 'suora-2.mp3',
    speaker: 'Suor Lucia',
    duration: 27.01,
    text: 'Con quest’ago ho ricamato più tovaglie d’altare che giorni di vita. Le nostre mani lavoravano per le chiese di tutto il Titano. Non potevamo firmare niente, si capisce. Ma vi dico un segreto… [whispers] in un angolo di ogni tovaglia io cucivo una piccola "L". Minuscola. Dello stesso colore del filo. … Se un giorno ne trovate una… salutatemi.',
    blocks: '0.08-4.82 5.58-8.96 9.68-12.54 13.26-14.52 15.1-19.6 19.94-21.24 21.68-23.4 24.06-25.62 25.98-27',
  },
  {
    id: 'suora-3',
    file: 'suora-3.mp3',
    speaker: 'Suor Chiara Maria',
    duration: 31.09,
    text: 'Salvia, malva, camomilla… l’orto era la nostra farmacia. Una notte d’inverno qualcuno bussò alla ruota. Una mamma, con un bambino che tossiva da giorni. Non l’ho mai vista in faccia. Le ho mandato un sacchetto di malva e un biglietto: "Tre tazze al giorno… e una preghiera." Una settimana dopo, dalla ruota è tornato indietro un uovo. [pause] Uno solo. [softly] Il regalo più bello che abbia mai ricevuto.',
    blocks: '0.06-2.74 3.5-5.52 6.32-7.48 7.94-9.4 10.2-13.78 14.46-15.94 16.62-19.14 19.7-22.06 22.74-26.26 26.76-27.56 28.06-31.08',
  },
  {
    id: 'livello3',
    file: 'livello3.mp3',
    speaker: null,
    duration: 16.77,
    text: 'Più in basso, la roccia diventa memoria. Qui riposavano le sorelle. Neppure la morte le portò fuori dalla clausura. [whispers] Per questo, in città, si dice… che non se ne siano mai andate.',
    blocks: '0.12-1 1.34-3.2 3.84-5.46 6.04-8.74 9.26-11.52 11.94-12.94 13.32-14.16',
  },
  {
    id: 'santa-chiara',
    file: 'santa-chiara.mp3',
    speaker: 'Santa Chiara',
    duration: 66.85,
    text: '[whispers] Fermati. … Non serve più cercare. [softly] Io sono Chiara. Non ho mai camminato su questa rupe… eppure qui ogni pietra ha portato il mio nome. Le mie figlie sono salite fin quassù per scegliere il poco. Una cella. Un orto. Una grata. … Il mondo le chiamava nascoste. Io le chiamo… libere. Tu sei sceso nel buio con una luce in mano. Loro hanno fatto lo stesso… ogni giorno… per trecento anni. Grazie per essere venuto fin qui. Grazie per averle ascoltate. Finché qualcuno scende a cercarle… nessuna di loro è davvero murata. Adesso risali. Torna alla luce, alle voci, alle lezioni… al rumore della vita. E quando camminerai su questo pavimento, ricorda… sotto ogni luce c’è sempre qualcuno che l’ha custodita. [softly] Va’ in pace. … E porta con te un po’ del nostro silenzio.',
    blocks:
      '0.12-0.8 1.68-3.28 4.32-5.32 5.96-8.1 8.42-11.56 12.48-15.94 16.64-17.46 17.78-19.6 20.32-22.44 23.08-25.04 25.96-28.48 28.8-33.6 34.34-38.48 39.12-43.78 44.44-45.46 45.86-50.32 50.92-53.9 54.34-55.74 56.04-58.46 59.36-59.42 60.08-61.04 61.6-64.18',
  },
  {
    id: 'chiusura',
    file: 'chiusura.mp3',
    speaker: null,
    duration: 6.27,
    text: '[softly] Il silenzio… torna a custodire.',
    blocks: '0.1-0.48 1.04-2.02 2.44-3.7',
  },
]

// --- testo -> righe ---
function pulisci(text) {
  let s = text.replace(/\[[^\]]*\]/g, ' ') // tag ElevenLabs
  s = s.replace(/(^|\s)…(?=\s|$)/g, ' ') // puntini isolati: sono solo pause
  let aperta = true
  s = s.replace(/"/g, () => ((aperta = !aperta), aperta ? '»' : '«')) // virgolette alte -> caporali
  return s.replace(/\s+/g, ' ').trim()
}

// frasi: dopo . ! ? seguiti (eventualmente da una chiusura di virgolette) e spazio; dopo … solo se segue una maiuscola
function frasi(s) {
  const out = []
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    cur += s[i]
    const c = s[i]
    if (!'.!?…»'.includes(c)) continue
    let j = i
    if (c !== '»' && s[i + 1] === '»') continue // la chiusura delle virgolette resta attaccata
    const next = s.slice(j + 1).match(/^\s+(\S)/)
    if (!next) continue
    if (c === '»' && !'.!?…'.includes(s[i - 1])) continue
    if (c === '…' && !/\p{Lu}|«/u.test(next[1])) continue
    out.push(cur.trim())
    cur = ''
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

// divide ricorsivamente una frase troppo lunga nel punto di taglio piu' vicino alla meta'
function spezza(s) {
  if (s.length <= MAX_CHARS) return [s]
  const mid = s.length / 2
  const cand = []
  for (let i = 8; i < s.length - 8; i++) {
    if ('…,;:'.includes(s[i]) && s[i + 1] === ' ') cand.push(i + 1)
  }
  let cut = cand.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0]
  if (cut === undefined) {
    cut = s.indexOf(' ', Math.floor(mid))
    if (cut < 0) return [s]
  }
  return [...spezza(s.slice(0, cut).trim()), ...spezza(s.slice(cut).trim())]
}

// --- blocchi ---
function blocchi(str) {
  let b = str.trim().split(/\s+/).map((x) => x.split('-').map(Number))
  // blocchi di rumore (< DROP_BLOCK) si scartano; quelli cortissimi si fondono con il vicino piu' vicino
  b = b.filter(([a, z]) => z - a >= DROP_BLOCK)
  for (;;) {
    const i = b.findIndex(([a, z]) => z - a < MIN_BLOCK)
    if (i < 0 || b.length < 2) break
    const gapPrev = i > 0 ? b[i][0] - b[i - 1][1] : Infinity
    const gapNext = i < b.length - 1 ? b[i + 1][0] - b[i][1] : Infinity
    const k = gapPrev <= gapNext ? i - 1 : i
    b.splice(k, 2, [Math.min(b[k][0], b[k + 1][0]), Math.max(b[k][1], b[k + 1][1])])
  }
  return b
}

// righe troppo corte (< MIN_RIGA caratteri) si uniscono alla successiva se il totale resta <= SOFT_MAX
function unisciBrevi(righe) {
  const out = []
  for (let i = 0; i < righe.length; i++) {
    let cur = righe[i]
    while (cur.length < MIN_RIGA && i + 1 < righe.length && cur.length + 1 + righe[i + 1].length <= SOFT_MAX) cur += ' ' + righe[++i]
    out.push(cur)
  }
  // l'ultima, se troppo corta, si unisce alla precedente
  if (out.length > 1 && out[out.length - 1].length < MIN_RIGA && out[out.length - 2].length + 1 + out[out.length - 1].length <= SOFT_MAX) {
    out.splice(out.length - 2, 2, out[out.length - 2] + ' ' + out[out.length - 1])
  }
  return out
}

// lunghezza "parlata" di una riga (numeri e sigle si pronunciano piu' lunghi di come si scrivono)
const lunghezzaParlata = (r) => Object.entries(PRONUNCIA).reduce((s, [k, v]) => s.split(k).join(v), r).length

// --- allineamento ---
// Asse del parlato: secondi di parlato cumulati (le pause non contano). Il confine fra la riga i e la i+1 ideale cade a
// totParlato * caratteri_cumulati / caratteri_totali. Si sceglie per ogni confine fra: una PAUSA fra due blocchi (costo = scarto
// al quadrato in secondi) oppure un punto LIBERO dentro un blocco, esattamente alla posizione ideale (costo fisso LIBERO^2).
// Programmazione dinamica con confini strettamente crescenti.
function allinea(righe, bl) {
  const N = righe.length
  const B = bl.length
  const lens = righe.map(lunghezzaParlata)
  const totC = lens.reduce((a, x) => a + x, 0)
  const durate = bl.map(([s, e]) => e - s)
  const totT = durate.reduce((a, x) => a + x, 0)
  const cum = [0]
  for (const d of durate) cum.push(cum[cum.length - 1] + d)
  const pause = [] // pause[k-1]: posizione (s di parlato) fra blocco k-1 e k
  for (let k = 1; k < B; k++) pause.push(cum[k])
  // posizione ideale dei confini (N-1)
  const ideal = []
  let c = 0
  for (let i = 0; i < N - 1; i++) ideal.push((totT * (c += lens[i])) / totC)
  // opzioni per il confine i: pause (indice k) + libera (indice pause.length)
  const posOf = (i, o) => (o < pause.length ? pause[o] : ideal[i])
  const costOf = (i, o) => (o < pause.length ? (ideal[i] - pause[o]) ** 2 : LIBERO ** 2)
  const O = pause.length + 1
  const dp = Array.from({ length: Math.max(0, N - 1) }, () => Array(O).fill(Infinity))
  const from = Array.from({ length: Math.max(0, N - 1) }, () => Array(O).fill(-1))
  for (let i = 0; i < N - 1; i++) {
    for (let o = 0; o < O; o++) {
      const x = posOf(i, o)
      if (x < MIN_RIGA_S || x > totT - MIN_RIGA_S) continue
      if (i === 0) {
        dp[0][o] = costOf(0, o)
        continue
      }
      for (let q = 0; q < O; q++) {
        if (dp[i - 1][q] === Infinity) continue
        if (x - posOf(i - 1, q) < MIN_RIGA_S) continue
        const v = dp[i - 1][q] + costOf(i, o)
        if (v < dp[i][o]) {
          dp[i][o] = v
          from[i][o] = q
        }
      }
    }
  }
  const opts = Array(Math.max(0, N - 1))
  if (N > 1) {
    let best = 0
    for (let o = 0; o < O; o++) if (dp[N - 2][o] < dp[N - 2][best]) best = o
    opts[N - 2] = best
    for (let i = N - 2; i > 0; i--) opts[i - 1] = from[i][opts[i]]
  }
  // da secondi di parlato a secondi reali
  const reale = (x) => {
    let k = 0
    while (k < B - 1 && x > cum[k + 1]) k++
    return bl[k][0] + (x - cum[k])
  }
  const lines = []
  let t0 = bl[0][0]
  for (let i = 0; i < N; i++) {
    let t1
    let next
    if (i === N - 1) {
      t1 = bl[B - 1][1]
    } else if (opts[i] < pause.length) {
      t1 = bl[opts[i]][1] // fine del blocco prima della pausa
      next = bl[opts[i] + 1][0] // inizio del blocco dopo
    } else {
      t1 = next = reale(ideal[i])
    }
    lines.push({ t0, t1, text: righe[i] })
    t0 = next
  }
  return lines
}

function costruisci(clip) {
  const righe = unisciBrevi(frasi(pulisci(clip.text)).flatMap(spezza))
  return { ...clip, lines: allinea(righe, blocchi(clip.blocks)) }
}

// --- scrittura ---
const r2 = (x) => String(Math.round(x * 100) / 100)
const out = CLIPS.map(costruisci)

if (process.argv.includes('--stampa')) {
  for (const c of out) {
    console.log(`\n== ${c.id} (${c.duration}s, ${c.lines.length} righe)`)
    for (const l of c.lines) console.log(`  ${r2(l.t0).padStart(6)} - ${r2(l.t1).padStart(6)}  (${String(l.text.length).padStart(3)})  ${l.text}`)
  }
  process.exit(0)
}

const body = out
  .map(
    (c) => `  {
    id: ${JSON.stringify(c.id)},
    file: ${JSON.stringify(c.file)},
    speaker: ${JSON.stringify(c.speaker)},
    duration: ${r2(c.duration)},
    lines: [
${c.lines.map((l) => `      { t0: ${r2(l.t0)}, t1: ${r2(l.t1)}, text: ${JSON.stringify(l.text)} },`).join('\n')}
    ],
  },`
  )
  .join('\n')

const file = `// Voci e sottotitoli. File GENERATO da scripts/allinea-sottotitoli.mjs (node scripts/allinea-sottotitoli.mjs).
// I tempi sono numeri semplici in secondi dall'inizio della clip: si possono ritoccare a mano (ma rilanciare lo
// script sovrascrive il file). Gli audio stanno in public/audio/ (serviti come /audio/<file>).
//
//  - subtitleOffset: anticipo/ritardo globale dei sottotitoli (s). Positivo = i sottotitoli compaiono PIU' TARDI.
//    Modificabile dal pannello debug (Tweakpane).
//  - subtitleHold: quanto resta visibile una riga dopo la sua fine (s), prima che sfumi.
//  - speaker: nome mostrato sopra la riga (null = narratore, nessun nome).

export const subtitleOffset = 0
export const subtitleHold = 0.25

export const voci = [
${body}
]

export const vociById = Object.fromEntries(voci.map((c) => [c.id, c]))

// scomparto del cilindro (0, 1, 2) -> clip della suora
export const suoraPerScomparto = ['suora-1', 'suora-2', 'suora-3']
`
writeFileSync(OUT, file, 'utf8')
console.log(`scritto ${OUT} (${out.length} clip, ${out.reduce((a, c) => a + c.lines.length, 0)} righe)`)

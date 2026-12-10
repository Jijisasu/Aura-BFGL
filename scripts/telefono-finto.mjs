// Telefono finto da riga di comando: fa da telefono per provare l'intera storia senza telefono vero.
//   node scripts/telefono-finto.mjs <host> <CODICE> [--una]
// <host>: es. localhost:8787 (ws), ws://localhost:8787, wss://mio-worker.workers.dev (o solo il nome host: wss).
// Stadio 1: soffia (mic 0.8, 20/s). Stadio 2 fase A: swipe lenti singoli (v 1.2 ogni 4 s) finche' i 3 scomparti sono visti.
// Fase B: dito frenetico: colpi di ~250 ms con drag dx=+35 a 30/s, rilascio swipe v 2.5, pausa 80 ms, e da capo.
// Stadio 3: spazza lo sguardo (look) con yaw da -pi a +pi e ritorno a 0,25 rad/s, pitch fisso -0,1, 30 messaggi/s:
// il fascio (14 gradi) resta su ogni suora per ~1,9 s (> 1,5 s di rivelazione).
// Con --una (terzo argomento): spazza solo finche' trovata >= 1 suora, poi resta fermo guardando verso il pavimento
// (yaw 0,  pitch -1,2 rad: lontano da tutte le suore), cosi' scatta la regola dei 45 s.
// Esce con 0 quando e' arrivata la fase 'santa-chiara' e sono passati altri 12 s (per lasciare avvenire
// l'avvicinamento), con 1 dopo 260 s. Stampa i tempi.
// Serve Node 24 (WebSocket globale).

const argv = process.argv.slice(2)
const una = argv.includes('--una')
const [hostArg, codeArg] = argv.filter((a) => !a.startsWith('--'))
if (!hostArg || !codeArg) {
  console.error('Uso: node scripts/telefono-finto.mjs <host|ws://host|wss://host> <CODICE> [--una]')
  process.exit(2)
}
const code = codeArg.toUpperCase().replace(/[^A-Z0-9]/g, '')
const base = /^wss?:\/\//.test(hostArg)
  ? hostArg
  : (/^(localhost|127\.|\[::1\])/.test(hostArg) ? 'ws://' : 'wss://') + hostArg
const url = `${base.replace(/\/+$/, '')}/api/room/${code}/ws?role=phone`

const t0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`, ...a)

let phase = 'stadio1'
let seen = 0
let found = 0
let hint = ''
let ws = null
let lastSpeedLog = 0
let timers = []

const send = (o) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(o))
const every = (ms, fn) => timers.push(setInterval(fn, ms))

function done(code, msg) {
  log(msg)
  timers.forEach(clearInterval)
  try {
    ws?.close()
  } catch {}
  process.exit(code)
}
setTimeout(() => done(1, `TIMEOUT: 260 s senza arrivare alla fase santa-chiara (trovate: ${found}/3)`), 260_000)

// --- Stadio 1: soffio ---
every(50, () => {
  if (phase === 'stadio1') send({ t: 'mic', level: 0.8 })
})

// --- Stadio 2, fase A: swipe lenti ogni 4 s finche' seen == 3 ---
every(4000, () => {
  if (phase === 'stadio2' && seen < 3) {
    send({ t: 'swipe', v: 1.2 })
    log('-> swipe lento v=1.2 (visti: ' + seen + ')')
  }
})

// --- Fase B: dito frenetico ---
// si riconosce dal testo "Più veloce!" (o, se perso, da 3 scomparti visti + 5 s)
let seenAllAt = 0
let strokeStart = 0
let gapUntil = 0
let strokes = 0
every(33, () => {
  if (phase !== 'stadio2' || seen < 3) return
  const now = Date.now()
  if (!seenAllAt) seenAllAt = now
  const inB = hint.startsWith('Più veloce') || now - seenAllAt > 5000
  if (!inB) return
  if (now < gapUntil) return
  if (!strokeStart) {
    strokeStart = now
    strokes++
    if (strokes === 1) log('-> inizio dito frenetico (fase B)')
  }
  if (now - strokeStart < 250) {
    send({ t: 'drag', dx: 35 })
  } else {
    send({ t: 'swipe', v: 2.5 })
    strokeStart = 0
    gapUntil = now + 80
  }
})

// --- Stadio 3: spazzata dello sguardo ---
// yaw: onda triangolare tra -pi e +pi (positivo = a sinistra); 0,25 rad/s; pitch -0,1 rad (le suore stanno un po' piu' in basso)
const SWEEP_RATE = 0.25
let sweepStart = 0
let holding = false
every(33, () => {
  if (phase !== 'stadio3') return // dopo 'santa-chiara' lo sguardo non serve piu'
  const now = Date.now()
  if (!sweepStart) {
    sweepStart = now
    log('-> inizio spazzata dello sguardo (stadio 3)')
  }
  if (una && found >= 1) {
    if (!holding) {
      holding = true
      log('-> trovata 1 suora (--una): resto fermo guardando il pavimento')
    }
    send({ t: 'look', yaw: 0, pitch: -1.2 })
    return
  }
  const period = (2 * (2 * Math.PI)) / SWEEP_RATE
  const ph = (((now - sweepStart) / 1000) % period) / period // 0..1
  const tri = ph < 0.5 ? ph * 2 : 2 - ph * 2 // 0..1..0
  send({ t: 'look', yaw: -Math.PI + tri * 2 * Math.PI, pitch: -0.1 })
})

function connect() {
  log('connessione a', url)
  ws = new WebSocket(url)
  ws.onopen = () => log('connesso')
  ws.onerror = () => log('errore di connessione')
  ws.onclose = (ev) => {
    log('chiuso', ev.code)
    if (ev.code === 4000) done(1, 'sostituito da un altro telefono')
    setTimeout(connect, 1000)
  }
  ws.onmessage = (ev) => {
    let m
    try {
      m = JSON.parse(ev.data)
    } catch {
      return
    }
    if (m.t === 'progress') return
    if (m.t === 'speed') {
      if (Date.now() - lastSpeedLog > 1000) {
        lastSpeedLog = Date.now()
        log('<- speed', m.value)
      }
      return
    }
    log('<-', JSON.stringify(m))
    if (m.t === 'phase') {
      phase = m.phase
      if (phase === 'santa-chiara') {
        log(`fase santa-chiara dopo ${((Date.now() - t0) / 1000).toFixed(1)} s (trovate: ${found}/3): attendo 12 s per l'avvicinamento`)
        setTimeout(() => done(0, 'OK: fase santa-chiara ricevuta e 12 s di avvicinamento trascorsi'), 12_000)
      }
    } else if (m.t === 'seen') seen = Number(m.count) || 0
    else if (m.t === 'found') found = Number(m.count) || 0
    else if (m.t === 'hint') hint = String(m.text || '')
  }
}
connect()

// Telefono finto da riga di comando: fa da telefono per provare l'intera storia senza telefono vero.
//   node scripts/telefono-finto.mjs <host> <CODICE>
// <host>: es. localhost:8787 (ws), ws://localhost:8787, wss://mio-worker.workers.dev (o solo il nome host: wss).
// All'ingresso (phase 'ingresso') invia {t:'inizia'} come il tasto INIZIA del telefono vero (ripetuto ogni secondo finche' lo
// schermo non passa a 'stadio1'). Stadio 1: soffia (mic 0.8, 20/s). Stadio 2 fase A: swipe lenti singoli (v +-1.2 ogni 4 s, a coppie: avanti, avanti, indietro, indietro) finche' i 3 scomparti sono visti.
// Fase B: dito frenetico: colpi di ~250 ms con drag dx=+35 a 30/s, rilascio swipe v 2.5, pausa 80 ms, e da capo.
// Stadio 3: prima spazza lo sguardo (look) con yaw da -pi a +pi e ritorno a 0,25 rad/s, pitch fisso -0,1, 30 messaggi/s
// (il fascio di ~13 gradi resta su ogni suora per ~1,9 s > 1,5 s di rivelazione) per al massimo ~25 s o finche' ne ha
// trovate >= 2. Poi invia {t:'recenter'} e look yaw 0 / pitch 0, e cammina in avanti ({t:'move', x:0, y:1}, 20/s) verso
// Santa Chiara finche' non arriva la fase 'santa-chiara' (ne stampa il tempo). Allora rilascia il joystick
// ({t:'move', x:0, y:0}) e aspetta la fase 'fine' (chiusura: Santa Chiara finisce di parlare, ~4 s, risalita luminosa ~7 s):
// ricevuta quella esce con 0. Esce con 1 dopo 420 s (le voci allungano parecchio l'esperienza).
// Voci: non riproduce audio. A {t:'play', id} risponde subito {t:'audio-started', id, late:0} e, dopo la durata della clip
// (src/content/voci.js), {t:'audio-ended', id}; {t:'stop'} annulla. Soffia solo quando il suggerimento dice di soffiare
// (il display comunque ignora il soffio finche' e' disabilitato).
// Serve Node 24 (WebSocket globale).

import { vociById } from '../src/content/voci.js'

const argv = process.argv.slice(2)
const [hostArg, codeArg] = argv.filter((a) => !a.startsWith('--'))
if (!hostArg || !codeArg) {
  console.error('Uso: node scripts/telefono-finto.mjs <host|ws://host|wss://host> <CODICE>')
  process.exit(2)
}
const code = codeArg.toUpperCase().replace(/[^A-Z0-9]/g, '')
const base = /^wss?:\/\//.test(hostArg)
  ? hostArg
  : (/^(localhost|127\.|\[::1\])/.test(hostArg) ? 'ws://' : 'wss://') + hostArg
const url = `${base.replace(/\/+$/, '')}/api/room/${code}/ws?role=phone`

const t0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`, ...a)

let phase = 'ingresso'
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
setTimeout(() => done(1, `TIMEOUT: 420 s senza arrivare alla fase fine (fase attuale: ${phase}, trovate: ${found}/6)`), 420_000)

// --- Ingresso: il tasto INIZIA del telefono ---
every(1000, () => {
  if (phase === 'ingresso') send({ t: 'inizia' })
})

// --- Stadio 1: soffio (solo quando il suggerimento dice di soffiare) ---
every(50, () => {
  if (phase === 'stadio1' && hint.startsWith('Soffia')) send({ t: 'mic', level: 0.8 })
})

// --- Voci: finta riproduzione ---
let playTimer = null
function onPlay(id) {
  const clip = vociById[id]
  clearTimeout(playTimer)
  if (!clip) return
  send({ t: 'audio-started', id, late: 0 })
  playTimer = setTimeout(() => send({ t: 'audio-ended', id }), clip.duration * 1000)
}

// --- Stadio 2, fase A: swipe lenti ogni 4 s finche' seen == 3 ---
// La ruota finale ha 3 soste in fila (non piu' un giro continuo): gli swipe vanno avanti e indietro (+ + - -) cosi' le visita tutte.
const SWIPE_PATTERN = [1, 1, -1, -1]
let swipeN = 0
every(4000, () => {
  if (phase === 'stadio2' && seen < 3) {
    const dir = SWIPE_PATTERN[swipeN++ % SWIPE_PATTERN.length]
    send({ t: 'swipe', v: 1.2 * dir })
    log('-> swipe lento v=' + 1.2 * dir + ' (visti: ' + seen + ')')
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

// --- Stadio 3: spazzata dello sguardo, poi cammino verso Santa Chiara ---
// yaw: onda triangolare tra -pi e +pi (positivo = a sinistra); 0,25 rad/s; pitch -0,1 rad (le suore stanno un po' piu' in basso)
const SWEEP_RATE = 0.25
const SWEEP_MAX_MS = 25_000
let s3 = 'sweep' // sweep | walk | done
let sweepStart = 0
let walkAt = 0 // si parte a camminare dopo ~1,2 s: la vista deve prima essersi riallineata al recenter
every(33, () => {
  if (phase !== 'stadio3' || s3 !== 'sweep') return
  const now = Date.now()
  if (!sweepStart) {
    sweepStart = now
    log('-> inizio spazzata dello sguardo (stadio 3)')
  }
  if (found >= 2 || now - sweepStart > SWEEP_MAX_MS) {
    s3 = 'walk'
    log(`-> fine spazzata (trovate: ${found}/6): recenter, sguardo dritto, cammino in avanti`)
    send({ t: 'recenter' })
    send({ t: 'look', yaw: 0, pitch: 0 })
    walkAt = now + 1200
    return
  }
  const period = (2 * (2 * Math.PI)) / SWEEP_RATE
  const ph = (((now - sweepStart) / 1000) % period) / period // 0..1
  const tri = ph < 0.5 ? ph * 2 : 2 - ph * 2 // 0..1..0
  send({ t: 'look', yaw: -Math.PI + tri * 2 * Math.PI, pitch: -0.1 })
})
every(50, () => {
  if (s3 !== 'walk') return
  send({ t: 'look', yaw: 0, pitch: 0 })
  if (Date.now() >= walkAt) send({ t: 'move', x: 0, y: 1 })
})

function connect() {
  log('connessione a', url)
  ws = new WebSocket(url)
  ws.onopen = () => {
    log('connesso')
    // battito come il telefono vero: senza, lo schermo considera il telefono sparito dopo 6 s
    const sock = ws
    sock.send('{"t":"ping"}')
    const beat = setInterval(() => (sock.readyState === WebSocket.OPEN ? sock.send('{"t":"ping"}') : clearInterval(beat)), 2000)
  }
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
        s3 = 'done'
        send({ t: 'move', x: 0, y: 0 })
        log(`fase santa-chiara dopo ${((Date.now() - t0) / 1000).toFixed(1)} s (trovate: ${found}/6): rilascio il joystick e attendo la fase fine`)
      } else if (phase === 'fine') {
        done(0, `OK: fase fine ricevuta dopo ${((Date.now() - t0) / 1000).toFixed(1)} s`)
      }
    } else if (m.t === 'play') onPlay(m.id)
    else if (m.t === 'stop') clearTimeout(playTimer)
    else if (m.t === 'seen') seen = Number(m.count) || 0
    else if (m.t === 'found') found = Number(m.count) || 0
    else if (m.t === 'hint') hint = String(m.text || '')
  }
}
connect()

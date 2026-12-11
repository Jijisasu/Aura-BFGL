<script setup>
import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue'
import { connect } from '../net.js'
import { startMic } from '../mic.js'
import { createPhoneAudio } from '../phoneAudio.js'
import { vociById } from '../content/voci.js'
import { orientationToLook, wrapAngle } from '../orientation.js'
import Logo from './Logo.vue'

const props = defineProps({ code: String })

const debug = new URLSearchParams(window.location.search).has('debug')
const net = connect(props.code, 'phone')
const { status, peer } = net

// FASE 05: sessione conclusa. Si ricorda nella sessione del browser: ricaricando la pagina del vecchio codice
// non si rientra nell'esperienza.
const endedKey = 'ended-' + props.code
const ended = ref(sessionStorage.getItem(endedKey) === '1')
if (ended.value) net.close()

const started = ref(false) // INIZIA premuto e permessi concessi: l'esperienza e' partita
const starting = ref(false)
const error = ref('')
const hint = ref('')
// ingresso | stadio1 | fine-stadio1 | stadio2-attesa | stadio2 | stadio3 | santa-chiara | fine
const phase = ref('ingresso')
// FASE 01: stato dei tre sensori dopo la richiesta dei permessi: idle | wait | ok | no
const sensors = reactive({ mic: 'idle', touch: 'idle', gyro: 'idle' })
const sensorLabel = { idle: 'In attesa', wait: '...', ok: 'OK', no: 'Non disponibile' }
const seen = ref(0) // stadio 2: scomparti visti 0..3
const speed = ref(0) // stadio 2, fase B: velocita' 0..1
// stadio 3: 'stadio3' (lanterna: si cammina e si cercano le suore) e 'santa-chiara' (raggiunta: la lanterna sparisce e si guarda lo
// schermo; il giroscopio continua a inviare lo sguardo)
const inStage3 = computed(() => phase.value === 'stadio3' || phase.value === 'santa-chiara')
const lanternOn = computed(() => phase.value === 'stadio3')
const found = ref(0) // stadio 3: suore trovate 0..6
const inStage2 = computed(() => phase.value.includes('stadio2'))
// Stadio 2: l'area di swipe si vede SOLO quando serve (il display invia hint "Swipa…" in fase A, "Più veloce!" in fase B);
// durante narrazione, rivoluzione, oggetto che fluttua e attese si mostra la pagina "guarda lo schermo"
const swipeNeeded = computed(() => phase.value === 'stadio2' && (hint.value.startsWith('Swipa') || hint.value.startsWith('Più veloce')))
// Fase B: istruzione grande "Swipa veloce" con barra della velocita'
const fastMode = computed(() => swipeNeeded.value && hint.value.startsWith('Più veloce'))
const speedOk = computed(() => speed.value >= 0.95) // la velocita' basta a far scendere la notte
const speedLabel = computed(() => (speedOk.value ? 'Così! Continua!' : 'Più veloce!'))
// "Salta": il display dice se c'e' una voce che suona o un testo che si scrive ({t:'skippable', on, kind}); il tocco invia {t:'salta'}
const skippable = ref(false)
net.on('skippable', (m) => {
  skippable.value = !!m.on
})
// VIBRAZIONE. Un solo punto di accesso: buzz(pattern, perche'). Si chiama (a) LOCALMENTE a ogni tocco (la chiamata dentro il
// gestore del tocco e' il caso piu' sicuro per Chrome Android) e (b) quando il display chiede attenzione ({t:'vibrate', pattern}).
// Chrome Android richiede un tocco precedente sulla pagina (attivazione "sticky", la dà INIZIA) e blocca la vibrazione con la
// scheda in secondo piano o a schermo spento. Molti telefoni la disattivano anche con la modalita' silenziosa / Non disturbare o
// con "vibrazione al tocco" spenta nelle impostazioni di Android; iOS Safari NON supporta navigator.vibrate (nessuna vibrazione).
const PAT = {
  tap: [25], // pulsanti generici (Salta, Stabilizza, Tocca per usare il movimento)
  inizia: [40, 40, 90], // INIZIA
  joy: [18], // inizio del joystick
  swipeStart: [12], // il dito si posa sull'area di swipe
  swipe: [35], // ogni swipe rilasciato
  blowStart: [30], // si comincia a soffiare
  blowDone: [70, 40, 70], // soffio completato
  test: [200, 100, 200], // pulsante "Prova vibrazione" (?debug)
}
const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
const buzzInfo = ref(canVibrate ? 'pronta' : 'navigator.vibrate non disponibile (iOS?)')
let touched = false // c'e' gia' stato un tocco sulla pagina (i messaggi del display prima di allora non possono vibrare)
if (typeof window !== 'undefined') window.addEventListener('pointerdown', () => (touched = true), { capture: true, passive: true })
function buzz(pattern = PAT.tap, why = '') {
  const pat = (Array.isArray(pattern) ? pattern : [pattern]).map((n) => Math.max(0, Math.round(Number(n) || 0)))
  let ret = 'non chiamata'
  try {
    const active = navigator.userActivation ? navigator.userActivation.hasBeenActive : touched
    if (canVibrate && (touched || active)) ret = navigator.vibrate(pat)
    else if (canVibrate) ret = 'saltata: nessun tocco ancora'
    else ret = 'API assente'
  } catch (e) {
    ret = 'errore: ' + (e?.message || e)
  }
  if (debug) {
    buzzInfo.value = `${why || 'buzz'} [${pat.join(',')}] -> ${ret}`
    console.info('[vibrazione]', why || 'buzz', JSON.stringify(pat), 'ritorno:', ret, '| attivazione:', navigator.userActivation?.hasBeenActive, '| visibile:', document.visibilityState)
  }
  return ret
}
const vibrate = (pattern) => buzz(pattern, 'display')
// vibrazione breve quando serve un'azione: compare l'area di swipe (fase A) o comincia la fase veloce (B)
watch(
  () => (swipeNeeded.value ? (fastMode.value ? 'B' : 'A') : ''),
  (v) => v && buzz(v === 'B' ? [60, 40, 60] : [70], 'area swipe ' + v)
)
function salta() {
  buzz(PAT.tap, 'Salta')
  if (!skippable.value) return
  net.send({ t: 'salta' })
  skippable.value = false // nasconde subito; il display lo riaccende se resta altro da saltare
  audio.stop()
}
const onSync = computed(() => !started.value && ['ingresso', 'intro', 'stadio1'].includes(phase.value))

// Voci: il telefono riproduce l'audio comandato dal display ({t:'play', id} / {t:'stop'}), vedi src/phoneAudio.js.
// Il livello del microfono si manda a 0 mentre l'audio suona (e per un attimo dopo): niente falsi soffi. NON nello stadio 1,
// dove la voce suona mentre si soffia (il progresso si bloccherebbe): li' il microfono usa echoCancellation (src/mic.js).
const playingId = ref(null)
let muteMicUntil = 0
const audio = createPhoneAudio(net, {
  onStart: (id) => (playingId.value = id),
  onEnd: () => {
    playingId.value = null
    muteMicUntil = performance.now() + 500
  },
})
// "♪ in ascolto" oppure il nome di chi parla
const nowPlaying = computed(() => {
  if (playingId.value === null) return ''
  return vociById[playingId.value]?.speaker || 'in ascolto'
})
// Stadio 1: il soffio ha svelato l'ingresso e il display manda 'Non soffiare più. Guarda lo schermo': niente microfono e barra del soffio
const lookScreen = computed(() => phase.value === 'stadio1' && hint.value.startsWith('Non soffiare'))
// Pagina unica "guarda lo schermo" (icona dell'occhio, titolo serif grande, sottotitolo): introduzione, dopo il soffio, fine stadio 1,
// attese e narrazioni dello stadio 2 (quando non serve lo swipe), Santa Chiara.
const lookPage = computed(() => {
  const p = phase.value
  return lookScreen.value || p === 'intro' || p === 'fine-stadio1' || p === 'stadio2-attesa' || p === 'santa-chiara' || (p === 'stadio2' && !swipeNeeded.value)
})
const lookText = computed(() => {
  const p = phase.value
  if (lookScreen.value) return ['Non soffiare più', 'Guarda lo schermo']
  if (hint.value.startsWith('Ascolta') || p === 'intro' || p === 'santa-chiara') return ['Ascolta…', 'Guarda lo schermo']
  if (p === 'fine-stadio1') return ['Guarda lo schermo', 'Si scende più in basso']
  if (p === 'stadio2-attesa') return ['Guarda lo schermo', 'Sta per cominciare']
  return ['Guarda lo schermo', '']
})
net.on('play', (m) => {
  if (typeof m.id === 'string' && !ended.value) audio.play(m.id, Number(m.from), Number(m.to), Number.isFinite(Number(m.n)) && m.n !== null ? Number(m.n) : undefined, m.muted === true)
})
net.on('stop', () => audio.stop())
let fake = false // debug: senza microfono
const fakeLevel = ref(0)
const shownLevel = ref(0)
// soffio: locale sul telefono (inizio e fine; stadio 1)
let blowing = false
watch(shownLevel, (l) => {
  if (phase.value !== 'stadio1') return
  if (!blowing && l > 0.25) {
    blowing = true
    buzz(PAT.blowStart, 'inizio soffio')
  } else if (blowing && l < 0.08) blowing = false
})
watch(lookScreen, (v) => v && buzz(PAT.blowDone, 'soffio completato'))

let mic = null
let timer = 0
const SEND_MS = 50 // ~20 messaggi/s

const conn = computed(() => {
  if (status.value !== 'open') return { ok: false, text: 'Connessione in corso...' }
  if (!peer.value) return { ok: false, text: 'In attesa dello schermo...' }
  return { ok: true, text: 'Connesso' }
})

function tick() {
  let level = 0
  if (mic) level = mic.read()
  else if (debug) level = fakeLevel.value
  if (phase.value !== 'stadio1' && (playingId.value !== null || performance.now() < muteMicUntil)) level = 0
  shownLevel.value = level
  net.send({ t: 'mic', level: Math.round(level * 1000) / 1000 })
}

function startSending() {
  if (!timer) timer = setInterval(tick, SEND_MS)
}

function stopAll() {
  clearInterval(timer)
  timer = 0
  mic?.stop()
  mic = null
  shownLevel.value = 0
}

// FASE 01 - INIZIA. Un solo gesto dell'utente chiede tutti i permessi: microfono (getUserMedia + AudioContext, creati in
// modo sincrono qui dentro) e, su iOS, il giroscopio (DeviceOrientationEvent.requestPermission). Nessun await prima
// delle due richieste. Il microfono e' obbligatorio; il giroscopio no (se manca resta il trascinamento nello stadio 3).
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function onStart() {
  buzz(PAT.inizia, 'INIZIA')
  if (starting.value || started.value) return
  starting.value = true
  error.value = ''
  sensors.mic = sensors.gyro = 'wait'
  sensors.touch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window ? 'ok' : 'no'
  try {
    const gyroReq = requestGyroPermission()
    const micReq = startMic()
    const [micRes, gyroRes] = await Promise.allSettled([micReq, gyroReq])

    if (micRes.status === 'fulfilled') {
      mic = micRes.value
      sensors.mic = 'ok'
      audio.attach(mic.ctx) // stesso AudioContext del microfono (creato dentro il gesto INIZIA): serve per le voci
    } else {
      sensors.mic = 'no'
      error.value = micRes.reason?.message || 'Microfono non disponibile.'
    }

    // giroscopio: dove non serve il permesso basta aspettare il primo evento (max ~1,2 s)
    if (gyroRes.status === 'fulfilled' && gyroRes.value === 'granted') {
      attachGyro(false)
      for (let i = 0; i < 12 && !haveReading; i++) await wait(100)
      sensors.gyro = haveReading ? 'ok' : 'no'
    } else sensors.gyro = 'no'

    if (!mic) return // microfono obbligatorio: resta la schermata con l'errore (e INIZIA per riprovare)
    if (!['ingresso', 'intro', 'stadio1'].includes(phase.value)) return stopAll()
    await wait(900) // il tempo di leggere l'esito dei sensori
    started.value = true
    startSending()
    net.send({ t: 'inizia' })
  } catch (e) {
    error.value = e?.message || 'Microfono non disponibile.'
  } finally {
    starting.value = false
  }
}

// Debug: senza microfono, invia il livello dello slider
function startFake() {
  buzz(PAT.inizia, 'Avvia senza microfono')
  fake = true
  try {
    audio.attach(new (window.AudioContext || window.webkitAudioContext)())
  } catch {}
  started.value = true
  startSending()
  net.send({ t: 'inizia' })
}

// SCHERMO SEMPRE ACCESO: durante le narrazioni lunghe (le storie delle suore durano 27-31 s) nessuno tocca il telefono; allo scadere
// del timeout (di solito 30 s) il browser blocca lo schermo e sospende l'audio, che si interrompe prima della fine. Con il
// Wake Lock lo schermo resta acceso finche' la sessione e' attiva; se il browser lo rilascia (scheda in secondo piano) si richiede
// al ritorno e si riattiva anche l'AudioContext.
let wakeLock = null
async function keepAwake() {
  try {
    if (!navigator.wakeLock || document.visibilityState !== 'visible' || wakeLock || ended.value) return
    const lock = await navigator.wakeLock.request('screen')
    wakeLock = lock
    lock.addEventListener('release', () => {
      if (wakeLock === lock) wakeLock = null
    })
  } catch {}
}
function releaseWake() {
  try {
    wakeLock?.release()
  } catch {}
  wakeLock = null
}
function onVisible() {
  if (document.visibilityState !== 'visible' || ended.value) return
  if (started.value) keepAwake()
  audio.resume()
}
document.addEventListener('visibilitychange', onVisible)
watch(started, (v) => v && keepAwake())

net.on('hint', (m) => {
  if (typeof m.text === 'string') hint.value = m.text
})
net.on('vibrate', (m) => vibrate(m.pattern ?? 100))
net.on('seen', (m) => {
  const v = Number(m.count)
  if (Number.isFinite(v)) seen.value = Math.min(3, Math.max(0, Math.round(v)))
})
net.on('found', (m) => {
  const v = Number(m.count)
  if (!Number.isFinite(v)) return
  const n = Math.min(6, Math.max(0, Math.round(v)))
  if (n > found.value) buzz([90, 50, 90], 'suora trovata') // anche se il display non manda 'vibrate'
  found.value = n
})
net.on('speed', (m) => {
  const v = Number(m.value)
  if (Number.isFinite(v)) speed.value = Math.min(1, Math.max(0, v))
})
// Fine sessione: schermata finale, tutto spento e niente riconnessione (il display riparte con un nuovo codice)
function endSession() {
  releaseWake()
  ended.value = true
  try {
    sessionStorage.setItem(endedKey, '1')
  } catch {}
  clearInterval(stickTimer)
  stopGyro()
  stopAll()
  audio.finish() // lascia finire la clip in corso (chiusura) e poi chiude l'AudioContext
  net.close()
}

net.on('phase', (m) => {
  if (ended.value) return
  const changed = phase.value !== m.phase
  phase.value = m.phase
  if (changed) buzz(m.phase === 'fine' ? [150, 80, 150, 80, 400] : m.phase === 'santa-chiara' ? [60, 40, 60, 40, 120] : [50, 40, 50], 'fase ' + m.phase)
  if (m.phase === 'fine') {
    skippable.value = false
    return endSession()
  }
  if (m.phase === 'stadio3') needRef = true // il riferimento del giroscopio si prende all'inizio dello stadio 3
  if (m.phase === 'fine-stadio1' || m.phase === 'stadio3' || m.phase === 'santa-chiara' || m.phase.includes('stadio2')) stopAll()
  else if ((m.phase === 'stadio1' || m.phase === 'intro') && started.value && !timer) {
    // lo stadio e' ripartito: il microfono vero chiede un nuovo tocco, quello finto riparte da solo
    if (fake) startSending()
    else started.value = false
  }
})

// --- Stadio 2: area di swipe ---
// Durante il trascinamento invio {t:'drag', dx} (max ~30/s); al rilascio {t:'swipe', v}, v in px/ms (segno = direzione).
const DRAG_MS = 33
let ptrId = null
let samples = [] // ultimi punti {x, t} per la velocita' al rilascio
let lastX = 0
let pendingDx = 0
let dragSentAt = 0
const touching = ref(false)

function flushDrag() {
  if (pendingDx !== 0) {
    net.send({ t: 'drag', dx: Math.round(pendingDx * 10) / 10 })
    pendingDx = 0
  }
  dragSentAt = performance.now()
}

function onDown(e) {
  if (ptrId !== null) return
  buzz(PAT.swipeStart, 'swipe: dito giu')
  ptrId = e.pointerId
  e.currentTarget.setPointerCapture?.(e.pointerId)
  touching.value = true
  lastX = e.clientX
  pendingDx = 0
  samples = [{ x: e.clientX, t: e.timeStamp }]
  dragSentAt = performance.now()
}

function onMove(e) {
  if (e.pointerId !== ptrId) return
  pendingDx += e.clientX - lastX
  lastX = e.clientX
  samples.push({ x: e.clientX, t: e.timeStamp })
  while (samples.length > 2 && e.timeStamp - samples[0].t > 100) samples.shift()
  if (performance.now() - dragSentAt >= DRAG_MS) flushDrag()
}

function onUp(e) {
  if (e.pointerId !== ptrId) return
  ptrId = null
  touching.value = false
  flushDrag()
  const a = samples[0]
  const b = samples[samples.length - 1]
  const dt = a && b ? b.t - a.t : 0
  // se il dito si e' fermato prima di sollevarsi (ultimo campione vecchio) la velocita' e' ~0
  const stale = b ? e.timeStamp - b.t > 80 : true
  const v = dt > 0 && !stale ? (b.x - a.x) / dt : 0
  net.send({ t: 'swipe', v: Math.round(v * 1000) / 1000 })
  buzz(PAT.swipe, 'swipe rilasciato')
  samples = []
}

// --- Stadio 3: sguardo ---
// Giroscopio: alpha/beta/gamma -> quaternione -> yaw/pitch (src/orientation.js, tiene conto dell'angolo dello schermo), RELATIVI
// a un riferimento preso all'avvio o con "Stabilizza". L'evento deviceorientation salva solo l'ultima lettura; un ciclo
// requestAnimationFrame la elabora e invia {t:'look', yaw, pitch} (radianti, yaw positivo = a sinistra) a ritmo costante
// (~60/s, mai meno di 30/s: si invia ogni frame con una variazione, e comunque almeno ogni 33 ms). Lo yaw e' "srotolato"
// (continuo, senza salti a +-180 gradi) e quando il telefono punta quasi in verticale (yaw instabile) si tiene l'ultimo.
// Senza eventi entro 1,5 s (o permesso negato) si passa al trascinamento sullo schermo (0,005 rad/px).
const LOOK_MIN_MS = 15 // intervallo minimo tra due invii (~60/s al massimo)
const LOOK_KEEPALIVE_MS = 33 // ... e massimo (~30/s) anche se la variazione e' minima
const LOOK_EPS = 0.0004
const DRAG_SENS = 0.005
const lookMode = ref('start') // start | gyro | drag
const lookStarting = ref(false)
const lookNote = ref('')
let gyroOn = false
let refYaw = 0
let refPitch = 0
let curYaw = 0 // ultima lettura assoluta (yaw srotolato)
let curPitch = 0
let haveReading = false
let needRef = true
let dragYaw = 0 // modalita' trascinamento: angoli accumulati
let dragPitch = 0
let lastSent = { yaw: NaN, pitch: NaN }
let lastLookAt = 0
let gyroTimer = 0
let lookRaf = 0
let lastEvent = null // { alpha, beta, gamma }: ultima lettura grezza
let eventDirty = false
let prevRawYaw = null
let yawUnwrapped = 0

function sendLook(yaw, pitch, force = false) {
  if (!lanternOn.value) return // il giroscopio puo' essere gia' attivo (INIZIA) ma lo sguardo serve solo nello stadio 3
  const now = performance.now()
  if (!force) {
    const dt = now - lastLookAt
    if (dt < LOOK_MIN_MS) return
    const same = Math.abs(wrapAngle(yaw - lastSent.yaw)) < LOOK_EPS && Math.abs(pitch - lastSent.pitch) < LOOK_EPS
    if (same && dt < LOOK_KEEPALIVE_MS) return
    if (same && lookMode.value === 'gyro' && dt < 250) return // fermo: niente flusso inutile
  }
  lastLookAt = now
  lastSent = { yaw, pitch }
  net.send({ t: 'look', yaw: Math.round(yaw * 1e4) / 1e4, pitch: Math.round(pitch * 1e4) / 1e4 })
}

function onDeviceOrientation(e) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return
  lastEvent = { alpha: e.alpha, beta: e.beta, gamma: e.gamma }
  eventDirty = true
  haveReading = true
  if (lookMode.value !== 'gyro') lookMode.value = 'gyro'
}

// elabora l'ultima lettura: quaternione -> yaw/pitch, yaw continuo, riferimento, invio
function processLook() {
  if (!lastEvent || !eventDirty) return
  eventDirty = false
  const angle = screen.orientation?.angle ?? window.orientation ?? 0
  let { yaw, pitch } = orientationToLook(lastEvent.alpha, lastEvent.beta, lastEvent.gamma, angle)
  if (Math.abs(pitch) > 1.5 && prevRawYaw !== null) yaw = prevRawYaw // quasi in verticale lo yaw e' instabile: si tiene l'ultimo
  yawUnwrapped = prevRawYaw === null ? yaw : yawUnwrapped + wrapAngle(yaw - prevRawYaw)
  prevRawYaw = yaw
  curYaw = yawUnwrapped
  curPitch = pitch
  if (needRef) {
    refYaw = curYaw
    refPitch = curPitch
    needRef = false
  }
  sendLook(wrapAngle(curYaw - refYaw), curPitch - refPitch)
}

function lookLoop() {
  lookRaf = requestAnimationFrame(lookLoop)
  if (lanternOn.value) processLook()
}

function stopGyro() {
  if (gyroOn) window.removeEventListener('deviceorientation', onDeviceOrientation)
  gyroOn = false
  cancelAnimationFrame(lookRaf)
  lookRaf = 0
  clearTimeout(gyroTimer)
}

function useDragMode(note = '') {
  stopGyro()
  lookMode.value = 'drag'
  lookNote.value = note
  dragYaw = 0
  dragPitch = 0
  sendLook(0, 0, true)
}

// Chiede il permesso del giroscopio (da chiamare in modo sincrono dentro un gesto): 'granted' | 'denied' | 'unsupported'.
// Dove non serve un permesso (Android, desktop) risponde 'granted' se l'API esiste.
function requestGyroPermission() {
  const DOE = window.DeviceOrientationEvent
  if (!DOE) return Promise.resolve('unsupported')
  if (typeof DOE.requestPermission === 'function') {
    try {
      return Promise.resolve(DOE.requestPermission()).catch(() => 'denied')
    } catch {
      return Promise.resolve('denied')
    }
  }
  return Promise.resolve('granted')
}

// Si ascolta deviceorientation. withFallback: se entro 1,5 s non arriva nessun evento valido si passa al trascinamento.
function attachGyro(withFallback) {
  haveReading = false
  needRef = true
  prevRawYaw = null
  eventDirty = false
  window.addEventListener('deviceorientation', onDeviceOrientation)
  gyroOn = true
  if (!lookRaf) lookRaf = requestAnimationFrame(lookLoop)
  clearTimeout(gyroTimer)
  if (withFallback) {
    gyroTimer = setTimeout(() => {
      if (!haveReading) useDragMode('Nessun movimento rilevato: trascina per guardare.')
    }, 1500)
    lookMode.value = 'gyro'
  }
}

// Ripiego (nello stadio 3, se il giroscopio non e' stato concesso con INIZIA): gesto dell'utente, il permesso va chiesto
// qui dentro (prima di qualunque altro await)
async function onStartLook() {
  buzz(PAT.tap, 'Tocca per usare il movimento')
  if (lookStarting.value) return
  lookStarting.value = true
  lookNote.value = ''
  try {
    const res = await requestGyroPermission()
    if (res === 'unsupported') return useDragMode('Giroscopio non disponibile: trascina per guardare.')
    if (res !== 'granted') return useDragMode('Permesso negato: trascina per guardare.')
    attachGyro(true)
  } finally {
    lookStarting.value = false
  }
}

// "Stabilizza": la posizione attuale diventa "dritto davanti". Si avvisa il display ({t:'recenter'}), che riallinea
// la vista verso il palco in ~0,8 s, poi si invia lo sguardo azzerato.
function recenter() {
  buzz(PAT.tap, 'Stabilizza')
  net.send({ t: 'recenter' })
  if (lookMode.value === 'gyro') {
    if (haveReading) {
      refYaw = curYaw
      refPitch = curPitch
    } else needRef = true
  } else {
    dragYaw = 0
    dragPitch = 0
  }
  sendLook(0, 0, true)
}

// trascinamento: a destra = guardare a destra (yaw negativo), in alto = guardare in alto
const lookTouching = ref(false)
let lookPtr = null
let lookX = 0
let lookY = 0
function onLookDown(e) {
  if (lookMode.value !== 'drag' || lookPtr !== null) return
  e.preventDefault()
  lookPtr = e.pointerId
  lookTouching.value = true
  e.currentTarget.setPointerCapture?.(e.pointerId)
  lookX = e.clientX
  lookY = e.clientY
}
function onLookMove(e) {
  if (e.pointerId !== lookPtr) return
  e.preventDefault()
  dragYaw -= (e.clientX - lookX) * DRAG_SENS
  dragPitch = Math.max(-1.2, Math.min(1.2, dragPitch - (e.clientY - lookY) * DRAG_SENS))
  lookX = e.clientX
  lookY = e.clientY
  sendLook(wrapAngle(dragYaw), dragPitch)
}
function onLookUp(e) {
  if (e.pointerId !== lookPtr) return
  e.preventDefault()
  lookPtr = null
  lookTouching.value = false
  sendLook(wrapAngle(dragYaw), dragPitch, true)
}

// --- Stadio 3: joystick virtuale (camminata) ---
// Cerchio in basso al centro; la manopola segue il pollice entro il raggio. Invia {t:'move', x, y} (x destra, y avanti,
// -1..1, zona morta 0,12) a ~20/s mentre e' attivo e {x:0, y:0} al rilascio. Un solo dito (pointerId) lo comanda.
const STICK_DEAD = 0.12
const knobX = ref(0)
const knobY = ref(0)
const stickOn = ref(false)
let stickPtr = null
let stickCx = 0
let stickCy = 0
let stickR = 1
let stickVal = { x: 0, y: 0 }
let stickTimer = 0
const r3 = (v) => Math.round(v * 1000) / 1000
function sendMove() {
  net.send({ t: 'move', x: r3(stickVal.x), y: r3(stickVal.y) })
}
function stickUpdate(e) {
  let dx = e.clientX - stickCx
  let dy = e.clientY - stickCy
  const d = Math.hypot(dx, dy)
  if (d > stickR) {
    dx = (dx / d) * stickR
    dy = (dy / d) * stickR
  }
  knobX.value = dx
  knobY.value = dy
  const m = Math.min(1, Math.hypot(dx, dy) / stickR)
  if (m < STICK_DEAD) stickVal = { x: 0, y: 0 }
  else {
    const mm = (m - STICK_DEAD) / (1 - STICK_DEAD) // riscala dopo la zona morta
    const d = Math.hypot(dx, dy) || 1
    stickVal = { x: (dx / d) * mm, y: (-dy / d) * mm }
  }
}
function onStickDown(e) {
  if (stickPtr !== null) return
  buzz(PAT.joy, 'joystick')
  stickPtr = e.pointerId
  e.currentTarget.setPointerCapture?.(e.pointerId)
  const r = e.currentTarget.getBoundingClientRect()
  stickCx = r.left + r.width / 2
  stickCy = r.top + r.height / 2
  stickR = Math.max(10, r.width * 0.3)
  stickOn.value = true
  stickUpdate(e)
  sendMove()
  clearInterval(stickTimer)
  stickTimer = setInterval(sendMove, SEND_MS)
}
function onStickMove(e) {
  if (e.pointerId !== stickPtr) return
  stickUpdate(e)
}
function onStickUp(e) {
  if (e.pointerId !== stickPtr) return
  stickPtr = null
  stickOn.value = false
  clearInterval(stickTimer)
  stickTimer = 0
  knobX.value = 0
  knobY.value = 0
  stickVal = { x: 0, y: 0 }
  sendMove()
}

// la lanterna (joystick, Stabilizza, zona dello sguardo) sparisce quando si raggiunge Santa Chiara: il joystick si rilascia
watch(lanternOn, (on) => {
  if (on) buzz([40], 'lanterna')
  else {
    stickPtr = null
    stickOn.value = false
    clearInterval(stickTimer)
    stickTimer = 0
    knobX.value = knobY.value = 0
    stickVal = { x: 0, y: 0 }
    sendMove()
    lookPtr = null
    lookTouching.value = false
  }
})

// Debug: swipe con i pulsanti (per provare con il mouse)
const testSwipe = (v) => {
  buzz(PAT.swipe, 'swipe finto')
  net.send({ t: 'swipe', v })
}

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisible)
  releaseWake()
  clearInterval(stickTimer)
  stopGyro()
  stopAll()
  audio.dispose()
  net.close()
})
</script>

<template>
  <main class="phone" :class="{ s2: !ended && (swipeNeeded || lanternOn), s3: !ended && lanternOn, hasSalta: skippable }">
    <!-- FASE 05: sessione conclusa -->
    <template v-if="ended">
      <Logo class="endlogo" width="min(46vw, 200px)" />
      <h1 class="title">Sessione conclusa</h1>
      <p class="sub">Grazie per la visita</p>
    </template>

    <template v-else>
      <div class="status" :class="{ ok: conn.ok }">
        <span class="dot"></span>{{ conn.text }}
      </div>
      <div v-if="nowPlaying" class="nowplaying" role="status">♪ {{ nowPlaying }}</div>

      <!-- FASE 01: ingresso e sincronizzazione -->
      <template v-if="onSync">
        <header class="head">
          <h1 class="title">CRYPTA</h1>
          <p class="sub">{{ conn.ok ? 'Connesso allo schermo' : conn.text }}</p>
        </header>
        <ul class="sensors">
          <li v-for="item in [['mic', 'Microfono'], ['touch', 'Touch'], ['gyro', 'Giroscopio / IMU']]" :key="item[0]">
            <span class="name">{{ item[1] }}</span>
            <span class="state" :class="sensors[item[0]]">{{ sensorLabel[sensors[item[0]]] }}</span>
          </li>
        </ul>
        <p v-if="error" class="err" role="alert">{{ error }}</p>
        <p v-else-if="sensors.gyro === 'no' && sensors.mic === 'ok'" class="note">Senza giroscopio si guarda trascinando il dito.</p>
        <button class="go" type="button" :disabled="starting || !conn.ok" @click="onStart">
          {{ sensors.mic === 'no' ? 'Riprova' : 'Inizia' }}
        </button>
        <button v-if="debug" class="fake" type="button" @click="startFake">Avvia senza microfono</button>
      </template>

      <!-- PAGINA UNICA "guarda lo schermo": occhio, titolo serif grande, sottotitolo -->
      <template v-else-if="lookPage">
        <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <h1 class="title">{{ lookText[0] }}</h1>
        <p v-if="lookText[1]" class="sub">{{ lookText[1] }}</p>
      </template>

      <!-- FASE 04: lanterna (giroscopio + joystick). Raggiunta Santa Chiara sparisce e si passa a "guarda lo schermo" -->
      <template v-else-if="lanternOn">
        <button v-if="lookMode !== 'start'" class="stab" type="button" @click="recenter">Stabilizza</button>
        <svg class="ico small" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="7" />
          <path d="M12 2v5M12 17v5M2 12h5M17 12h5" />
        </svg>
        <h1 class="title">Inclina e orienta</h1>
        <p class="sub">il telefono è la lanterna</p>
        <p v-if="hint" class="note">{{ hint }}</p>
        <div class="dots" aria-label="Suore trovate">
          <i v-for="n in 6" :key="n" :class="{ on: found >= n }"></i>
        </div>
        <div
          class="lookzone"
          :class="{ drag: lookMode === 'drag', touching: lookTouching }"
          @pointerdown="onLookDown"
          @pointermove="onLookMove"
          @pointerup="onLookUp"
          @pointercancel="onLookUp"
          @contextmenu.prevent
        >
          <button v-if="lookMode === 'start'" class="start" type="button" :disabled="lookStarting" @click="onStartLook">
            Tocca per usare il movimento
          </button>
          <span v-else-if="lookMode === 'drag'" class="arrows small" aria-hidden="true">Trascina qui per guardare</span>
          <p v-else class="note">Muovi il telefono per guardare intorno.</p>
          <p v-if="lookNote" class="note">{{ lookNote }}</p>
        </div>
        <div
          class="stick"
          :class="{ on: stickOn }"
          aria-label="Cammina"
          @pointerdown.prevent="onStickDown"
          @pointermove.prevent="onStickMove"
          @pointerup.prevent="onStickUp"
          @pointercancel.prevent="onStickUp"
          @contextmenu.prevent
        >
          <i class="knob" :style="{ transform: `translate(-50%, -50%) translate(${knobX}px, ${knobY}px)` }"></i>
        </div>
        <button v-if="debug && lookMode !== 'drag'" class="fake dbg" type="button" @click="useDragMode('')">Usa trascinamento</button>
      </template>

      <!-- FASE 03: swipe (solo quando serve: il display invia "Swipa…" o "Più veloce!") -->
      <template v-else-if="swipeNeeded">
        <div v-if="fastMode" class="fast">
          <h1 class="title fasttitle">Swipa veloce, sempre più veloce!</h1>
          <div class="fastbar" :class="{ ok: speedOk }" aria-hidden="true"><i :style="{ width: speed * 100 + '%' }"></i></div>
          <p class="fastlabel" :class="{ ok: speedOk }" role="status">{{ speedLabel }}</p>
        </div>
        <p v-else class="label hintline">Swipa per girare il cilindro</p>
        <div
          class="pad"
          :class="{ touching }"
          @pointerdown.prevent="onDown"
          @pointermove.prevent="onMove"
          @pointerup.prevent="onUp"
          @pointercancel.prevent="onUp"
          @contextmenu.prevent
        >
          <div v-if="fastMode" class="swipeanim" aria-hidden="true">
            <svg viewBox="0 0 160 48" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10 24h140M32 8 10 24l22 16M128 8l22 16-22 16" />
            </svg>
            <i class="finger"></i>
          </div>
          <span v-else class="arrows" aria-hidden="true">← swipe →</span>
          <span v-if="!fastMode" class="padnote">impulso → rotazione della ruota</span>
        </div>
        <div v-if="!fastMode" class="story">
          <span class="label">Storia {{ Math.min(3, seen + 1) }} / 3</span>
          <div class="dots" aria-label="Storie viste">
            <i v-for="n in 3" :key="n" :class="{ on: seen >= n }"></i>
          </div>
        </div>
        <div v-if="debug" class="swipes">
          <button type="button" @click="testSwipe(-2)">◀ swipe</button>
          <button type="button" @click="testSwipe(2)">swipe ▶</button>
        </div>
      </template>

      <!-- FASE 02: soffio -->
      <template v-else>
        <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
        </svg>
        <h1 class="title">Soffia nel microfono</h1>
        <div class="meterbox">
          <span class="label">Intensità del soffio</span>
          <div class="meter" aria-hidden="true"><i :style="{ width: shownLevel * 100 + '%' }"></i></div>
        </div>
      </template>

      <!-- "Salta": voce che suona o testo che si scrive sul display -->
      <button v-if="skippable" class="salta" :class="{ top: lanternOn }" type="button" @click="salta">Salta ›</button>

      <button v-if="debug" class="buzztest" type="button" @click="buzz(PAT.test, 'Prova vibrazione')">
        Prova vibrazione <small>{{ buzzInfo }}</small>
      </button>

      <label v-if="debug && !inStage2" class="slider">
        livello finto: {{ fakeLevel.toFixed(2) }}
        <input v-model.number="fakeLevel" type="range" min="0" max="1" step="0.01" />
      </label>
    </template>
  </main>
</template>

<style scoped>
.phone {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: calc(env(safe-area-inset-top) + 24px) 24px calc(env(safe-area-inset-bottom) + 24px);
  color: #2f3943;
  text-align: center;
  font-family: var(--font-ui);
}
.buzztest {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 62px);
  right: 6px;
  z-index: 5;
  padding: 6px 10px;
  border: 1px solid currentColor;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.7rem;
  text-align: right;
  max-width: 108px;
}
.buzztest small {
  display: block;
  opacity: 0.7;
  font-size: 0.6rem;
  word-break: break-word;
}
.status {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 14px);
  left: 0;
  right: 0;
  font-size: 12px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #8a5a44;
}
.status.ok {
  color: #4a7a5c;
}
.nowplaying {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 56px);
  left: 50%;
  transform: translateX(-50%);
  padding: 5px 14px;
  font-size: 12px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  white-space: nowrap;
  color: #2f3943;
  border: 1.5px solid rgba(47, 57, 67, 0.55);
  border-radius: 999px;
}
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  background: currentColor;
}
/* titoli: serif da display */
.title {
  margin: 0;
  font-family: var(--font-serif);
  font-weight: normal;
  font-size: clamp(30px, 9.5vw, 46px);
  line-height: 1.1;
  letter-spacing: 0.01em;
}
.sub {
  margin: 0;
  font-family: var(--font-serif);
  font-size: clamp(18px, 5.4vw, 26px);
  color: #4a5560;
}
.label {
  font-size: 12px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #4a5560;
}
.note {
  margin: 0;
  font-size: 13px;
  letter-spacing: 0.04em;
  color: #6b7784;
}
.err {
  margin: 0;
  max-width: 320px;
  font-size: 14px;
  color: #a0402e;
}
.ico {
  width: 72px;
  height: 72px;
  color: #2f3943;
}
.ico.small {
  width: 40px;
  height: 40px;
}
.endlogo {
  color: #2f3943;
  margin-bottom: 12px;
}

/* FASE 01: sincronizzazione */
.head {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sensors {
  width: min(86vw, 360px);
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  border-top: 1.5px solid rgba(47, 57, 67, 0.25);
}
.sensors li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 4px;
  font-size: 15px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  border-bottom: 1.5px solid rgba(47, 57, 67, 0.25);
}
.state {
  font-size: 12px;
  color: #6b7784;
}
.state.ok {
  color: #4a7a5c;
}
.state.no {
  color: #a0402e;
}
.go {
  width: min(86vw, 360px);
  margin-top: 12px;
  padding: 26px 16px;
  font-size: 22px;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  color: #fff;
  background: #2f3943;
  border: 0;
  border-radius: 999px;
}
.go:disabled {
  opacity: 0.4;
}
.start {
  width: min(86vw, 360px);
  padding: 24px 16px;
  font-size: 16px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #fff;
  background: #3d4752;
  border: 0;
  border-radius: 28px;
}
.start:disabled {
  opacity: 0.45;
}

/* FASE 02: soffio */
.meterbox {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.meter {
  width: min(78vw, 320px);
  height: 14px;
  overflow: hidden;
  background: rgba(47, 57, 67, 0.15);
  border: 1.5px solid rgba(47, 57, 67, 0.5);
  border-radius: 999px;
}
.meter i {
  display: block;
  height: 100%;
  background: #2f3943;
}

/* FASE 03 e 04: schermate a tutta altezza */
.phone.s2 {
  justify-content: flex-start;
  gap: 14px;
  padding-top: calc(env(safe-area-inset-top) + 100px); /* sotto la riga di stato e la pillola "♪ nome" */
  touch-action: none;
  overscroll-behavior: none;
}
.hintline {
  margin: 0;
}
.dots {
  display: flex;
  gap: 14px;
}
.dots i {
  width: 20px;
  height: 20px;
  border: 1.5px solid #2f3943;
  border-radius: 50%;
  transition: background 0.3s;
}
.dots i.on {
  background: #2f3943;
}
.story {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.speed {
  width: min(80vw, 340px);
  height: 12px;
  overflow: hidden;
  background: rgba(47, 57, 67, 0.15);
  border-radius: 6px;
}
.speed i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #4a7a5c, #c9822e, #a0402e);
}
.pad {
  flex: 1;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  min-height: 0;
  touch-action: none;
  background: rgba(47, 57, 67, 0.06);
  border: 2px dashed rgba(47, 57, 67, 0.4);
  border-radius: 24px;
  color: rgba(47, 57, 67, 0.7);
  transition: background 0.15s;
}
.pad .arrows {
  font-size: clamp(26px, 8vw, 40px);
  letter-spacing: 0.06em;
}
.padnote {
  font-size: 12px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgba(47, 57, 67, 0.55);
}
.pad.touching {
  background: rgba(47, 57, 67, 0.16);
}
.swipes {
  display: flex;
  gap: 12px;
}
.swipes button {
  padding: 10px 18px;
  font-size: 13px;
  border-radius: 999px;
  border: 1px solid rgba(47, 57, 67, 0.35);
  background: rgba(255, 255, 255, 0.7);
}
.phone.s3 {
  gap: 10px;
  padding-bottom: calc(env(safe-area-inset-bottom) + 20px);
}
.stab {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 12px;
  z-index: 2;
  padding: 12px 20px;
  font-size: 13px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #fff;
  background: #2f3943;
  border: 0;
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}
.phone.s3 .title {
  font-size: clamp(26px, 8vw, 38px);
}
.phone.s3 .sub {
  font-size: clamp(16px, 4.8vw, 22px);
}
.lookzone {
  flex: 1;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 0;
  touch-action: none;
  border-radius: 28px;
}
.lookzone .start {
  padding: 22px 16px;
}
.lookzone.drag {
  background: rgba(47, 57, 67, 0.08);
  border: 2px dashed rgba(47, 57, 67, 0.4);
  color: rgba(47, 57, 67, 0.6);
}
.lookzone.drag.touching {
  background: rgba(47, 57, 67, 0.18);
}
.stick {
  position: relative;
  flex: none;
  width: min(57vw, 270px); /* 1,5 volte la dimensione di prima */
  aspect-ratio: 1;
  touch-action: none;
  user-select: none;
  background: rgba(47, 57, 67, 0.1);
  border: 2px solid rgba(47, 57, 67, 0.4);
  border-radius: 50%;
}
.stick.on {
  background: rgba(47, 57, 67, 0.2);
}
.knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 40%;
  height: 40%;
  background: #2f3943;
  border-radius: 50%;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
  pointer-events: none;
}
.fake.dbg {
  position: absolute;
  left: 12px;
  bottom: calc(env(safe-area-inset-bottom) + 20px);
  font-size: 12px;
}
.arrows.small {
  font-size: 15px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.fake {
  font-size: 13px;
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid rgba(47, 57, 67, 0.35);
  background: rgba(255, 255, 255, 0.7);
}
.slider {
  position: absolute;
  bottom: calc(env(safe-area-inset-bottom) + 20px);
  width: min(80vw, 320px);
  font-size: 12px;
  color: #5c6773;
}
.slider input {
  width: 100%;
}
.phone:not(.s3) .slider {
  bottom: calc(env(safe-area-inset-bottom) + 78px); /* sopra "Salta" (solo debug) */
}
/* "Salta": pillola piccola in basso al centro; nello stadio 3 (joystick in basso al centro) va in alto a sinistra */
.salta {
  position: absolute;
  left: 50%;
  bottom: calc(env(safe-area-inset-bottom) + 18px);
  transform: translateX(-50%);
  z-index: 3;
  padding: 11px 26px;
  font-size: 13px;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  white-space: nowrap;
  color: #2f3943;
  background: rgba(255, 255, 255, 0.82);
  border: 1.5px solid #2f3943;
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(47, 57, 67, 0.2);
  animation: saltain 0.25s ease-out;
}
.salta.top {
  left: 12px;
  right: auto;
  top: calc(env(safe-area-inset-top) + 8px);
  bottom: auto;
  transform: none;
}
@keyframes saltain {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
.phone.s2.hasSalta:not(.s3) {
  padding-bottom: calc(env(safe-area-inset-bottom) + 72px);
}

/* Stadio 2, fase B: istruzione "Swipa veloce" */
.fast {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.fasttitle {
  font-size: clamp(28px, 8.6vw, 42px);
}
.fastbar {
  width: min(86vw, 360px);
  height: 22px;
  overflow: hidden;
  background: rgba(47, 57, 67, 0.15);
  border: 1.5px solid rgba(47, 57, 67, 0.45);
  border-radius: 999px;
}
.fastbar i {
  display: block;
  height: 100%;
  background: #c9822e;
  border-radius: 999px;
  transition: width 0.12s linear, background 0.25s;
}
.fastbar.ok i {
  background: #4a7a5c;
}
.fastlabel {
  margin: 0;
  min-height: 1.2em;
  font-family: var(--font-serif);
  font-size: clamp(24px, 7vw, 34px);
  color: #a0602a;
}
.fastlabel.ok {
  color: #3d6b50;
}
.swipeanim {
  position: relative;
  width: min(70vw, 280px);
  color: rgba(47, 57, 67, 0.75);
}
.swipeanim svg {
  display: block;
  width: 100%;
  height: auto;
}
.swipeanim .finger {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 34px;
  height: 34px;
  margin: -17px 0 0 -17px;
  background: #2f3943;
  border-radius: 50%;
  box-shadow: 0 0 0 8px rgba(47, 57, 67, 0.15);
  animation: dito 0.7s ease-in-out infinite alternate;
}
@keyframes dito {
  from {
    transform: translateX(-38%);
  }
  to {
    transform: translateX(38%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .swipeanim .finger {
    animation-duration: 1.6s;
  }
}
</style>

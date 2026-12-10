<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { connect } from '../net.js'
import { startMic } from '../mic.js'
import { orientationToLook, wrapAngle } from '../orientation.js'

const props = defineProps({ code: String })

const debug = new URLSearchParams(window.location.search).has('debug')
const net = connect(props.code, 'phone')
const { status, peer } = net

const started = ref(false)
const starting = ref(false)
const error = ref('')
const hint = ref('Soffia per andare avanti')
// stadio1 | fine-stadio1 | stadio2-attesa | stadio2 | stadio3 | santa-chiara
const phase = ref('stadio1')
const seen = ref(0) // stadio 2: scomparti visti 0..3
const speed = ref(0) // stadio 2, fase B: velocita' 0..1
const waiting = computed(() => ['fine-stadio1', 'stadio2-attesa'].includes(phase.value))
// stadio 3: 'stadio3' (si cammina e si cercano le suore) e 'santa-chiara' (raggiunta: si puo' continuare a esplorare)
const inStage3 = computed(() => phase.value === 'stadio3' || phase.value === 'santa-chiara')
const found = ref(0) // stadio 3: suore trovate 0..3
const inStage2 = computed(() => phase.value.includes('stadio2'))
const progress = ref(0) // avanzamento 0..1 inviato dal display
let fake = false // debug: senza microfono
const fakeLevel = ref(0)
const shownLevel = ref(0)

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

// Gesto dell'utente: startMic crea/riattiva l'AudioContext in modo sincrono qui dentro
async function onStart() {
  if (starting.value || started.value) return
  starting.value = true
  error.value = ''
  try {
    mic = await startMic()
    if (phase.value !== 'stadio1') return stopAll()
    started.value = true
    startSending()
  } catch (e) {
    error.value = e.message || 'Microfono non disponibile.'
  } finally {
    starting.value = false
  }
}

// Debug: senza microfono, invia il livello dello slider
function startFake() {
  fake = true
  started.value = true
  startSending()
}

net.on('hint', (m) => {
  if (typeof m.text === 'string') hint.value = m.text
})
net.on('vibrate', (m) => {
  try {
    navigator.vibrate?.(m.pattern ?? 100)
  } catch {}
})
net.on('progress', (m) => {
  const v = Number(m.value)
  if (Number.isFinite(v)) progress.value = Math.min(1, Math.max(0, v))
})
net.on('seen', (m) => {
  const v = Number(m.count)
  if (Number.isFinite(v)) seen.value = Math.min(3, Math.max(0, Math.round(v)))
})
net.on('found', (m) => {
  const v = Number(m.count)
  if (Number.isFinite(v)) found.value = Math.min(3, Math.max(0, Math.round(v)))
})
net.on('speed', (m) => {
  const v = Number(m.value)
  if (Number.isFinite(v)) speed.value = Math.min(1, Math.max(0, v))
})
net.on('phase', (m) => {
  phase.value = m.phase
  if (m.phase === 'fine-stadio1' || m.phase === 'stadio3' || m.phase === 'santa-chiara' || m.phase.includes('stadio2')) stopAll()
  else if (m.phase === 'stadio1' && started.value && !timer) {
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
  samples = []
}

// --- Stadio 3: sguardo ---
// Giroscopio: alpha/beta/gamma -> yaw/pitch (src/orientation.js), RELATIVI a un riferimento preso all'avvio o con
// "Stabilizza". Si invia {t:'look', yaw, pitch} (radianti, yaw positivo = a sinistra) a ~30/s, solo se cambia.
// Senza eventi entro 1,5 s (o permesso negato) si passa al trascinamento sullo schermo (0,005 rad/px).
const LOOK_MS = 33
const LOOK_EPS = 0.002
const DRAG_SENS = 0.005
const lookMode = ref('start') // start | gyro | drag
const lookStarting = ref(false)
const lookNote = ref('')
let gyroOn = false
let refYaw = 0
let refPitch = 0
let curYaw = 0 // ultima lettura assoluta
let curPitch = 0
let haveReading = false
let needRef = true
let dragYaw = 0 // modalita' trascinamento: angoli accumulati
let dragPitch = 0
let lastSent = { yaw: NaN, pitch: NaN }
let lastLookAt = 0
let gyroTimer = 0

function sendLook(yaw, pitch, force = false) {
  const now = performance.now()
  if (!force && now - lastLookAt < LOOK_MS) return
  if (!force && Math.abs(wrapAngle(yaw - lastSent.yaw)) < LOOK_EPS && Math.abs(pitch - lastSent.pitch) < LOOK_EPS) return
  lastLookAt = now
  lastSent = { yaw, pitch }
  net.send({ t: 'look', yaw: Math.round(yaw * 1e4) / 1e4, pitch: Math.round(pitch * 1e4) / 1e4 })
}

function onDeviceOrientation(e) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return
  const angle = screen.orientation?.angle ?? window.orientation ?? 0
  const { yaw, pitch } = orientationToLook(e.alpha, e.beta, e.gamma, angle)
  curYaw = yaw
  curPitch = pitch
  haveReading = true
  if (lookMode.value !== 'gyro') lookMode.value = 'gyro'
  if (needRef) {
    refYaw = yaw
    refPitch = pitch
    needRef = false
  }
  sendLook(wrapAngle(yaw - refYaw), pitch - refPitch)
}

function stopGyro() {
  if (gyroOn) window.removeEventListener('deviceorientation', onDeviceOrientation)
  gyroOn = false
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

// Gesto dell'utente: su iOS il permesso va chiesto qui dentro (prima di qualunque altro await)
async function onStartLook() {
  if (lookStarting.value) return
  lookStarting.value = true
  lookNote.value = ''
  try {
    const DOE = window.DeviceOrientationEvent
    if (!DOE) return useDragMode('Giroscopio non disponibile: trascina per guardare.')
    if (typeof DOE.requestPermission === 'function') {
      let res = 'denied'
      try {
        res = await DOE.requestPermission()
      } catch {}
      if (res !== 'granted') return useDragMode('Permesso negato: trascina per guardare.')
    }
    haveReading = false
    needRef = true
    window.addEventListener('deviceorientation', onDeviceOrientation)
    gyroOn = true
    // se non arriva nessun evento valido entro 1,5 s: trascinamento
    gyroTimer = setTimeout(() => {
      if (!haveReading) useDragMode('Nessun movimento rilevato: trascina per guardare.')
    }, 1500)
    lookMode.value = 'gyro'
  } finally {
    lookStarting.value = false
  }
}

// "Stabilizza": la posizione attuale diventa "dritto davanti". Si avvisa il display ({t:'recenter'}), che riallinea
// la vista verso il palco in ~0,8 s, poi si invia lo sguardo azzerato.
function recenter() {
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

// Debug: swipe con i pulsanti (per provare con il mouse)
const testSwipe = (v) => net.send({ t: 'swipe', v })

onBeforeUnmount(() => {
  clearInterval(stickTimer)
  stopGyro()
  stopAll()
  net.close()
})
</script>

<template>
  <main class="phone" :class="{ s2: (inStage2 && !waiting) || inStage3, s3: inStage3 }">
    <div class="status" :class="{ ok: conn.ok }">
      <span class="dot"></span>{{ conn.text }}
    </div>

    <div v-if="phase === 'stadio1'" class="progress" aria-hidden="true"><i :style="{ width: progress * 100 + '%' }"></i></div>

    <template v-if="waiting">
      <p class="big">{{ hint }}</p>
    </template>

    <template v-else-if="inStage3">
      <button v-if="lookMode !== 'start'" class="stab" type="button" @click="recenter">Stabilizza</button>
      <p class="big">{{ hint }}</p>
      <div class="dots" aria-label="Suore trovate">
        <i v-for="n in 3" :key="n" :class="{ on: found >= n }"></i>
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

    <template v-else-if="inStage2">
      <p class="big">{{ hint }}</p>
      <div class="dots" aria-label="Scomparti visti">
        <i v-for="n in 3" :key="n" :class="{ on: seen >= n }"></i>
      </div>
      <div v-if="seen === 3" class="speed" aria-hidden="true"><i :style="{ width: speed * 100 + '%' }"></i></div>
      <div
        class="pad"
        :class="{ touching }"
        @pointerdown.prevent="onDown"
        @pointermove.prevent="onMove"
        @pointerup.prevent="onUp"
        @pointercancel.prevent="onUp"
        @contextmenu.prevent
      >
        <span class="arrows" aria-hidden="true">‹ &nbsp; › </span>
      </div>
      <div v-if="debug" class="swipes">
        <button type="button" @click="testSwipe(-2)">◀ swipe</button>
        <button type="button" @click="testSwipe(2)">swipe ▶</button>
      </div>
    </template>

    <template v-else-if="!started">
      <button class="start" type="button" :disabled="starting || !conn.ok" @click="onStart">
        Tocca per iniziare
      </button>
      <p v-if="!conn.ok" class="note">Aspetta la connessione con lo schermo.</p>
      <p v-if="error" class="err" role="alert">{{ error }}</p>
      <button v-if="debug" class="fake" type="button" @click="startFake">Avvia senza microfono</button>
    </template>

    <template v-else>
      <p class="big">{{ hint }}</p>
      <div class="meter" aria-hidden="true"><i :style="{ width: shownLevel * 100 + '%' }"></i></div>
    </template>

    <label v-if="debug && !inStage2" class="slider">
      livello finto: {{ fakeLevel.toFixed(2) }}
      <input v-model.number="fakeLevel" type="range" min="0" max="1" step="0.01" />
    </label>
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
  gap: 24px;
  padding: calc(env(safe-area-inset-top) + 24px) 24px calc(env(safe-area-inset-bottom) + 24px);
  color: #2f3943;
  text-align: center;
}
.status {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 14px);
  left: 0;
  right: 0;
  font-size: 13px;
  color: #8a5a44;
}
.status.ok {
  color: #4a7a5c;
}
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  background: currentColor;
}
.start {
  width: min(86vw, 360px);
  padding: 36px 16px;
  font-size: 26px;
  color: #fff;
  background: #3d4752;
  border: 0;
  border-radius: 28px;
}
.start:disabled {
  opacity: 0.45;
}
.big {
  margin: 0;
  font-size: clamp(28px, 9vw, 48px);
  font-weight: 300;
  line-height: 1.2;
}
.note {
  margin: 0;
  font-size: 14px;
  color: #6b7784;
}
.err {
  margin: 0;
  max-width: 320px;
  font-size: 15px;
  color: #a0402e;
}
.progress {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: rgba(61, 71, 82, 0.12);
}
.progress i {
  display: block;
  height: 100%;
  background: #4a7a5c;
  transition: width 0.25s linear;
}
.meter {
  width: min(70vw, 280px);
  height: 6px;
  overflow: hidden;
  background: rgba(61, 71, 82, 0.15);
  border-radius: 3px;
}
.meter i {
  display: block;
  height: 100%;
  background: #3d4752;
}
.phone.s2 {
  justify-content: flex-start;
  gap: 14px;
  padding-top: calc(env(safe-area-inset-top) + 40px);
  touch-action: none;
  overscroll-behavior: none;
}
.dots {
  display: flex;
  gap: 14px;
}
.dots i {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: rgba(61, 71, 82, 0.15);
  transition: background 0.3s, transform 0.3s;
}
.dots i.on {
  background: #4a7a5c;
  transform: scale(1.15);
}
.speed {
  width: min(80vw, 340px);
  height: 14px;
  overflow: hidden;
  background: rgba(61, 71, 82, 0.15);
  border-radius: 7px;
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
  align-items: center;
  justify-content: center;
  min-height: 0;
  touch-action: none;
  background: rgba(61, 71, 82, 0.1);
  border: 2px dashed rgba(61, 71, 82, 0.3);
  border-radius: 28px;
  font-size: 72px;
  color: rgba(61, 71, 82, 0.4);
  transition: background 0.15s;
}
.pad.touching {
  background: rgba(61, 71, 82, 0.2);
}
.swipes {
  display: flex;
  gap: 12px;
}
.swipes button {
  padding: 10px 18px;
  font-size: 15px;
  border-radius: 999px;
  border: 1px solid rgba(61, 71, 82, 0.35);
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
  font-size: 17px;
  font-weight: 600;
  color: #fff;
  background: #3d4752;
  border: 0;
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}
.phone.s3 .big {
  font-size: clamp(22px, 7vw, 34px);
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
  padding: 24px 16px;
  font-size: 22px;
}
.lookzone.drag {
  background: rgba(61, 71, 82, 0.1);
  border: 2px dashed rgba(61, 71, 82, 0.3);
  color: rgba(61, 71, 82, 0.5);
}
.lookzone.drag.touching {
  background: rgba(61, 71, 82, 0.2);
}
.stick {
  position: relative;
  flex: none;
  width: min(38vw, 180px);
  aspect-ratio: 1;
  touch-action: none;
  user-select: none;
  background: rgba(61, 71, 82, 0.12);
  border: 2px solid rgba(61, 71, 82, 0.35);
  border-radius: 50%;
}
.stick.on {
  background: rgba(61, 71, 82, 0.2);
}
.knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 40%;
  height: 40%;
  background: #3d4752;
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
  font-size: 20px;
}
.fake {
  font-size: 14px;
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid rgba(61, 71, 82, 0.35);
  background: rgba(255, 255, 255, 0.7);
}
.slider {
  position: absolute;
  bottom: calc(env(safe-area-inset-bottom) + 20px);
  width: min(80vw, 320px);
  font-size: 13px;
  color: #5c6773;
}
.slider input {
  width: 100%;
}
</style>

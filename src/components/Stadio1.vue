<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { createAulaScene } from '../aula/scene.js'
import { aulaConfig } from '../aula/config.js'
import { createFogLayer } from '../fogLayer.js'
import { title, paragraphs, timing } from '../content/intro.js'

// Stadio 1 (display): l'aula 3D e' dietro alla nebbia. Il soffio dal telefono ({t:"mic", level})
// fa avanzare un progresso 0..1 che non scende mai e guida camera, testi e nebbia.
const props = defineProps({ net: Object, code: String })

const query = new URLSearchParams(location.search)
const debug = query.has('debug')
// ?debug&scena=aula: niente abbinamento, si soffia col pulsante di debug
const skipPairing = debug && query.get('scena') === 'aula'
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const STAGES = [title, ...paragraphs] // 6 testi: "Benvenuto" + 5 paragrafi
const LAST = STAGES.length - 1

const aulaEl = ref(null)
const fogEl = ref(null)
const veil = ref(null)
const slide = ref(null)
const paneHost = ref(null)
const qr = ref('')
const text = ref('')
const isTitle = ref(false)
const blown = ref(false) // c'e' gia' stato almeno un soffio
const joinUrl = `${location.origin}/c/${props.code}`
const peer = props.net.peer
const everPaired = ref(false) // per distinguere "in attesa" da "telefono disconnesso"
watch(peer, (v) => v && (everPaired.value = true), { immediate: true })

// parametri modificabili dal pannello debug
const params = {
  threshold: 0.45,
  force: 1.0,
  totalSeconds: 20, // secondi di soffio pieno per completare lo stadio
  returnSpeed: 0.4, // velocita' con cui la nebbia si richiude
  stopAt: aulaConfig.stopFraction, // punto di arresto della camera sul percorso
  count: 320,
  opacity: 0.35,
}
const readout = { level: 0, progress: 0 }

let progress = 0
let ended = false
let endTimer = 0
let held = false // soffio simulato col pulsante di debug
let micLevel = 0
let lastMicAt = 0

// stato dei testi: idle | in | show | out
let tState = 'idle'
let tTime = 0
let shown = -1

let scene = null
let fogLayer = null
let pane = null
let raf = 0
let last = 0
let sentAt = 0
let sentProgress = -1
let offMic = null
let unmounted = false

const smooth = (x) => {
  x = Math.min(1, Math.max(0, x))
  return x * x * (3 - 2 * x)
}

// --- Messaggi al telefono ---
function sendProgress(force = false) {
  const now = performance.now()
  if (!force && (now - sentAt < 200 || Math.abs(progress - sentProgress) < 0.002)) return
  sentAt = now
  sentProgress = progress
  props.net.send({ t: 'progress', value: Math.round(progress * 1000) / 1000 })
}

// Allinea il telefono allo stato corrente (nuovo telefono o riconnessione)
function sendState() {
  if (ended) {
    props.net.send({ t: 'phase', phase: 'fine-stadio1' })
    props.net.send({ t: 'hint', text: 'Non serve più soffiare. Guarda lo schermo' })
  } else {
    props.net.send({ t: 'phase', phase: 'stadio1' })
    props.net.send({ t: 'hint', text: 'Soffia per andare avanti' })
  }
  sendProgress(true)
}
watch(peer, (v) => v && sendState())

// --- Testi: guidati dal progresso ---
function setText(i) {
  shown = i
  text.value = STAGES[i]
  isTitle.value = i === 0
}

function updateText(dt) {
  const fadeIn = reduce ? 0.2 : timing.fadeIn
  const fadeOut = reduce ? 0.2 : timing.fadeOut
  let want = progress > 0 ? Math.min(LAST, Math.floor(progress * STAGES.length)) : -1
  if (ended) want = endTimer >= timing.endHold ? -1 : LAST

  let op = 0
  if (tState === 'idle') {
    if (want >= 0) {
      setText(want)
      tState = 'in'
      tTime = 0
    }
  } else if (tState === 'in') {
    tTime += dt
    op = smooth(tTime / fadeIn)
    if (tTime >= fadeIn) tState = 'show'
  } else if (tState === 'show') {
    op = 1
    if (want !== shown) {
      tState = 'out'
      tTime = 0
    }
  } else {
    tTime += dt
    op = 1 - smooth(tTime / fadeOut)
    if (tTime >= fadeOut) {
      op = 0
      if (want >= 0) {
        setText(want)
        tState = 'in'
        tTime = 0
      } else {
        tState = 'idle'
        shown = -1
      }
    }
  }
  if (slide.value) {
    slide.value.style.opacity = String(op)
    slide.value.style.transform = reduce ? '' : `translateY(${((1 - op) * 10).toFixed(2)}px)`
  }
}

// --- Fine e ripartenza ---
function finish() {
  ended = true
  endTimer = 0
  sendState()
  props.net.send({ t: 'vibrate', pattern: [60, 40, 60] })
}

function restart() {
  progress = 0
  ended = false
  endTimer = 0
  tState = 'idle'
  shown = -1
  text.value = ''
  blown.value = false
  if (slide.value) slide.value.style.opacity = '0'
  sendState()
}

// --- Ciclo principale ---
function frame(now) {
  raf = requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000) // se la scheda e' in background l'orologio si ferma
  last = now

  // se il telefono non invia piu' dati il livello torna a zero
  const mic = now - lastMicAt < 600 && peer.value ? micLevel : 0
  const level = held ? 1 : mic
  // calibrazione del soffio: appena superi la soglia conta gia' meta',
  // poi sale fino al massimo poco sopra la soglia
  const range = Math.max(0.05, (1 - params.threshold) * 0.4)
  const over = mic - params.threshold
  const s = ended ? 0 : held ? 1 : over > 0 ? Math.min(1, 0.5 + (0.5 * over) / range) : 0

  // avanzamento cumulativo: non scende mai
  if (s > 0) {
    progress = Math.min(1, progress + (s * dt) / Math.max(1, params.totalSeconds))
    if (!blown.value) blown.value = true
  }
  if (ended) endTimer += dt

  updateText(dt)
  if (!ended && progress >= 1 && tState === 'show' && shown === LAST) finish()

  scene?.update(dt, now / 1000, progress, params.stopAt)
  fogLayer?.update(dt, now / 1000, s, ended)
  // velo sotto la nebbia: garantisce una copertura piena quando la nebbia e' chiusa
  if (veil.value) veil.value.style.opacity = String((ended ? 0.8 : 0.5) * (1 - (fogLayer?.clear ?? 0)))

  sendProgress()
  readout.level = level
  readout.progress = progress
}

// --- Debug ---
async function setupPane() {
  const { Pane } = await import('tweakpane') // caricato solo in modalita' debug
  if (unmounted) return
  pane = new Pane({ container: paneHost.value, title: 'Debug' })
  pane.addBinding(params, 'threshold', { label: 'Soglia', min: 0.05, max: 0.98, step: 0.01 })
  pane.addBinding(params, 'force', { label: 'Forza', min: 0.2, max: 3, step: 0.05 })
  pane.addBinding(params, 'totalSeconds', { label: 'Durata soffio (s)', min: 3, max: 120, step: 1 })
  pane.addBinding(params, 'returnSpeed', { label: 'Vel. richiusura', min: 0.05, max: 2, step: 0.05 })
  pane.addBinding(params, 'stopAt', { label: 'Punto di arresto', min: 0, max: 1, step: 0.01 })
  pane.addBinding(params, 'count', { label: 'Densita nebbia', min: 40, max: 420, step: 5 })
  pane.addBinding(params, 'opacity', { label: 'Opacita nebbia', min: 0.05, max: 0.6, step: 0.01 })
  pane.addBinding(readout, 'progress', { label: 'Progresso', readonly: true, min: 0, max: 1, format: (v) => v.toFixed(3) })
  pane.addBinding(readout, 'level', { label: 'Livello', readonly: true, view: 'graph', min: 0, max: 1, interval: 100 })
  const blow = pane.addButton({ title: 'Tieni premuto per soffiare' })
  blow.element.style.touchAction = 'none'
  blow.element.addEventListener('pointerdown', () => (held = true))
  pane.addButton({ title: 'Salta alla fine' }).on('click', () => (progress = 1))
  pane.addButton({ title: 'Ricomincia stadio' }).on('click', restart)
  const f = pane.addFolder({ title: 'Telefono finto' })
  f.addButton({ title: 'Apri telefono finto' }).on('click', () => {
    window.open(`/c/${props.code}?debug`, '_blank')
  })
}
const release = () => (held = false)

onMounted(() => {
  QRCode.toDataURL(joinUrl, { margin: 1, width: 360, color: { dark: '#2f3943', light: '#ffffff' } }).then(
    (url) => (qr.value = url)
  )
  scene = createAulaScene(aulaEl.value, { reduceMotion: reduce })
  fogLayer = createFogLayer(fogEl.value, params)
  offMic = props.net.on('mic', (m) => {
    const v = Number(m.level)
    micLevel = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0
    lastMicAt = performance.now()
  })
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
  last = performance.now()
  raf = requestAnimationFrame(frame)
  if (debug) setupPane()
})

onBeforeUnmount(() => {
  unmounted = true
  cancelAnimationFrame(raf)
  offMic?.()
  window.removeEventListener('pointerup', release)
  window.removeEventListener('pointercancel', release)
  pane?.dispose()
  pane = null
  fogLayer?.dispose()
  fogLayer = null
  scene?.dispose()
  scene = null
})
</script>

<template>
  <div class="stadio">
    <!-- dal basso: aula 3D, velo, nebbia, testi, QR/hint, debug -->
    <div ref="aulaEl" class="layer"></div>
    <div ref="veil" class="layer veil"></div>
    <div ref="fogEl" class="layer"></div>

    <div class="center">
      <div ref="slide" class="slide" :class="{ title: isTitle }" aria-live="polite">
        <p>{{ text }}</p>
      </div>
    </div>

    <!-- Nessun telefono: QR e codice -->
    <div v-if="!peer && !skipPairing" class="card">
      <img v-if="qr" :src="qr" alt="QR code" width="180" height="180" />
      <div class="code">{{ code }}</div>
      <p>Inquadra con il telefono</p>
      <small v-if="everPaired" role="status">Telefono disconnesso</small>
    </div>
    <p v-else-if="!blown" class="hint">Soffia nel telefono</p>

    <div v-if="debug" ref="paneHost" class="pane"></div>
  </div>
</template>

<style scoped>
.stadio {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #1a1410;
}
.layer {
  position: absolute;
  inset: 0;
}
.veil {
  background: rgb(200, 209, 219);
  opacity: 0.5;
  pointer-events: none;
}
.center {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  pointer-events: none;
}
.slide {
  position: relative;
  max-width: 38rem;
  opacity: 0;
  text-align: center;
  will-change: opacity, transform;
}
/* velo scuro morbido dietro al testo per la leggibilita' */
.slide::before {
  content: '';
  position: absolute;
  inset: -4rem -5rem;
  z-index: -1;
  background: radial-gradient(ellipse at center, rgba(14, 10, 7, 0.62) 0%, rgba(14, 10, 7, 0.4) 45%, rgba(14, 10, 7, 0) 72%);
}
.slide p {
  margin: 0;
  font-family: Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', serif;
  font-size: clamp(1.15rem, 2.1vw, 1.7rem);
  line-height: 1.6;
  letter-spacing: 0.01em;
  color: #f7f0e4;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7), 0 0 24px rgba(0, 0, 0, 0.55);
}
/* "Benvenuto": titolo grande */
.slide.title {
  max-width: 60rem;
}
.slide.title p {
  font-size: clamp(2.6rem, 8vw, 6rem);
  font-weight: 300;
  line-height: 1.15;
  letter-spacing: 0.04em;
}
.hint {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  margin: 0;
  transform: translateY(-50%);
  text-align: center;
  font-size: clamp(18px, 3vw, 28px);
  letter-spacing: 0.04em;
  color: #2f3943;
  text-shadow: 0 0 12px rgba(255, 255, 255, 0.7);
  pointer-events: none;
}
.card {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  padding: 16px 20px 14px;
  text-align: center;
  color: #3d4752;
  background: rgba(255, 255, 255, 0.82);
  border-radius: 16px;
  box-shadow: 0 6px 30px rgba(40, 50, 60, 0.15);
}
.card img {
  display: block;
  margin: 0 auto;
  border-radius: 8px;
}
.code {
  margin-top: 8px;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: 0.3em;
  padding-left: 0.3em;
}
.card p {
  margin: 4px 0 0;
  font-size: 15px;
}
.card small {
  display: block;
  margin-top: 6px;
  font-size: 12px;
  color: #8a5a44;
}
.pane {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 8px;
  width: min(300px, calc(100vw - 16px));
}
</style>

<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import PairCard from './PairCard.vue'
import LevelBadge from './LevelBadge.vue'
import { createAulaScene } from '../aula/scene.js'
import { aulaConfig } from '../aula/config.js'
import { createFogLayer } from '../fogLayer.js'
import { title, paragraphs, timing } from '../content/intro.js'
import { tuning as tuning2 } from '../content/stadio2.js'

// Stadio 1 (display): l'aula 3D e' dietro alla nebbia. Il soffio dal telefono ({t:"mic", level})
// fa avanzare un progresso 0..1 che non scende mai e guida camera, testi e nebbia.
// FASE 01 (ingresso): finche' il telefono non preme INIZIA ({t:'inizia'}) si vedono logo, QR e "Scansiona per entrare"
// e il soffio viene ignorato. Con ?debug&scena=aula si parte subito.
const props = defineProps({ net: Object, code: String })
// 'done': lo stadio e' finito e la nebbia e' fitta da un po': il genitore passa allo stadio 2
const emit = defineEmits(['done'])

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
const barEl = ref(null)
const started = ref(skipPairing) // il telefono ha premuto INIZIA
const paneHost = ref(null)
const text = ref('')
const isTitle = ref(false)
const blown = ref(false) // c'e' gia' stato almeno un soffio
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
let veilK = 0.5 // opacita' massima del velo (sale a 1 a fine stadio)
let denseT = 0 // da quanti secondi la nebbia e' completamente fitta
let skipping = false // debug: salto diretto allo stadio 2
let handedOff = false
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
let offInizia = null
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
  if (!started.value) {
    props.net.send({ t: 'phase', phase: 'ingresso' })
    return
  }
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
  if (ended) want = skipping || endTimer >= timing.endHold ? -1 : LAST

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
function finish(silent = false) {
  ended = true
  endTimer = 0
  sendState()
  if (!silent) props.net.send({ t: 'vibrate', pattern: [60, 40, 60] })
}

// Debug: salta subito alla transizione verso lo stadio 2
function skipToStage2() {
  if (!ended) {
    progress = 1
    finish(true)
  }
  skipping = true
}

function restart() {
  progress = 0
  ended = false
  endTimer = 0
  tState = 'idle'
  shown = -1
  veilK = 0.5
  denseT = 0
  skipping = false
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
  const s = ended || !started.value ? 0 : held ? 1 : over > 0 ? Math.min(1, 0.5 + (0.5 * over) / range) : 0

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
  // a fine stadio il velo sale fino a coprire del tutto (cosi' il cambio stanza non si vede)
  veilK += ((ended ? 1 : 0.5) - veilK) * (1 - Math.exp(-(skipping ? 8 : 2) * dt))
  const clear = fogLayer?.clear ?? 0
  if (veil.value) veil.value.style.opacity = String(veilK * (1 - clear))

  // passaggio allo stadio 2: testo sparito, nebbia piena da ~2 s
  if (ended && !handedOff) {
    if (veilK > 0.99 && clear < 0.01) denseT += dt
    const textGone = tState === 'idle' && (skipping || endTimer >= timing.endHold)
    if (textGone && denseT >= (skipping ? 0.2 : tuning2.handoffDelay)) {
      handedOff = true
      emit('done', { stopAt: params.stopAt })
    }
  }

  if (barEl.value) barEl.value.style.transform = `scaleY(${progress.toFixed(4)})`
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
  blow.element.addEventListener('pointerdown', () => {
    held = true
    started.value = true
  })
  pane.addButton({ title: 'Salta alla fine' }).on('click', () => (progress = 1))
  pane.addButton({ title: 'Ricomincia stadio' }).on('click', restart)
  const f2 = pane.addFolder({ title: 'Stadio 2' })
  f2.addButton({ title: 'Vai al secondo stadio' }).on('click', skipToStage2)
  const f = pane.addFolder({ title: 'Telefono finto' })
  f.addButton({ title: 'Apri telefono finto' }).on('click', () => {
    window.open(`/c/${props.code}?debug`, '_blank')
  })
}
const release = () => (held = false)

onMounted(() => {
  scene = createAulaScene(aulaEl.value, { reduceMotion: reduce })
  fogLayer = createFogLayer(fogEl.value, params)
  offInizia = props.net.on('inizia', () => {
    started.value = true
    sendState() // anche se era gia' partito (telefono ricaricato): riallinea il telefono
  })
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
  offInizia?.()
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

    <!-- FASE 02: badge del livello e barra di avanzamento verticale (cumulativa) sul bordo sinistro -->
    <template v-if="started">
      <LevelBadge tone="light">Livello 01 · Superficie</LevelBadge>
      <div class="vbar" aria-hidden="true"><i ref="barEl"></i></div>
    </template>

    <div class="center">
      <div ref="slide" class="slide" :class="{ title: isTitle }" aria-live="polite">
        <p>{{ text }}</p>
      </div>
    </div>

    <!-- FASE 01: logo, QR e "Scansiona per entrare"; a telefono collegato "Premi INIZIA". Dopo: QR solo se il telefono si scollega -->
    <PairCard v-if="!started && !skipPairing" entry :code="code" :connected="peer" :ever-paired="everPaired" />
    <PairCard v-else-if="!peer && !skipPairing" :code="code" :ever-paired="everPaired" />
    <p v-else-if="!blown" class="hint">Soffia nel microfono</p>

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
/* frammenti di testo in un riquadro al centro */
.slide p {
  margin: 0;
  padding: 1.6rem 2.2rem;
  background: rgba(14, 10, 7, 0.58);
  border: 1px solid rgba(247, 240, 228, 0.35);
  border-radius: 6px;
  font-family: var(--font-serif);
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
  padding: 0;
  background: none;
  border: 0;
  font-size: clamp(2.6rem, 8vw, 6rem);
  line-height: 1.15;
  letter-spacing: 0.04em;
}
.vbar {
  position: absolute;
  left: 28px;
  top: 18%;
  bottom: 18%;
  width: 6px;
  overflow: hidden;
  background: rgba(47, 57, 67, 0.2);
  border-radius: 3px;
  pointer-events: none;
}
.vbar i {
  position: absolute;
  inset: 0;
  background: #2f3943;
  border-radius: 3px;
  transform: scaleY(0);
  transform-origin: bottom;
}
.hint {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  margin: 0;
  transform: translateY(-50%);
  text-align: center;
  font-family: var(--font-ui);
  font-size: clamp(14px, 1.8vw, 20px);
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: #2f3943;
  text-shadow: 0 0 12px rgba(255, 255, 255, 0.7);
  pointer-events: none;
}
.pane {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 8px;
  width: min(300px, calc(100vw - 16px));
}
</style>

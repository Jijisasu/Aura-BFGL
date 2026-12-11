<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import PairCard from './PairCard.vue'
import LevelBadge from './LevelBadge.vue'
import { createAulaScene } from '../aula/scene.js'
import { aulaConfig } from '../aula/config.js'
import { createFogLayer, fogDefaults } from '../fogLayer.js'
import FloatingLines from './FloatingLines.vue'
import { tuning as tuning2 } from '../content/stadio2.js'
import { buildSegments } from '../content/stadio1.js'
import { vociById } from '../content/voci.js'
import { segmentSpan } from '../voice.js'

// Stadio 1 (display): l'aula 3D e' dietro alla nebbia. Il soffio dal telefono ({t:"mic", level})
// fa avanzare un progresso p 0..1 che non scende mai e guida camera, nebbia e barra.
//   entry  -> logo, QR e "Scansiona per entrare" (il soffio e' ignorato)
//   intro  -> INIZIA ({t:'inizia'}): suona 'intro' sulla nebbia bianca d'ingresso (solo logo)
//   blow   -> Livello 01: si soffia fin dall'inizio. La NARRAZIONE e' guidata dal soffio: le righe di 'livello1-a' e poi di
//             'livello1-b' sono un elenco di tratti (src/content/stadio1.js); il tratto k parte quando p >= soglia k, se non
//             ne suona un altro; un tratto iniziato suona fino in fondo. Senza soffio la narrazione aspetta dopo il tratto in
//             corso. Quando p = 1 E l'ultimo tratto e' finito la nebbia si richiude e lo stadio finisce (ended).
// Con ?debug&scena=aula si parte subito da 'blow'.
const props = defineProps({ net: Object, code: String, voice: Object, music: Object })
// 'done': lo stadio e' finito e la nebbia e' fitta da un po': il genitore passa allo stadio 2
const emit = defineEmits(['done'])

const query = new URLSearchParams(location.search)
const debug = query.has('debug')
// ?debug&scena=aula: niente abbinamento, si soffia col pulsante di debug
const skipPairing = debug && query.get('scena') === 'aula'
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const END_HOLD = 0.1 // s tra la fine dello stadio (nebbia che si richiude) e il passaggio allo stadio 2, oltre alla nebbia piena
// l'intro finisce poco dopo l'ultima parola (nel file c'e' ~2,7 s di silenzio in coda)
const introEnd = (vociById.intro?.lines.at(-1)?.t1 ?? 0) + 0.8
// durata reale (s) di un tratto: serve a far arrivare la camera alla fine proprio quando finisce l'ultimo tratto
const segTime = (s) => {
  const c = vociById[s.id]
  if (!c) return s.dur
  const { from, to } = segmentSpan(c, s.line)
  return to - from + 0.1
}

const aulaEl = ref(null)
const fogEl = ref(null)
const veil = ref(null)
const barEl = ref(null)
const mode = ref('entry') // entry | intro | blow
const segs = buildSegments()
let segIdx = 0 // prossimo tratto da raccontare
let segPlaying = false
const levelOn = ref(false) // Livello 01 iniziato: badge e barra
const paneHost = ref(null)
const blown = ref(false) // c'e' gia' stato almeno un soffio
const peer = props.net.peer
const everPaired = ref(false) // per distinguere "in attesa" da "telefono disconnesso"
watch(peer, (v) => v && (everPaired.value = true), { immediate: true })

// parametri modificabili dal pannello debug
const params = {
  threshold: 0.3, // soglia del livello del microfono (0..1): sopra, il soffio conta
  floor: 0.6, // spinta minima (0..1) appena si supera la soglia: anche un soffio debole fa avanzare bene
  force: 1.0,
  totalSeconds: 5, // secondi di soffio pieno per svelare l'ingresso: poi non serve piu' soffiare
  revealAt: 0.12, // progresso (camera) raggiunto con il soffio; il resto avanza da solo con la narrazione
  stopAt: aulaConfig.stopFraction, // punto di arresto della camera sul percorso
  ...fogDefaults, // count, opacity (nebbia piu' fitta), residual (nebbia che resta e si muove dopo il soffio), force, returnSpeed
  veil: 0.6, // opacita' del velo sotto la nebbia a nebbia chiusa (sale a 1 a fine stadio)
}
const readout = { level: 0, progress: 0 }

let progress = 0
let blowP = 0 // soffio cumulato 0..1 (5 s): a 1 l'ingresso e' svelato e si passa in automatico
let auto = false // ingresso svelato: narrazione e camera vanno avanti da sole
let autoT = 0
let autoDur = 1
let ended = false
let endTimer = 0
let held = false // soffio simulato col pulsante di debug
let micLevel = 0
let veilK = params.veil // opacita' massima del velo (sale a 1 a fine stadio)
let denseT = 0 // da quanti secondi la nebbia e' completamente fitta
let skipping = false // debug: salto diretto allo stadio 2
let handedOff = false
let lastMicAt = 0

let runToken = 0 // cambia quando una sequenza di voci viene annullata (debug, smontaggio)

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

// suggerimento al telefono quando il soffio non serve piu' (il telefono passa a "guarda lo schermo"; il telefono finto soffia solo con 'Soffia…')
const HINT_STOP = 'Non soffiare più. Guarda lo schermo'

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
  const m = mode.value
  if (m === 'entry') {
    props.net.send({ t: 'phase', phase: 'ingresso' })
    return
  }
  if (ended) {
    props.net.send({ t: 'phase', phase: 'fine-stadio1' })
    props.net.send({ t: 'hint', text: HINT_STOP })
  } else {
    props.net.send({ t: 'phase', phase: m === 'intro' ? 'intro' : 'stadio1' })
    props.net.send({ t: 'hint', text: m === 'blow' && !auto ? 'Soffia nel microfono' : m === 'blow' ? HINT_STOP : 'Ascolta…' })
  }
  sendProgress(true)
}
watch(peer, (v) => v && sendState())

// --- Sequenza delle voci ---
// Ogni passo aspetta la fine della clip (true) o la sua interruzione (false: la sequenza si ferma).
async function runIntro() {
  const tok = ++runToken
  mode.value = 'intro'
  sendState()
  if (!(await props.voice.play('intro', introEnd)) || tok !== runToken || unmounted) return
  levelOn.value = true
  runLevel1()
}

// Livello 01: si soffia subito (nessun "Ascolta…"); la narrazione parte dal soffio (vedi narrationStep)
function runLevel1() {
  mode.value = 'blow'
  segIdx = 0
  segPlaying = false
  sendState()
  props.net.send({ t: 'vibrate', pattern: [50] }) // si comincia a soffiare
}

// Un tratto per volta: parte se nessun tratto suona e la soglia del successivo e' raggiunta. Una volta partito arriva in fondo.
async function narrationStep() {
  if (mode.value !== 'blow' || ended || segPlaying || segIdx >= segs.length || (!auto && progress < segs[segIdx].thr)) return
  const tok = runToken
  const sg = segs[segIdx]
  segPlaying = true
  await props.voice.playSegment(sg.id, sg.line)
  if (tok !== runToken || unmounted) return // annullato (salto, ricomincia, smontaggio): non si tocca piu' lo stato
  segPlaying = false
  segIdx++ // anche se il tratto e' stato interrotto dal pannello debug ("Salta la voce"): si va avanti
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
  runToken++
  props.voice.stop()
  if (!ended) {
    progress = 1
    blowP = 1
    auto = true
    finish(true)
  }
  skipping = true
}

function restart() {
  runToken++
  props.voice.stop()
  progress = 0
  blowP = 0
  auto = false
  autoT = 0
  ended = false
  endTimer = 0
  veilK = params.veil
  denseT = 0
  skipping = false
  blown.value = false
  levelOn.value = true
  runLevel1()
}

// --- Ciclo principale ---
function frame(now) {
  raf = requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000) // se la scheda e' in background l'orologio si ferma
  last = now

  // se il telefono non invia piu' dati il livello torna a zero
  const mic = now - lastMicAt < 600 && peer.value ? micLevel : 0
  const level = held ? 1 : mic
  // calibrazione del soffio: appena superi la soglia conta gia' almeno params.floor (0,6),
  // poi sale fino al massimo poco sopra la soglia
  const range = Math.max(0.05, (1 - params.threshold) * 0.4)
  const over = mic - params.threshold
  // il soffio conta in modalita' 'blow' (dall'inizio del Livello 01). A p = 1 la nebbia resta aperta finche' non finisce
  // l'ultimo tratto di narrazione.
  const blowing = mode.value === 'blow' && !ended
  const s = ended ? 0 : blowing && auto ? 0.9 : !blowing ? 0 : held ? 1 : over > 0 ? Math.min(1, params.floor + ((1 - params.floor) * over) / range) : 0

  // avanzamento cumulativo: non scende mai
  if (blowing && !auto && s > 0) {
    blowP = Math.min(1, blowP + (s * dt) / Math.max(1, params.totalSeconds))
    progress = Math.max(progress, blowP * params.revealAt)
    if (!blown.value) blown.value = true
    if (blowP >= 1) {
      // ingresso svelato: da qui la camera avanza da sola per la durata del parlato che resta
      auto = true
      autoT = 0
      autoDur = Math.max(3, segs.slice(segIdx).reduce((a, x) => a + segTime(x), 0))
      sendState()
      props.net.send({ t: 'vibrate', pattern: [40] })
    }
  }
  if (blowing && auto && progress < 1) {
    autoT += dt
    progress = Math.min(1, Math.max(progress, params.revealAt + ((1 - params.revealAt) * autoT) / autoDur))
  }
  if (ended) endTimer += dt
  if (blowing) {
    narrationStep()
    // finito subito dopo l'ultimo tratto, senza aspettare la camera (che e' gia' quasi arrivata)
    if (auto && segIdx >= segs.length && !segPlaying) {
      progress = 1
      finish()
    }
  }

  scene?.update(dt, now / 1000, progress, params.stopAt)
  // il soffio apre la nebbia in modo progressivo: i primi secondi la spostano poco, poi sempre di piu' (blowP 0..1 = 5 s di soffio)
  const sFog = s * (0.3 + 0.7 * blowP)
  fogLayer?.update(dt, now / 1000, sFog, ended, auto && !ended)
  // velo sotto la nebbia: garantisce una copertura piena quando la nebbia e' chiusa
  // a fine stadio il velo sale fino a coprire del tutto (cosi' il cambio stanza non si vede)
  veilK += ((ended ? 1 : params.veil) - veilK) * (1 - Math.exp(-(skipping ? 8 : ended ? 4 : 2) * dt))
  const clear = fogLayer?.clear ?? 0
  if (veil.value) veil.value.style.opacity = String(veilK * (1 - clear))

  // passaggio allo stadio 2: testo sparito, nebbia piena da ~2 s
  if (ended && !handedOff) {
    if (veilK > 0.99 && clear < 0.01) denseT += dt
    const textGone = skipping || endTimer >= END_HOLD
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
  pane.addBinding(params, 'floor', { label: 'Spinta minima', min: 0.1, max: 1, step: 0.05 })
  pane.addBinding(params, 'force', { label: 'Forza', min: 0.2, max: 3, step: 0.05 })
  pane.addBinding(params, 'totalSeconds', { label: 'Durata soffio (s)', min: 1, max: 120, step: 1 })
  pane.addBinding(params, 'revealAt', { label: 'Camera col soffio', min: 0, max: 1, step: 0.01 })
  pane.addBinding(params, 'returnSpeed', { label: 'Vel. richiusura', min: 0.05, max: 2, step: 0.05 })
  pane.addBinding(params, 'stopAt', { label: 'Punto di arresto', min: 0, max: 1, step: 0.01 })
  // percorso della camera nel modello finale (aula_L1): partenza e arrivo lungo la navata (z), altezza dell'occhio
  const cm = aulaConfig.camera.model
  pane.addBinding(cm.start, 'z', { label: 'Partenza z (m)', min: -9.4, max: 6, step: 0.1 })
  pane.addBinding(cm.end, 'z', { label: 'Arrivo z (m, a stop=1)', min: -4, max: 7.5, step: 0.1 })
  pane.addBinding(cm.start, 'y', { label: 'Quota occhio (m)', min: 1, max: 3, step: 0.05 }).on('change', (e) => (cm.end.y = e.value))
  pane.addBinding(params, 'count', { label: 'Densita nebbia', min: 40, max: 560, step: 5 })
  pane.addBinding(params, 'opacity', { label: 'Opacita nebbia', min: 0.05, max: 0.9, step: 0.01 })
  pane.addBinding(params, 'veil', { label: 'Velo sotto la nebbia', min: 0, max: 1, step: 0.01 })
  pane.addBinding(params, 'residual', { label: 'Nebbia residua', min: 0, max: 0.5, step: 0.01 })
  scene?.bloom.addToPane(pane)
  pane.addBinding(readout, 'progress', { label: 'Progresso', readonly: true, min: 0, max: 1, format: (v) => v.toFixed(3) })
  pane.addBinding(readout, 'level', { label: 'Livello', readonly: true, view: 'graph', min: 0, max: 1, interval: 100 })
  const blow = pane.addButton({ title: 'Tieni premuto per soffiare' })
  blow.element.style.touchAction = 'none'
  blow.element.addEventListener('pointerdown', () => {
    held = true
    if (mode.value === 'entry') runIntro()
  })
  pane.addButton({ title: 'Salta alla fine' }).on('click', () => { blown.value = true; blowP = 1; progress = Math.max(progress, params.revealAt); auto = true; autoT = 0; autoDur = 1 })
  props.voice.addToPane(pane)
  props.music?.addToPane(pane)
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
    if (mode.value === 'entry') runIntro()
    else sendState() // era gia' partito (telefono ricaricato): riallinea il telefono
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
  if (debug) {
    setupPane()
    // solo ?debug: ganci per le prove da console / script (parametri, scena, nebbia)
    window.__s1 = { params, scene, get fog() { return fogLayer }, get state() { return { auto, blowP, progress, ended, mode: mode.value } } }
  }
  if (skipPairing) {
    levelOn.value = true
    runLevel1()
  }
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
    <div ref="veil" class="layer veil veil-grain"></div>
    <div ref="fogEl" class="layer"></div>
    <!-- testi fluttuanti: le righe del narratore (al posto dei sottotitoli in basso) -->
    <FloatingLines :voice="voice" />

    <!-- FASE 02: badge del livello e barra di avanzamento verticale (cumulativa) sul bordo sinistro -->
    <template v-if="levelOn">
      <LevelBadge tone="light">Livello 01 · Superficie</LevelBadge>
      <div class="vbar" aria-hidden="true"><i ref="barEl"></i></div>
    </template>

    <!-- FASE 01: logo, QR e "Scansiona per entrare"; a telefono collegato "Premi INIZIA". Dopo: QR solo se il telefono si scollega -->
    <PairCard
      v-if="(mode === 'entry' || mode === 'intro') && !skipPairing"
      entry
      :quiet="mode === 'intro'"
      :code="code"
      :connected="peer"
      :ever-paired="everPaired"
    />
    <PairCard v-else-if="!peer && !skipPairing" :code="code" :ever-paired="everPaired" />
    <p v-else-if="mode === 'blow' && !blown" class="hint">Soffia nel microfono</p>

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
  opacity: 0.6;
  pointer-events: none;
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

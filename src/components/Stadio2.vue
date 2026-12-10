<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as THREE from 'three'
import PairCard from './PairCard.vue'
import { createAulaScene } from '../aula/scene.js'
import { loadGlb } from '../aula/loadRoom.js'
import { createDrum, STEP } from '../aula/drum.js'
import { createFogLayer } from '../fogLayer.js'
import { captions, tuning } from '../content/stadio2.js'

// Stadio 2 (display): seconda aula (stessa camera dello stadio 1), nebbia che si dirada da sola, poi un cilindro
// con 3 scomparti che si fa girare con gli swipe dal telefono.
//   Fase A "scopri": ogni scomparto va tenuto fermo davanti alla camera per ~1 s. Visti tutti e 3 -> fase B.
//   Fase B "piu' veloce": girando veloce a lungo lo schermo si scurisce; a buio pieno lo stadio finisce.
const props = defineProps({ net: Object, code: String, stopAt: Number })

const query = new URLSearchParams(location.search)
const debug = query.has('debug')
const skipPairing = debug && query.get('scena') === 'aula'
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const aulaEl = ref(null)
const fogEl = ref(null)
const veil = ref(null)
const capEl = ref(null)
const blackEl = ref(null)
const paneHost = ref(null)
const captionText = ref('')
const peer = props.net.peer
const everPaired = ref(false)
watch(peer, (v) => v && (everPaired.value = true), { immediate: true })

// parametri modificabili dal pannello debug (copia dei valori di default)
const p = { ...tuning }
const fogParams = { force: 1, count: 320, opacity: 0.35, returnSpeed: 0.4 }
const readout = { omega: 0, darkness: 0, seen: 0 }

// stato
let theta = 0 // angolo del cilindro (rad)
let omega = 0 // velocita' angolare (rad/s)
let snapping = false
let lastDragAt = -1e9
let phase = 'A' // 'A' | 'B'
let active = false // transizione finita: si puo' girare
let ended = false
const finita = ref(false) // a schermo nero il QR non deve piu' ricomparire
let darkness = 0
const seen = [false, false, false]
let seenCount = 0
let dwellIdx = -1
let dwellT = 0
let phaseBT = -1 // conto alla rovescia verso la fase B
let capIdx = -1
let capOp = 0
let lastBlack = -1

let ready = false // stanza e cilindro pronti
let fogT = 0
let fogDone = false
let drum = null
let scene = null
let fogLayer = null
let pane = null
let raf = 0
let last = 0
let speedSentAt = 0
let lastSpeed = -1
let offs = []
let unmounted = false

const smooth = (x) => {
  x = Math.min(1, Math.max(0, x))
  return x * x * (3 - 2 * x)
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

// --- Messaggi al telefono ---
function sendState() {
  const net = props.net
  if (ended) {
    net.send({ t: 'phase', phase: 'fine-stadio2' })
    net.send({ t: 'hint', text: 'Fine' })
  } else if (!active) {
    net.send({ t: 'phase', phase: 'stadio2-attesa' })
    net.send({ t: 'hint', text: 'Guarda lo schermo' })
  } else {
    net.send({ t: 'phase', phase: 'stadio2' })
    net.send({ t: 'hint', text: phase === 'A' ? 'Swipa per girare il cilindro' : 'Più veloce!' })
  }
  net.send({ t: 'seen', count: seenCount })
}
watch(peer, (v) => v && sendState())

// --- Input (telefono e tastiera di debug) ---
function kick(dw) {
  if (!active || ended) return
  omega = clamp(omega + dw, -40, 40)
  snapping = false
}

function onSwipe(m) {
  const v = Number(m.v)
  if (Number.isFinite(v)) kick(clamp(v, -8, 8) * p.swipeGain)
}

function onDrag(m) {
  const dx = Number(m.dx)
  if (!active || ended || !Number.isFinite(dx)) return
  theta += clamp(dx, -400, 400) * p.dragGain
  lastDragAt = performance.now()
  snapping = false
}

function onKey(e) {
  if (e.key === 'ArrowLeft') kick(-p.keyKick)
  else if (e.key === 'ArrowRight') kick(p.keyKick)
  else return
  e.preventDefault()
}

// --- Logica ---
function enterPhaseB() {
  phase = 'B'
  snapping = false
  sendState()
}

function finish() {
  ended = true
  finita.value = true
  if (blackEl.value) blackEl.value.style.opacity = '1'
  if (capEl.value) capEl.value.style.opacity = '0'
  sendState()
  props.net.send({ t: 'vibrate', pattern: [100, 50, 100, 50, 200] })
  // schermo nero fisso: smetto di disegnare
  cancelAnimationFrame(raf)
  raf = 0
  if (aulaEl.value) aulaEl.value.style.visibility = 'hidden'
}

function physics(dt, now) {
  const dragging = now - lastDragAt < 160
  omega *= Math.exp(-(dragging ? 14 : p.friction) * dt) // mentre il dito trascina, il dito comanda
  if (phase === 'A' && !dragging && Math.abs(omega) < p.snapBelow) snapping = true
  const nearest = Math.round(theta / STEP) * STEP
  if (snapping && phase === 'A') {
    omega += (nearest - theta) * p.snapStrength * dt
    omega *= Math.exp(-p.snapDamp * dt)
  }
  theta += omega * dt
  return nearest
}

function logic(dt, now) {
  const nearest = physics(dt, now)
  const err = Math.abs(nearest - theta)
  const idx = (((-Math.round(theta / STEP)) % 3) + 3) % 3 // scomparto rivolto alla camera
  const settled = Math.abs(omega) < p.settleSpeed && err <= (p.facingDeg * Math.PI) / 180

  if (phase === 'A') {
    // scomparto visto = di fronte e fermo per `dwell` secondi di fila
    if (settled) {
      if (dwellIdx !== idx) {
        dwellIdx = idx
        dwellT = 0
      }
      dwellT += dt
      if (dwellT >= p.dwell && !seen[idx]) {
        seen[idx] = true
        seenCount = seen.filter(Boolean).length
        props.net.send({ t: 'seen', count: seenCount })
        if (seenCount === 3) phaseBT = p.phaseBDelay
      }
    } else {
      dwellIdx = -1
      dwellT = 0
    }
    if (phaseBT >= 0) {
      phaseBT -= dt
      if (phaseBT < 0) enterPhaseB()
    }
    // didascalia
    if (settled && idx !== capIdx) {
      capIdx = idx
      captionText.value = captions[idx] ?? ''
    }
  } else {
    // fase B: il buio sale solo con velocita' alta e sostenuta
    if (Math.abs(omega) > p.speedThreshold) darkness += p.darkRise * dt
    else darkness -= p.darkFall * dt
    darkness = clamp(darkness, 0, 1)
    if (now - speedSentAt > 100) {
      speedSentAt = now
      const v = Math.round(clamp(Math.abs(omega) / p.speedThreshold, 0, 1) * 100) / 100
      if (v !== lastSpeed) {
        lastSpeed = v
        props.net.send({ t: 'speed', value: v })
      }
    }
    if (darkness >= 1) darkness = 1
  }

  // opacita' della didascalia: solo in fase A, a cilindro fermo e di fronte
  const capTarget = phase === 'A' && settled && capIdx === idx ? 1 : 0
  const fade = reduce ? 0.2 : p.captionFade
  capOp += (capTarget - capOp) * (1 - Math.exp(-(4 / fade) * dt))
  if (capEl.value) {
    capEl.value.style.opacity = capOp.toFixed(3)
    capEl.value.style.transform = reduce ? '' : `translateY(${((1 - capOp) * 10).toFixed(2)}px)`
  }

  // sipario nero
  if (blackEl.value && darkness !== lastBlack) {
    lastBlack = darkness
    blackEl.value.style.opacity = darkness.toFixed(3)
  }
  readout.omega = omega
  readout.darkness = darkness
  readout.seen = seenCount
}

// Transizione: nebbia fitta -> si dirada da sola in fogSeconds, poi viene eliminata per sempre
function fogStep(dt, now) {
  if (!fogLayer || fogDone) return
  if (ready) fogT += dt
  const s = smooth((fogT - p.fogDelay) / p.fogSeconds)
  fogLayer.update(dt, now / 1000, s, false)
  if (veil.value) veil.value.style.opacity = String(1 - fogLayer.clear)
  if (fogT - p.fogDelay >= p.fogSeconds && fogLayer.clear > 0.995) {
    fogDone = true
    fogEl.value.style.transition = 'opacity 0.5s linear'
    fogEl.value.style.opacity = '0'
    if (veil.value) veil.value.style.display = 'none'
    setTimeout(() => {
      fogLayer?.dispose()
      fogLayer = null
    }, 600)
    active = true
    sendState()
  }
}

function frame(now) {
  raf = requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now

  if (ready && !ended) logic(dt, now)
  if (!ended) {
    drum?.update(dt)
    if (drumGroup) drumGroup.rotation.y = theta
    scene?.update(dt, now / 1000, 1, props.stopAt ?? 0.5)
  }
  fogStep(dt, now)
  if (!ended && darkness >= 1 && phase === 'B') finish()
}

// --- Costruzione del cilindro davanti alla camera ---
let drumGroup = null // gruppo che ruota (angolo theta)

async function build() {
  await scene.ready
  if (unmounted) return
  const { pos, look } = scene.basePose
  const d = tuning.drum
  const fwd = new THREE.Vector3(look.x - pos.x, 0, look.z - pos.z)
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1)
  fwd.normalize()

  const holder = new THREE.Group() // posizione e orientamento (+Z locale verso la camera)
  holder.position.set(pos.x + fwd.x * d.distance, pos.y + d.lift, pos.z + fwd.z * d.distance)
  holder.rotation.y = Math.atan2(-fwd.x, -fwd.z)

  const model = await loadGlb(tuning.cilindro.url, tuning.cilindro.transform)
  if (unmounted) return
  drumGroup = new THREE.Group()
  if (model) {
    drumGroup.add(model)
  } else {
    drum = createDrum({ radius: d.radius, height: d.height })
    drumGroup.add(drum.group)
  }
  holder.add(drumGroup)

  // luci: ambiente morbida + luce principale dal davanti-alto-sinistra + controluce tenue
  holder.add(new THREE.HemisphereLight(0xfff4e0, 0x4a3b2e, 0.9))
  const key = new THREE.DirectionalLight(0xfff0d8, 2.2)
  key.position.set(-2.5, 3.5, 4)
  holder.add(key)
  holder.add(key.target)
  const rim = new THREE.DirectionalLight(0x9fb8ff, 0.8)
  rim.position.set(3, 2, -3)
  holder.add(rim)
  rim.target.position.set(0, 0, 0)
  holder.add(rim.target)

  scene.scene.add(holder)
  ready = true
}

// --- Debug ---
async function setupPane() {
  const { Pane } = await import('tweakpane')
  if (unmounted) return
  pane = new Pane({ container: paneHost.value, title: 'Debug' })
  const f = pane.addFolder({ title: 'Stadio 2' })
  f.addBinding(p, 'friction', { label: 'Attrito', min: 0.1, max: 4, step: 0.05 })
  f.addBinding(p, 'swipeGain', { label: 'Guadagno swipe', min: 0.5, max: 10, step: 0.1 })
  f.addBinding(p, 'speedThreshold', { label: 'Soglia velocità', min: 1, max: 20, step: 0.5 })
  f.addBinding(p, 'darkRise', { label: 'Vel. scurimento', min: 0.02, max: 2, step: 0.02 })
  f.addBinding(p, 'darkFall', { label: 'Vel. schiarimento', min: 0, max: 1, step: 0.02 })
  f.addBinding(readout, 'omega', { label: 'Velocità', readonly: true, view: 'graph', min: -20, max: 20, interval: 100 })
  f.addBinding(readout, 'darkness', { label: 'Buio', readonly: true, min: 0, max: 1, format: (v) => v.toFixed(2) })
  f.addBinding(readout, 'seen', { label: 'Visti', readonly: true, min: 0, max: 3, format: (v) => String(v) })
  f.addButton({ title: 'Salta alla fase B' }).on('click', () => {
    if (!active || ended || phase === 'B') return
    seen.fill(true)
    seenCount = 3
    props.net.send({ t: 'seen', count: 3 })
    enterPhaseB()
  })
  const ph = f.addFolder({ title: 'Telefono finto' })
  ph.addButton({ title: 'Apri telefono finto' }).on('click', () => window.open(`/c/${props.code}?debug`, '_blank'))
}

onMounted(() => {
  scene = createAulaScene(aulaEl.value, { reduceMotion: reduce, variant: 2, stopFraction: props.stopAt })
  fogLayer = createFogLayer(fogEl.value, fogParams)
  offs = [props.net.on('swipe', onSwipe), props.net.on('drag', onDrag)]
  if (debug) window.addEventListener('keydown', onKey)
  build()
  sendState()
  last = performance.now()
  raf = requestAnimationFrame(frame)
  if (debug) setupPane()
})

onBeforeUnmount(() => {
  unmounted = true
  cancelAnimationFrame(raf)
  offs.forEach((off) => off())
  window.removeEventListener('keydown', onKey)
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
    <!-- dal basso: aula 3D, velo, nebbia, didascalia, buio, QR, debug -->
    <div ref="aulaEl" class="layer"></div>
    <div ref="veil" class="layer veil"></div>
    <div ref="fogEl" class="layer"></div>

    <div class="bottom">
      <div ref="capEl" class="caption" aria-live="polite">
        <p>{{ captionText }}</p>
      </div>
    </div>

    <div ref="blackEl" class="layer black"></div>

    <PairCard v-if="!peer && !skipPairing && !finita":code="code" :ever-paired="everPaired" />

    <div v-if="debug" ref="paneHost" class="pane"></div>
  </div>
</template>

<style scoped>
.stadio {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #c8d1db; /* colore della nebbia: coincide con la fine dello stadio 1 */
}
.layer {
  position: absolute;
  inset: 0;
}
.veil {
  background: rgb(200, 209, 219);
  opacity: 1;
  pointer-events: none;
}
.black {
  background: #000;
  opacity: 0;
  pointer-events: none;
}
.bottom {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  justify-content: center;
  padding: 0 24px clamp(24px, 6vh, 64px);
  pointer-events: none;
}
.caption {
  position: relative;
  max-width: 38rem;
  opacity: 0;
  text-align: center;
  will-change: opacity, transform;
}
.caption::before {
  content: '';
  position: absolute;
  inset: -3rem -5rem;
  z-index: -1;
  background: radial-gradient(ellipse at center, rgba(14, 10, 7, 0.62) 0%, rgba(14, 10, 7, 0.4) 45%, rgba(14, 10, 7, 0) 72%);
}
.caption p {
  margin: 0;
  font-family: Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', serif;
  font-size: clamp(1.15rem, 2.1vw, 1.7rem);
  line-height: 1.6;
  letter-spacing: 0.01em;
  color: #f7f0e4;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7), 0 0 24px rgba(0, 0, 0, 0.55);
}
.pane {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 8px;
  width: min(300px, calc(100vw - 16px));
}
</style>

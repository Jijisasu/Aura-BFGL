<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as THREE from 'three'
import { buildSuora } from '../aula/suora.js'
import { loadGlb } from '../aula/loadRoom.js'
import { disposeObject } from '../aula/scene.js'
import { suore, tuning } from '../content/stadio3.js'
import { wrapAngle } from '../orientation.js'

// Stadio 3 (display): le suore. Continua nella stessa scena della terza stanza (notte): nessun ricaricamento.
// Questo componente non ha un suo ciclo di rendering: si aggancia al frame di Stadio2 con scene.onFrame().
//   - la camera resta ferma: cambia solo l'orientamento (yaw illimitato, pitch +-60 gradi), guidato dai messaggi
//     {t:'look', yaw, pitch} del telefono (radianti, relativi alla vista iniziale; yaw positivo = a sinistra,
//     pitch positivo = in su), con smorzamento. In ?debug anche il mouse (tasto premuto e trascinamento).
//   - torcia: SpotLight attaccata alla camera. Una suora e' rivelata se resta nel fascio per revealSeconds.
//   - rivelata: bagliore caldo e didascalia accanto a lei (macchina da scrivere).
const props = defineProps({ net: Object, scene: Object, pane: Object })

const debug = new URLSearchParams(location.search).has('debug')
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const rootEl = ref(null)
const capEl = ref(null)
const capTextEl = ref(null)
const vigEl = ref(null)
const peer = props.net.peer

// parametri modificabili dal pannello debug (copia dei valori di default)
const p = { ...tuning, flashlight: { ...tuning.flashlight } }
const readout = { found: 0 }

const { camera, scene: threeScene } = props.scene
const TWO_PI = Math.PI * 2
const rad = (d) => (d * Math.PI) / 180
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

// orientamento di base = direzione iniziale della camera nella terza stanza
const baseDir = new THREE.Vector3().subVectors(props.scene.basePose.look, props.scene.basePose.pos)
const baseYaw = Math.atan2(-baseDir.x, -baseDir.z)
const basePitch = Math.asin(clamp(baseDir.y / (baseDir.length() || 1), -1, 1))
let yaw = 0
let pitch = 0
let tYaw = 0
let tPitch = 0

// --- torcia ---
const spot = new THREE.SpotLight(p.flashlight.color, p.flashlight.intensity, p.flashlight.distance, rad(p.beamAngleDeg), p.flashlight.penumbra, p.flashlight.decay)
spot.position.set(0, 0, 0)
spot.target.position.set(0, 0, -1)
camera.add(spot, spot.target)
threeScene.add(camera) // la camera deve stare nella scena perche' la sua luce figlia funzioni
let lastVigKey = ''

// --- suore ---
const nuns = suore.map((def) => {
  const feet = new THREE.Vector3(...def.position)
  const built = buildSuora(p.nun.color)
  const holder = new THREE.Group()
  holder.position.copy(feet)
  holder.add(built.group)
  // si volta verso la camera (+Z locale)
  const cp = props.scene.basePose.pos
  holder.rotation.y = Math.atan2(cp.x - feet.x, cp.z - feet.z)
  threeScene.add(holder)
  return {
    def,
    holder,
    inner: built.group,
    mats: built.materials,
    aim: feet.clone().add(new THREE.Vector3(0, p.nun.height * 0.65, 0)),
    head: feet.clone().add(new THREE.Vector3(0, p.nun.headHeight + 0.18, 0)),
    focus: 0,
    inBeam: false,
    revealed: false,
    glow: 0,
  }
})

// modello opzionale /models/suora.glb (o uno per suora): se valido sostituisce il segnaposto
const modelCache = new Map()
function getModel(url, transform) {
  if (!modelCache.has(url)) modelCache.set(url, loadGlb(url, transform))
  return modelCache.get(url)
}
async function loadModels() {
  await Promise.all(
    nuns.map(async (n) => {
      const url = n.def.model || p.model.url
      if (!url) return
      const root = await getModel(url, n.def.model ? undefined : p.model.transform)
      if (!root || unmounted) return
      const c = root.clone(true)
      const mats = []
      c.traverse((o) => {
        if (!o.isMesh) return
        const list = Array.isArray(o.material) ? o.material : [o.material]
        const cloned = list.map((m) => {
          const k = m.clone()
          if (k.emissive) {
            k.emissive.set(p.glowColor)
            k.emissiveIntensity = n.glow * p.glowIntensity
            mats.push(k)
          }
          return k
        })
        o.material = Array.isArray(o.material) ? cloned : cloned[0]
      })
      n.holder.remove(n.inner)
      disposeObject(n.inner)
      n.inner = c
      n.mats = mats
      n.holder.add(c)
    })
  )
}
let unmounted = false

// --- stato ---
let found = 0
function sendState() {
  const net = props.net
  net.send({ t: 'phase', phase: found >= nuns.length ? 'fine-stadio3' : 'stadio3' })
  net.send({ t: 'hint', text: found >= nuns.length ? 'Le hai trovate tutte' : 'Illumina le suore' })
  net.send({ t: 'found', count: found })
}
const stopPeer = watch(peer, (v) => v && sendState())

function reveal(n) {
  if (n.revealed) return
  n.revealed = true
  n.focus = p.revealSeconds
  found = nuns.filter((x) => x.revealed).length
  readout.found = found
  const i = nuns.indexOf(n)
  if (!cap || cap.state !== 'type') startCaption(i)
  else queue.push(i)
  props.net.send({ t: 'found', count: found })
  if (found >= nuns.length) {
    props.net.send({ t: 'phase', phase: 'fine-stadio3' })
    props.net.send({ t: 'hint', text: 'Le hai trovate tutte' })
    props.net.send({ t: 'vibrate', pattern: [120, 60, 120, 60, 300] })
  }
}

// --- didascalie ---
let cap = null // { i, text, chars, state: 'type' | 'hold' | 'fade', holdT, op, shown }
const queue = []
function startCaption(i) {
  cap = { i, text: nuns[i].def.caption || '', chars: 0, state: 'type', holdT: 0, op: 0, shown: -1 }
}

const tmpV = new THREE.Vector3()
const camPos = new THREE.Vector3()
const fwd = new THREE.Vector3()

function captionStep(dt) {
  if (!cap && queue.length) startCaption(queue.shift())
  const el = capEl.value
  if (!cap) {
    if (el) el.style.opacity = '0'
    return
  }
  const n = nuns[cap.i]
  if (cap.state === 'type') {
    cap.chars += p.typeSpeed * dt
    if (cap.chars >= cap.text.length) {
      cap.chars = cap.text.length
      cap.state = 'hold'
      cap.holdT = 0
    }
  } else if (cap.state === 'hold') {
    cap.holdT += dt
    // dopo la pausa sfuma, ma se il fascio e' ancora su di lei resta (a meno che ne aspetti un'altra)
    if (cap.holdT >= p.captionHold && (queue.length || !n.inBeam)) cap.state = 'fade'
  } else if (n.inBeam && !queue.length) {
    cap.state = 'hold'
    cap.holdT = 0
  }
  const fading = cap.state === 'fade'
  cap.op = clamp(cap.op + (fading ? -dt / Math.max(0.05, p.captionFade) : dt / 0.3), 0, 1)
  if (fading && cap.op <= 0) {
    cap = null
    if (el) el.style.opacity = '0'
    return
  }
  if (!el) return

  // testo
  const shown = Math.floor(cap.chars)
  if (shown !== cap.shown && capTextEl.value) {
    cap.shown = shown
    capTextEl.value.textContent = '«' + cap.text.slice(0, shown) + (shown >= cap.text.length ? '»' : '')
  }

  // posizione: accanto alla testa della suora (proiettata sullo schermo), tenuta dentro lo schermo
  tmpV.copy(n.head).applyMatrix4(camera.matrixWorldInverse)
  if (tmpV.z > -0.1) {
    el.style.opacity = '0' // dietro la camera
    return
  }
  tmpV.copy(n.head).project(camera)
  const W = window.innerWidth
  const H = window.innerHeight
  const w = Math.min(384, W * 0.7)
  const h = el.offsetHeight
  const m = 16
  const sx = (tmpV.x * 0.5 + 0.5) * W
  const sy = (-tmpV.y * 0.5 + 0.5) * H
  let left = sx + 34
  if (left + w > W - m) left = sx - 34 - w
  left = clamp(left, m, Math.max(m, W - w - m))
  const top = clamp(sy - 18, m, Math.max(m, H - h - m))
  el.style.width = w + 'px'
  el.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`
  el.style.opacity = cap.op.toFixed(3)
}

// --- frame (chiamato da Stadio2 dopo la posa della camera, prima del rendering) ---
function frame(dt) {
  dt = Math.min(dt, 0.1)
  // orientamento: smorzamento, yaw per la via piu' breve
  const k = 1 - Math.exp(-p.damp * dt)
  yaw += wrapAngle(tYaw - yaw) * k
  pitch += (tPitch - pitch) * k
  camera.rotation.set(basePitch + pitch, baseYaw + yaw, 0, 'YXZ')
  camera.updateMatrixWorld(true)
  camera.getWorldDirection(fwd)
  camera.getWorldPosition(camPos)

  // torcia (parametri live dal pannello)
  const fl = p.flashlight
  spot.angle = rad(p.beamAngleDeg)
  spot.intensity = fl.intensity
  spot.penumbra = fl.penumbra
  spot.decay = fl.decay
  spot.distance = fl.distance
  updateVignette()

  // rivelazione e bagliore
  const beam = rad(p.beamAngleDeg)
  for (const n of nuns) {
    tmpV.copy(n.aim).sub(camPos)
    const dist = tmpV.length()
    n.inBeam = dist < p.maxDistance && dist > 0.01 && Math.acos(clamp(fwd.dot(tmpV) / dist, -1, 1)) < beam
    if (!n.revealed) {
      n.focus = n.inBeam ? n.focus + dt : Math.max(0, n.focus - dt * p.focusDecay)
      if (n.focus >= p.revealSeconds) reveal(n)
    }
    const target = n.revealed ? (n.inBeam ? p.glowLit : p.glowRest) : 0
    const step = dt / Math.max(0.05, p.glowFade)
    n.glow += clamp(target - n.glow, -step, step)
    for (const mt of n.mats) {
      mt.emissive.set(p.glowColor)
      mt.emissiveIntensity = n.glow * p.glowIntensity
    }
  }
  captionStep(dt)
}
const offFrame = props.scene.onFrame(frame)

// vignettatura al centro: il raggio chiaro corrisponde all'ampiezza del fascio
function updateVignette() {
  const el = vigEl.value
  if (!el) return
  const H = window.innerHeight
  const r = (Math.tan(rad(p.beamAngleDeg)) / Math.tan(rad(camera.fov / 2))) * (H / 2)
  const key = r.toFixed(0) + '|' + p.vignette.toFixed(2)
  if (key === lastVigKey) return
  lastVigKey = key
  el.style.background = `radial-gradient(circle at 50% 50%, rgba(255,226,184,${(0.05 * p.vignette).toFixed(3)}) 0, rgba(255,226,184,0) ${(r * 0.9).toFixed(0)}px, rgba(0,0,6,${(0.55 * p.vignette).toFixed(3)}) ${(r * 3).toFixed(0)}px, rgba(0,0,6,${(0.8 * p.vignette).toFixed(3)}) 100%)`
}

// --- input ---
function onLook(m) {
  const y = Number(m.yaw)
  const pt = Number(m.pitch)
  if (!Number.isFinite(y) || !Number.isFinite(pt)) return
  const lim = rad(p.pitchLimitDeg)
  // yaw: porto vicino al valore corrente (via piu' breve), cosi' il passaggio da +pi a -pi non fa il giro lungo
  tYaw = tYaw + wrapAngle(y * p.gyroSensitivity - tYaw)
  tPitch = clamp(pt * p.gyroSensitivity, -lim, lim)
}

// debug: mouse con il tasto premuto
let dragging = false
function onMouseDown(e) {
  if (e.button !== 0 || e.target.closest?.('.tp-rotv')) return
  dragging = true
}
function onMouseMove(e) {
  if (!dragging) return
  const lim = rad(p.pitchLimitDeg)
  tYaw -= e.movementX * p.debugDragSensitivity * p.gyroSensitivity
  tPitch = clamp(tPitch - e.movementY * p.debugDragSensitivity * p.gyroSensitivity, -lim, lim)
}
function onMouseUp() {
  dragging = false
}

// --- pannello debug ---
let folder = null
watch(
  () => props.pane,
  (pn) => {
    if (!pn || folder) return
    folder = pn.addFolder({ title: 'Stadio 3' })
    folder.addBinding(p, 'gyroSensitivity', { label: 'Sensibilità', min: 0.2, max: 3, step: 0.05 })
    folder.addBinding(p, 'beamAngleDeg', { label: 'Angolo fascio (°)', min: 5, max: 40, step: 0.5 })
    folder.addBinding(p.flashlight, 'intensity', { label: 'Intensità torcia', min: 0, max: 200, step: 1 })
    folder.addBinding(p, 'revealSeconds', { label: 'Tempo rivelazione (s)', min: 0.2, max: 6, step: 0.1 })
    folder.addBinding(readout, 'found', { label: 'Trovate', readonly: true, min: 0, max: 3, format: (v) => String(v) })
    folder.addButton({ title: 'Rivela tutte' }).on('click', () => nuns.forEach(reveal))
  },
  { immediate: true }
)

onMounted(() => {
  sendState()
  loadModels()
  if (debug) {
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
  }
  updateVignette()
})
const offLook = props.net.on('look', onLook)

onBeforeUnmount(() => {
  unmounted = true
  stopPeer()
  offFrame()
  offLook()
  window.removeEventListener('mousedown', onMouseDown)
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
  try {
    folder?.dispose()
  } catch {}
  camera.remove(spot, spot.target)
  spot.dispose?.()
  threeScene.remove(camera)
  for (const n of nuns) {
    threeScene.remove(n.holder)
    disposeObject(n.holder)
  }
})
</script>

<template>
  <div ref="rootEl" class="s3">
    <div ref="vigEl" class="beam"></div>
    <div ref="capEl" class="cap" aria-live="polite"><p ref="capTextEl"></p></div>
  </div>
</template>

<style scoped>
.s3 {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.beam {
  position: absolute;
  inset: 0;
}
.cap {
  position: absolute;
  left: 0;
  top: 0;
  opacity: 0;
  padding: 0.7rem 1rem;
  background: rgba(8, 6, 10, 0.55);
  border-radius: 0.6rem;
  box-shadow: 0 0 28px 10px rgba(8, 6, 10, 0.45);
  will-change: transform, opacity;
}
.cap p {
  margin: 0;
  font-family: Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', serif;
  font-style: italic;
  font-size: clamp(1rem, 1.7vw, 1.35rem);
  line-height: 1.5;
  letter-spacing: 0.01em;
  color: #f7f0e4;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}
</style>

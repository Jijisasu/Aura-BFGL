<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as THREE from 'three'
import { buildSuora } from '../aula/suora.js'
import { loadGlb } from '../aula/loadRoom.js'
import { disposeObject } from '../aula/scene.js'
import { buildSantaChiara } from '../aula/santaChiara.js'
import { suore, tuning, santaChiara, chiusura } from '../content/stadio3.js'
import { wrapAngle } from '../orientation.js'
import { aulaConfig } from '../aula/config.js'

// Stadio 3 (display): le suore e Santa Chiara. Continua nella stessa scena della terza stanza (notte): nessun ricaricamento.
// Questo componente non ha un suo ciclo di rendering: si aggancia al frame di Stadio2 con scene.onFrame().
//   - SGUARDO: orientamento guidato dai messaggi {t:'look', yaw, pitch} del telefono (radianti, relativi a un
//     riferimento del telefono; yaw positivo = a sinistra, pitch positivo = in su), con smorzamento. {t:'recenter'}:
//     il telefono ha preso la posizione attuale come "avanti" e la vista torna con dolcezza (tuning.recenterSeconds)
//     a guardare il palco (-Z), pitch 0. In ?debug anche il mouse (tasto premuto e trascinamento).
//   - CAMMINATA: {t:'move', x, y} (-1..1; x = destra, y = avanti) rispetto alla direzione della vista proiettata
//     sul piano XZ. Velocita' con smorzamento, posizione limitata a variants[3].walk, quota dell'occhio fissa. Senza
//     messaggi per moveStaleMs ci si ferma. In ?debug anche W/A/S/D.
//   - TORCIA: SpotLight attaccata alla camera. Una suora e' rivelata se resta nel fascio per revealSeconds
//     (bagliore caldo + didascalia con macchina da scrivere). Si possono trovare in qualunque momento.
//   - SANTA CHIARA: sempre in scena, con bagliore tenue (idleLevel). Quando il giocatore entra a speakDistance metri
//     (orizzontali) bagliore e luce salgono a pieno (intensifySeconds), compare la didascalia (una sola volta) e il
//     telefono riceve phase 'santa-chiara', hint e vibrazione. Poi non succede altro.
//   - CHIUSURA (fase 5): quando la didascalia di Santa Chiara e' tutta scritta e passano chiusura.closeDelay secondi
//     (o dal pulsante debug) emette 'chiusura': Stadio2 fa la risalita luminosa e DisplayView resetta tutto.
const props = defineProps({ net: Object, scene: Object, pane: Object })
const emit = defineEmits(['chiusura'])

const debug = new URLSearchParams(location.search).has('debug')
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const rootEl = ref(null)
const capEl = ref(null)
const capTextEl = ref(null)
const scEl = ref(null)
const scTextEl = ref(null)
const vigEl = ref(null)
const peer = props.net.peer

// parametri modificabili dal pannello debug (copia dei valori di default)
const p = { ...tuning, flashlight: { ...tuning.flashlight } }
const sp = { speakDistance: santaChiara.speakDistance }
const readout = { found: 0, pos: '' }

const { camera, scene: threeScene } = props.scene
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
let recoverT = 0 // > 0: ricentro in corso (s rimasti)

// --- camminata ---
const walkBox = (() => {
  const k = props.scene.kind === 'model' ? 'model' : 'placeholder'
  return aulaConfig.variants?.[3]?.walk?.[k] || { minX: -8, maxX: 8, minZ: -10, maxZ: 10 }
})()
const startPos = props.scene.basePose.pos
let px = clamp(startPos.x, walkBox.minX, walkBox.maxX)
let pz = clamp(startPos.z, walkBox.minZ, walkBox.maxZ)
let vx = 0
let vz = 0
let stickX = 0
let stickY = 0
let lastMoveAt = -1e9
const keys = { w: false, a: false, s: false, d: false }
let bobPhase = 0
let bobAmp = 0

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

// --- Santa Chiara (4a figura, sempre visibile, non rivelabile con la torcia) ---
const sc = (() => {
  const d = santaChiara
  const feet = new THREE.Vector3(...d.position)
  const built = buildSantaChiara(d)
  const holder = new THREE.Group()
  holder.position.copy(feet)
  holder.add(built.group, built.halo, built.light)
  const cp = props.scene.basePose.pos
  holder.rotation.y = Math.atan2(cp.x - feet.x, cp.z - feet.z)
  threeScene.add(holder)
  return {
    holder,
    inner: built.group,
    mats: built.materials,
    haloMat: built.haloMat,
    light: built.light,
    glow: d.idleLevel,
    feet,
  }
})()

// modello opzionale /models/suora.glb (o uno per suora): se valido sostituisce il segnaposto
const modelCache = new Map()
function getModel(url, transform) {
  if (!modelCache.has(url)) modelCache.set(url, loadGlb(url, transform))
  return modelCache.get(url)
}
function cloneModel(root, glowColor) {
  const c = root.clone(true)
  const mats = []
  c.traverse((o) => {
    if (!o.isMesh) return
    const list = Array.isArray(o.material) ? o.material : [o.material]
    const cloned = list.map((m) => {
      const k = m.clone()
      if (k.emissive) {
        k.emissive.set(glowColor)
        k.emissiveIntensity = 0
        mats.push(k)
      }
      return k
    })
    o.material = Array.isArray(o.material) ? cloned : cloned[0]
  })
  return { c, mats }
}
async function loadScModel() {
  const root = await getModel(santaChiara.model.url, santaChiara.model.transform)
  if (!root || unmounted) return
  const { c, mats } = cloneModel(root, santaChiara.glowColor)
  sc.holder.remove(sc.inner)
  disposeObject(sc.inner)
  sc.inner = c
  sc.mats = mats
  sc.holder.add(c)
}
async function loadModels() {
  loadScModel()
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
let scReached = false // Santa Chiara ha parlato (una volta sola)
let scT = 0 // secondi dall'inizio dell'intensificazione
let scCap = null // { chars, op, shown }
let scDoneT = 0 // secondi da quando la sua didascalia e' tutta scritta
let closing = false
function requestClose() {
  if (closing) return
  closing = true
  emit('chiusura')
}
function sendState() {
  const net = props.net
  if (closing) return // dalla chiusura in poi la fase la gestisce Stadio2 ('fine')
  net.send({ t: 'phase', phase: scReached ? 'santa-chiara' : 'stadio3' })
  net.send({ t: 'hint', text: scReached ? 'Guarda lo schermo' : 'Illumina le suore e raggiungi Santa Chiara' })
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
}

// --- didascalie delle suore ---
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
const easeIO = (x) => -(Math.cos(Math.PI * clamp(x, 0, 1)) - 1) / 2

// camminata: input (stick + tastiera debug), smorzamento, limiti, ondeggiamento del passo
function walkStep(dt, yawView) {
  let ix = stickX
  let iy = stickY
  if (performance.now() - lastMoveAt > p.moveStaleMs) ix = iy = 0 // messaggi mancanti (telefono perso): ci si ferma
  if (debug) {
    ix += (keys.d ? 1 : 0) - (keys.a ? 1 : 0)
    iy += (keys.w ? 1 : 0) - (keys.s ? 1 : 0)
  }
  const len = Math.hypot(ix, iy)
  if (len > 1) {
    ix /= len
    iy /= len
  }
  // avanti = direzione della vista proiettata su XZ; destra = avanti ruotato di 90 gradi in senso orario dall'alto
  const fx = -Math.sin(yawView)
  const fz = -Math.cos(yawView)
  const rx = Math.cos(yawView)
  const rz = -Math.sin(yawView)
  const tx = (fx * iy + rx * ix) * p.walkSpeed
  const tz = (fz * iy + rz * ix) * p.walkSpeed
  const k = 1 - Math.exp(-p.walkDamp * dt)
  vx += (tx - vx) * k
  vz += (tz - vz) * k
  px += vx * dt
  pz += vz * dt
  if (px < walkBox.minX || px > walkBox.maxX) {
    px = clamp(px, walkBox.minX, walkBox.maxX)
    vx = 0
  }
  if (pz < walkBox.minZ || pz > walkBox.maxZ) {
    pz = clamp(pz, walkBox.minZ, walkBox.maxZ)
    vz = 0
  }
  const speed = Math.hypot(vx, vz)
  const norm = clamp(speed / Math.max(0.1, p.walkSpeed), 0, 1)
  bobAmp += (norm - bobAmp) * (1 - Math.exp(-8 * dt))
  bobPhase += norm * p.bobFreq * Math.PI * 2 * dt
  readout.pos = `x ${px.toFixed(1)}  z ${pz.toFixed(1)}`
}

function frame(dt) {
  dt = Math.min(dt, 0.1)

  // orientamento: smorzamento, yaw per la via piu' breve. Dopo un ricentro parte lento e poi accelera (~recenterSeconds)
  let damp = p.damp
  if (recoverT > 0) {
    recoverT = Math.max(0, recoverT - dt)
    const u = 1 - recoverT / Math.max(0.05, p.recenterSeconds)
    damp = 3.5 + (p.damp - 3.5) * easeIO(u)
  }
  const kk = 1 - Math.exp(-damp * dt)
  yaw += wrapAngle(tYaw - yaw) * kk
  pitch += (tPitch - pitch) * kk

  walkStep(dt, baseYaw + yaw)

  // la posa (con il dondolio) la imposta scene.update: qui si sposta sul piano XZ; quota fissa (+ ondeggiamento)
  camera.position.x += px - startPos.x
  camera.position.z += pz - startPos.z
  if (!reduce) camera.position.y += Math.sin(bobPhase) * p.bobAmount * bobAmp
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
  santaChiaraStep(dt)
}

// Santa Chiara: bagliore tenue (idleLevel); entro speakDistance sale a 1 in intensifySeconds e parla (una volta sola)
function triggerSanta() {
  scReached = true
  scT = 0
  const net = props.net
  net.send({ t: 'hint', text: 'Guarda lo schermo' })
  net.send({ t: 'vibrate', pattern: [80, 40, 80] })
  net.send({ t: 'phase', phase: 'santa-chiara' })
}

function santaChiaraStep(dt) {
  const d = santaChiara
  if (!scReached && Math.hypot(px - sc.feet.x, pz - sc.feet.z) <= sp.speakDistance) triggerSanta()
  if (scReached) scT += dt
  const idle = d.idleLevel
  sc.glow = scReached ? idle + (1 - idle) * easeIO(scT / Math.max(0.05, d.intensifySeconds)) : idle
  for (const mt of sc.mats) {
    mt.emissive.set(d.glowColor)
    mt.emissiveIntensity = sc.glow * d.glowIntensity
  }
  sc.haloMat.opacity = sc.glow
  sc.light.intensity = sc.glow * d.lightIntensity
  const el = scEl.value
  if (!el) return
  if (!scReached || scT < p.arrivalDelay) {
    el.style.opacity = '0'
    return
  }
  if (!scCap) scCap = { chars: 0, op: 0, shown: -1 }
  scCap.chars = Math.min(d.caption.length, scCap.chars + p.typeSpeed * dt)
  if (scCap.chars >= d.caption.length) {
    scDoneT += dt
    if (scDoneT >= chiusura.closeDelay) requestClose()
  }
  scCap.op = clamp(scCap.op + dt / 0.6, 0, 1)
  const shown = Math.floor(scCap.chars)
  if (shown !== scCap.shown && scTextEl.value) {
    scCap.shown = shown
    scTextEl.value.textContent = '«' + d.caption.slice(0, shown) + (shown >= d.caption.length ? '»' : '')
  }
  // centrata sotto di lei (ai piedi, proiettati sullo schermo), tenuta dentro lo schermo; nascosta se e' dietro la camera
  tmpV.copy(sc.feet).applyMatrix4(camera.matrixWorldInverse)
  if (tmpV.z > -0.1) {
    el.style.opacity = '0'
    return
  }
  tmpV.copy(sc.feet).project(camera)
  const W = window.innerWidth
  const H = window.innerHeight
  const w = Math.min(640, W * 0.8)
  const h = el.offsetHeight
  const m = 16
  const sx = (tmpV.x * 0.5 + 0.5) * W
  const sy = (-tmpV.y * 0.5 + 0.5) * H
  const left = clamp(sx - w / 2, m, Math.max(m, W - w - m))
  const top = clamp(sy + 22, m, Math.max(m, H - h - m))
  el.style.width = w + 'px'
  el.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`
  el.style.opacity = scCap.op.toFixed(3)
}
const offFrame = props.scene.onFrame(frame)

// vignettatura al centro: il raggio chiaro corrisponde all'ampiezza del fascio
function updateVignette() {
  const el = vigEl.value
  if (!el) return
  const H = window.innerHeight
  const r = (Math.tan(rad(p.beamAngleDeg)) / Math.tan(rad(camera.fov / 2))) * (H / 2)
  const vg = p.vignette
  const key = r.toFixed(0) + '|' + vg.toFixed(2)
  if (key === lastVigKey) return
  lastVigKey = key
  el.style.background = `radial-gradient(circle at 50% 50%, rgba(255,226,184,${(0.05 * vg).toFixed(3)}) 0, rgba(255,226,184,0) ${(r * 0.9).toFixed(0)}px, rgba(0,0,6,${(0.55 * vg).toFixed(3)}) ${(r * 3).toFixed(0)}px, rgba(0,0,6,${(0.8 * vg).toFixed(3)}) 100%)`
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

// il telefono ha preso la sua posizione attuale come "avanti": la vista torna dolcemente verso il palco (yaw 0, pitch 0)
// senza salti (l'orientamento visibile insegue il bersaglio con smorzamento lento all'inizio)
function onRecenter() {
  tYaw = yaw + wrapAngle(0 - yaw)
  tPitch = 0
  recoverT = p.recenterSeconds
}

function onMove(m) {
  const x = Number(m.x)
  const y = Number(m.y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return
  stickX = clamp(x, -1, 1)
  stickY = clamp(y, -1, 1)
  lastMoveAt = performance.now()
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
function keyTarget(e) {
  const t = e.target
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}
function onKey(e, down) {
  if (keyTarget(e)) return
  const k = e.key.toLowerCase()
  if (k in keys) keys[k] = down
}
const onKeyDown = (e) => onKey(e, true)
const onKeyUp = (e) => onKey(e, false)
function onBlur() {
  for (const k in keys) keys[k] = false
}

// debug: mi metto a ~75% di speakDistance da Santa Chiara (sul corridoio centrale, dentro i limiti)
function teleportToSanta() {
  px = clamp(sc.feet.x, walkBox.minX, walkBox.maxX)
  pz = clamp(sc.feet.z + Math.max(2.5, sp.speakDistance * 0.75), walkBox.minZ, walkBox.maxZ)
  vx = vz = 0
}

// --- pannello debug ---
let folder = null
watch(
  () => props.pane,
  (pn) => {
    if (!pn || folder) return
    folder = pn.addFolder({ title: 'Stadio 3' })
    folder.addBinding(p, 'walkSpeed', { label: 'Velocità camminata (m/s)', min: 0.5, max: 6, step: 0.1 })
    folder.addBinding(sp, 'speakDistance', { label: 'Distanza parlata S. Chiara (m)', min: 1, max: 12, step: 0.5 })
    folder.addBinding(p, 'gyroSensitivity', { label: 'Sensibilità', min: 0.2, max: 3, step: 0.05 })
    folder.addBinding(p, 'beamAngleDeg', { label: 'Angolo fascio (°)', min: 5, max: 40, step: 0.5 })
    folder.addBinding(p.flashlight, 'intensity', { label: 'Intensità torcia', min: 0, max: 200, step: 1 })
    folder.addBinding(p, 'revealSeconds', { label: 'Tempo rivelazione (s)', min: 0.2, max: 6, step: 0.1 })
    folder.addBinding(readout, 'found', { label: 'Trovate', readonly: true, min: 0, max: 3, format: (v) => String(v) })
    folder.addBinding(readout, 'pos', { label: 'Posizione', readonly: true })
    folder.addButton({ title: 'Rivela tutte' }).on('click', () => nuns.forEach(reveal))
    folder.addButton({ title: 'Teletrasporta davanti a Santa Chiara' }).on('click', teleportToSanta)
    folder.addButton({ title: 'Vai alla chiusura' }).on('click', requestClose)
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
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
  }
  updateVignette()
})
const offLook = props.net.on('look', onLook)
const offRecenter = props.net.on('recenter', onRecenter)
const offMove = props.net.on('move', onMove)

onBeforeUnmount(() => {
  unmounted = true
  stopPeer()
  offFrame()
  offLook()
  offRecenter()
  offMove()
  window.removeEventListener('mousedown', onMouseDown)
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', onBlur)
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
  threeScene.remove(sc.holder)
  disposeObject(sc.holder)
  sc.light.dispose?.()
})
</script>

<template>
  <div ref="rootEl" class="s3">
    <div ref="vigEl" class="beam"></div>
    <div ref="capEl" class="cap" aria-live="polite"><p ref="capTextEl"></p></div>
    <div ref="scEl" class="cap sc" aria-live="polite"><p ref="scTextEl"></p></div>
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
.cap.sc p {
  font-size: clamp(1.25rem, 2.1vw, 1.7rem);
  text-align: center;
}
.cap p {
  margin: 0;
  font-family: var(--font-serif);
  font-size: clamp(1rem, 1.7vw, 1.35rem);
  line-height: 1.5;
  letter-spacing: 0.01em;
  color: #f7f0e4;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}
</style>

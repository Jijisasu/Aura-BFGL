<script setup>
import { onMounted, onBeforeUnmount, ref, reactive, watch } from 'vue'
import * as THREE from 'three'
import { buildSuora } from '../aula/suora.js'
import { loadGlb } from '../aula/loadRoom.js'
import { disposeObject } from '../aula/scene.js'
import { buildSantaChiara } from '../aula/santaChiara.js'
import { suore, suorePlaceholder, tuning, santaChiara, chiusura, popupSuore, popupTuning, fraseTelefono } from '../content/stadio3.js'
import { beamUniforms, setBeam, createBeamCone } from '../aula/pointsReveal.js'
import { wrapAngle } from '../orientation.js'
import { aulaConfig } from '../aula/config.js'
import { vociById } from '../content/voci.js'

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
//     (bagliore caldo; le suore sono mute, resta il contatore delle trovate). Si possono trovare in qualunque momento.
//   - POPUP: appena una suora e' rivelata compare vicino a lei (posizione proiettata sullo schermo, tenuta dentro i bordi, la
//     segue mentre e' visibile) un riquadro con nome piccolo e testo che si scrive lettera per lettera (popupSuore in
//     content/stadio3.js, testi segnaposto). Sfuma dopo `hold` secondi di testo completo o se la suora esce dal fascio. Il
//     popup RICOMPARE ogni volta che la suora rientra nel fascio (dopo `reenterDwell` s) e il testo si riscrive. Il testo e'
//     legato alla suora: assegnato in ordine di scoperta (alla 5a suora riparte dal 1o). Un testo iniziato si scrive sempre
//     fino in fondo; col pulsante "Salta" del telefono si completa subito. Santa Chiara non ne ha.
//   - VOCI: all'inizio suona 'livello3'; quando si raggiunge Santa Chiara suona 'santa-chiara' (sottotitoli col suo nome,
//     mostrati dal componente Subtitles in DisplayView).
//   - SANTA CHIARA: sempre in scena, con bagliore tenue (idleLevel). Quando il giocatore entra a speakDistance metri
//     (orizzontali) bagliore e luce salgono a pieno (intensifySeconds, con un lieve respiro mentre parla), parte la sua voce
//     (una sola volta) e il telefono riceve phase 'santa-chiara', hint e vibrazione.
//   - CHIUSURA (fase 5): quando la sua clip e' finita e passano chiusura.closeDelay secondi (o dal pulsante debug)
//     emette 'chiusura': Stadio2 fa la risalita luminosa (con la voce 'chiusura') e DisplayView resetta tutto.
const props = defineProps({ net: Object, voice: Object, scene: Object, pane: Object })
const emit = defineEmits(['chiusura', 'musica'])

const debug = new URLSearchParams(location.search).has('debug')
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const rootEl = ref(null)
const vigEl = ref(null)
const peer = props.net.peer

// parametri modificabili dal pannello debug (copia dei valori di default)
const p = { ...tuning, flashlight: { ...tuning.flashlight }, beam: { ...tuning.beam }, ghost: { ...tuning.ghost }, santa: { ...tuning.santa } }
const sp = { speakDistance: santaChiara.speakDistance }
const readout = { found: 0, pos: '' }

const { camera, scene: threeScene } = props.scene
// modelli FINALI (punti): lanterna a shader, fantasmi in aula_L3_ghosts.glb. Altrimenti segnaposto con SpotLight
const FINAL = !!props.scene.room?.final
const ex = props.scene.room?.extras || {}
const l3cfg = aulaConfig.finali.l3
const pt = { base: l3cfg.base, size: l3cfg.size, ghostSize: l3cfg.ghost.size, santaSize: l3cfg.santa.size }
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
let yawVel = 0 // velocita' dello smorzamento critico (rad/s)
let pitchVel = 0
let recoverT = 0 // > 0: ricentro in corso (s rimasti)

// --- camminata ---
const walkBox = (() => {
  const k = props.scene.kind === 'model' ? 'model' : 'placeholder'
  return aulaConfig.variants?.[3]?.walk?.[k] || { minX: -8, maxX: 8, minZ: -10, maxZ: 10 }
})()
const eyeTable = walkBox.eye || null
// quota dell'occhio lungo la navata (interpolazione lineare tra i punti [z, y] di config.variants[3].walk.model.eye)
function eyeAt(z, fallback) {
  if (!eyeTable) return fallback
  if (z <= eyeTable[0][0]) return eyeTable[0][1]
  for (let i = 1; i < eyeTable.length; i++) {
    if (z <= eyeTable[i][0]) {
      const [z0, y0] = eyeTable[i - 1]
      const [z1, y1] = eyeTable[i]
      return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0)
    }
  }
  return eyeTable[eyeTable.length - 1][1]
}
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
if (!FINAL) camera.add(spot, spot.target)
threeScene.add(camera) // la camera deve stare nella scena perche' la sua luce figlia funzioni
let lastVigKey = ''
// cono di luce visibile (polvere nel fascio): figlio della camera, apice appena sotto l'occhio. Solo modelli finali (punti).
const cone = FINAL ? createBeamCone() : null
if (cone) camera.add(cone.mesh)

// --- suore ---
// modelli finali: ogni suora e' un nodo di punti di aula_L3_ghosts.glb (materiale con shader del fascio); segnaposto: sagoma 3D
const nunDefs = FINAL ? suore : suorePlaceholder
const nuns = nunDefs.map((def, i) => {
  const feet = new THREE.Vector3(...def.position)
  const holder = new THREE.Group()
  holder.position.copy(feet)
  const ghost = FINAL ? ex.ghosts?.get(def.node) : null
  let inner
  let mats = []
  let umats = null
  if (ghost) {
    inner = ghost.node
    umats = ghost.mats
    holder.rotation.y = rad(def.rotY || 0)
  } else {
    const built = buildSuora(p.nun.color)
    inner = built.group
    mats = built.materials
    // si volta verso la camera (+Z locale)
    const cp = props.scene.basePose.pos
    holder.rotation.y = Math.atan2(cp.x - feet.x, cp.z - feet.z)
  }
  holder.add(inner)
  threeScene.add(holder)
  const h = def.height || p.nun.height
  return {
    def,
    holder,
    inner,
    mats,
    umats,
    feetY: feet.y,
    feetX: feet.x,
    feetZ: feet.z,
    phase: i * 1.7,
    aim: feet.clone().add(new THREE.Vector3(0, ghost ? h * 0.6 : p.nun.height * 0.65, 0)),
    head: feet.clone().add(new THREE.Vector3(0, p.nun.headHeight + 0.18, 0)),
    focus: 0,
    inBeam: false,
    revealed: false,
    glow: 0,
  }
})
const NUNS = nuns.length // 6 con i modelli finali (anche il segnaposto ne ha 6)

// --- Santa Chiara (figura sempre visibile, non rivelabile con la torcia) ---
const sc = (() => {
  const d = santaChiara
  const ghost = FINAL ? ex.ghosts?.get('santa_chiara') : null
  const feet = new THREE.Vector3(...(FINAL ? d.position : d.placeholderPosition))
  const holder = new THREE.Group()
  holder.position.copy(feet)
  let built = null
  let inner
  let umats = null
  if (ghost) {
    inner = ghost.node
    umats = ghost.mats
    holder.rotation.y = rad(d.rotY ?? 180)
    // aureola e raggi: i punti fuori da questo raggio (nel piano della figura) pulsano
    for (const m of umats) {
      m.uniforms.uHaloC.value.set(0, d.haloCenterY, 0)
      m.uniforms.uHaloR.value.set(d.haloInnerR, 0)
    }
    holder.add(inner)
  } else {
    built = buildSantaChiara(d)
    inner = built.group
    holder.add(built.group, built.halo, built.light)
    const cp = props.scene.basePose.pos
    holder.rotation.y = Math.atan2(cp.x - feet.x, cp.z - feet.z)
  }
  threeScene.add(holder)
  return {
    holder,
    inner,
    mats: built ? built.materials : [],
    umats,
    haloMat: built?.haloMat || { opacity: 0 },
    light: built?.light || { intensity: 0, dispose() {} },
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
  if (FINAL) return // i modelli finali sono gia' nella stanza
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
let scSpeaking = false // suona la clip di Santa Chiara
let scSpeechT = 0 // secondi di parlato (fa crescere la pulsazione dell'aureola)
// avvicinamento finale (vedi santaChiara.approach): active = la camera si sta muovendo, done = e' arrivata
const appr = { active: false, done: false, t: 0, x0: 0, z0: 0, yaw0: 0, pitch0: 0, x1: 0, z1: 0, yaw1: 0, pitch1: 0 }
let apprResolve = null
const apprPromise = new Promise((r) => (apprResolve = r))
const approachStarted = () => appr.active || appr.done
let pulsePh = 0 // fase della pulsazione
let closeTimer = 0
let closing = false
function requestClose() {
  if (closing) return
  closing = true
  clearTimeout(closeTimer)
  props.voice.stop() // se Santa Chiara parla ancora (pulsante debug) la si ferma
  emit('chiusura')
}
function sendState() {
  const net = props.net
  if (closing) return // dalla chiusura in poi la fase la gestisce Stadio2 ('fine')
  net.send({ t: 'phase', phase: approachStarted() ? 'santa-chiara' : 'stadio3' })
  net.send({ t: 'hint', text: approachStarted() ? 'Guarda lo schermo' : scReached ? 'Santa Chiara ti parla' : fraseInviata ? fraseTelefono : 'Illumina le suore e raggiungi Santa Chiara' })
  net.send({ t: 'found', count: found })
}
const stopPeer = watch(peer, (v) => v && sendState())

function reveal(n) {
  if (n.revealed) return
  n.revealed = true
  const i = nuns.indexOf(n)
  if (i >= 0) {
    // il testo resta legato a questa suora: in ordine di scoperta, ciclando se le suore sono piu' dei testi
    pops[i].idx = popOrder % Math.max(1, popupSuore.length)
    popOrder++
    beginPopup(i)
  }
  n.focus = p.revealSeconds
  found = nuns.filter((x) => x.revealed).length
  readout.found = found
  props.net.send({ t: 'found', count: found })
}

// --- popup delle suore ---
// stato per suora: st 0 = nascosto (se ha gia' un testo assegnato riappare quando rientra nel fascio), 1 = si scrive,
// 2 = testo completo, 3 = dissolvenza
const pops = nuns.map(() => ({ st: 0, idx: -1, chars: 0, t: 0, away: 0, op: 0, text: '', dwell: 0, needExit: false, leftDuring: false }))
let popOrder = 0 // quante suore hanno ricevuto un testo (in ordine di scoperta)
let fraseInviata = false
const completedTexts = new Set() // indici dei testi (distinti) scritti per intero almeno una volta
const popView = reactive(nuns.map(() => ({ on: false, titolo: '', typed: '', rest: '' })))
const popEls = []
function beginPopup(i) {
  const ps = pops[i]
  const frase = popupSuore[ps.idx]
  if (!frase) return
  ps.text = frase.testo
  ps.chars = 0
  ps.t = 0
  ps.away = 0
  ps.op = 0
  ps.dwell = 0
  ps.leftDuring = false
  ps.st = 1
  popView[i].on = true
  popView[i].titolo = frase.titolo || ''
  popView[i].typed = ''
  popView[i].rest = frase.testo
  updateTyping()
}
// il testo di una suora e' stato scritto tutto: la frase del narratore sul telefono parte dopo che TUTTI i testi distinti
// sono stati completati almeno una volta
function textCompleted(i) {
  completedTexts.add(pops[i].idx)
  if (!fraseInviata && fraseTelefono && !scReached && !closing && completedTexts.size >= popupSuore.length) {
    fraseInviata = true
    props.net.send({ t: 'hint', text: fraseTelefono })
  }
}
// "Salta" dal telefono: i testi che si stanno scrivendo si completano subito
function completePopups() {
  pops.forEach((ps, i) => {
    if (ps.st !== 1) return
    ps.chars = ps.text.length
    popView[i].typed = ps.text
    popView[i].rest = ''
    ps.st = 2
    ps.t = 0
    textCompleted(i)
  })
  updateTyping()
}
let typingNow = false
function updateTyping() {
  const on = pops.some((ps) => ps.st === 1)
  if (on !== typingNow) {
    typingNow = on
    props.voice.setExtraSkippable(on)
  }
}
const popV = new THREE.Vector3()
function popupStep(dt) {
  const W = window.innerWidth
  const H = window.innerHeight
  const T = popupTuning
  nuns.forEach((n, i) => {
    const ps = pops[i]
    const el = popEls[i]
    if (ps.idx < 0) return // mai scoperta
    if (ps.st === 0) {
      // nascosto: riappare quando la suora (ri)entra nel fascio e ci resta reenterDwell secondi
      if (ps.needExit) {
        if (!n.inBeam) ps.needExit = false
        ps.dwell = 0
      } else if (n.inBeam) {
        ps.dwell += dt
        if (ps.dwell >= T.reenterDwell) beginPopup(i)
      } else ps.dwell = 0
      return
    }
    const text = ps.text
    if (!n.inBeam) ps.leftDuring = true
    if (ps.st === 1) {
      ps.chars += dt * T.typeSpeed
      if (ps.chars >= text.length) {
        ps.chars = text.length
        ps.st = 2
        ps.t = 0
        textCompleted(i)
      }
      const k = Math.floor(ps.chars)
      if (popView[i].typed.length !== k) {
        popView[i].typed = text.slice(0, k)
        popView[i].rest = text.slice(k)
      }
    } else if (ps.st === 2) {
      ps.t += dt
      if (ps.t >= T.hold) ps.st = 3
    }
    // la suora esce dal fascio: dopo un attimo il popup si spegne
    // (solo a frase completa: una frase iniziata si scrive sempre fino in fondo)
    if (ps.st === 2) {
      ps.away = n.inBeam ? 0 : ps.away + dt
      if (ps.away > T.leaveAfter) ps.st = 3
    }
    ps.op = ps.st === 3 ? ps.op - dt / Math.max(0.05, T.fade) : Math.min(1, ps.op + dt / 0.3)
    if (ps.op <= 0 && ps.st === 3) {
      // fine: se e' ancora nel fascio da quando e' comparso (mai uscita) deve prima uscire e rientrare
      ps.st = 0
      ps.op = 0
      ps.dwell = 0
      ps.needExit = n.inBeam && !ps.leftDuring
      popView[i].on = false
      return
    }
    if (!el) return
    // posizione: sopra la testa della suora (proiettata), tenuta dentro lo schermo
    popV.set(n.feetX, n.holder.position.y + (n.def.height || 1.65) + 0.1, n.feetZ).project(camera)
    if (popV.z > 1) {
      el.style.opacity = '0'
      return
    }
    const w = el.offsetWidth
    const h = el.offsetHeight
    const m = 16
    const x = clamp((popV.x * 0.5 + 0.5) * W, w / 2 + m, W - w / 2 - m)
    const y = clamp((-popV.y * 0.5 + 0.5) * H - T.lift, h + m, H - m)
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
    el.style.opacity = clamp(ps.op, 0, 1).toFixed(3)
  })
  updateTyping()
}

const tmpV = new THREE.Vector3()
const camPos = new THREE.Vector3()
const fwd = new THREE.Vector3()

// --- frame (chiamato da Stadio2 dopo la posa della camera, prima del rendering) ---
const easeIO = (x) => -(Math.cos(Math.PI * clamp(x, 0, 1)) - 1) / 2

// smorzamento critico (molla smorzata senza oscillazioni, come SmoothDamp): ritorna [nuovo valore, nuova velocita']
function smoothDamp(cur, target, vel, smoothTime, dt) {
  const w = 2 / smoothTime
  const x = w * dt
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  const change = cur - target
  const tmp = (vel + w * change) * dt
  return [target + (change + tmp) * e, (vel - w * tmp) * e]
}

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

let tNow = 0
function frame(dt, time) {
  dt = Math.min(dt, 0.1)
  tNow = time ?? tNow + dt

  // orientamento: smorzamento critico (senza rimbalzi) con yaw per la via piu' breve. Dopo un ricentro parte lento e poi
  // accelera fino al tempo normale (~recenterSeconds)
  let st = Math.max(0.01, p.lookSmooth)
  if (recoverT > 0) {
    recoverT = Math.max(0, recoverT - dt)
    const u = 1 - recoverT / Math.max(0.05, p.recenterSeconds)
    st = 0.3 + (st - 0.3) * easeIO(u)
  }
  if (!appr.active && !appr.done) {
    const r = smoothDamp(yaw, yaw + wrapAngle(tYaw - yaw), yawVel, st, dt)
    yaw = wrapAngle(r[0])
    yawVel = r[1]
    const q = smoothDamp(pitch, tPitch, pitchVel, st, dt)
    pitch = q[0]
    pitchVel = q[1]
  }

  if (appr.active) approachStep(dt)
  else if (!appr.done) walkStep(dt, baseYaw + yaw)

  // la posa (con il dondolio) la imposta scene.update: qui si sposta sul piano XZ; quota fissa (+ ondeggiamento)
  camera.position.x += px - startPos.x
  camera.position.z += pz - startPos.z
  if (eyeTable) camera.position.y += eyeAt(pz, startPos.y) - startPos.y
  if (!reduce) camera.position.y += Math.sin(bobPhase) * p.bobAmount * bobAmp
  camera.rotation.set(basePitch + pitch, baseYaw + yaw, 0, 'YXZ')
  camera.updateMatrixWorld(true)
  camera.getWorldDirection(fwd)
  camera.getWorldPosition(camPos)

  // lanterna a punti: cono attorno alla direzione della camera (i materiali condividono questi uniformi)
  if (FINAL) {
    beamUniforms.uCamPos.value.copy(camPos)
    beamUniforms.uDir.value.copy(fwd)
    setBeam(p.beamAngleDeg, p.beam.softness, p.beam.maxDist)
    for (const m of ex.roomMats || []) {
      m.uniforms.uBase.value = pt.base
      m.uniforms.uGain.value = p.beam.gain
      m.uniforms.uSize.value = pt.size
    }
  }

  if (cone) cone.update(p.beamAngleDeg, p.beam.maxDist, p.coneOpacity, tNow)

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
    // la figura ha una sua larghezza: tolleranza angolare ~0,35 m alla distanza
    const tol = FINAL ? 0.35 / Math.max(dist, 0.5) : 0
    const reach = FINAL ? p.beam.maxDist : p.maxDistance
    n.inBeam = dist < reach && dist > 0.01 && Math.acos(clamp(fwd.dot(tmpV) / dist, -1, 1)) < beam + tol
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
    if (n.umats) {
      // fantasma a punti: invisibile finche' non e' nel fascio; mentre lo tieni sopra si accende, poi resta tenue
      const fb = n.revealed ? 0 : clamp(n.focus / Math.max(0.1, p.revealSeconds), 0, 1) * p.ghost.focusBoost
      const base = p.ghost.hidden + n.glow * p.ghost.glowLit + fb
      for (const m of n.umats) {
        m.uniforms.uBase.value = base
        m.uniforms.uGain.value = p.beam.gain
        m.uniforms.uSize.value = pt.ghostSize
      }
      // leggera fluttuazione (LEGGIMI-modellatore)
      n.holder.position.y = n.feetY + (reduce ? 0.08 : 0.08 * Math.sin(tNow * 1.5 + n.phase) + 0.08)
    }
  }
  santaChiaraStep(dt)
  popupStep(dt)
}

// Santa Chiara: bagliore tenue (idleLevel); entro speakDistance sale a 1 in intensifySeconds e parla (una volta sola)
function triggerSanta() {
  scReached = true
  scT = 0
  emit('musica', 'D') // la musica passa alla sezione di Santa Chiara e del finale
  const net = props.net
  net.send({ t: 'hint', text: 'Santa Chiara ti parla' }) // si continua a camminare: la fase 'santa-chiara' arriva solo all'avvicinamento
  net.send({ t: 'vibrate', pattern: [80, 40, 80] })
  playSanta()
}

// la sua voce parte dopo arrivalDelay; alla fine, dopo chiusura.closeDelay, parte la fase 5
async function playSanta() {
  await new Promise((r) => setTimeout(r, p.arrivalDelay * 1000))
  if (unmounted || closing) return
  scSpeaking = true
  const completed = await props.voice.play('santa-chiara')
  scSpeaking = false
  if (unmounted || closing || !completed) return
  startApproach() // se non e' gia' partito (clip saltata) la camera va subito davanti a lei
  await apprPromise
  if (unmounted || closing) return
  closeTimer = setTimeout(requestClose, chiusura.closeDelay * 1000)
}

// la camera va, con andamento dolce, al punto fisso davanti a Santa Chiara e si gira verso il suo volto; joystick e sguardo del telefono
// sono ignorati e il telefono passa alla pagina "Guarda lo schermo"
function startApproach() {
  if (appr.active || appr.done) return
  const a = santaChiara.approach
  appr.active = true
  appr.t = 0
  appr.x0 = px
  appr.z0 = pz
  appr.yaw0 = yaw
  appr.pitch0 = pitch
  appr.x1 = sc.feet.x
  appr.z1 = sc.feet.z - a.distance // la navata e' verso -Z
  const eyeY = eyeAt(appr.z1, camera.position.y)
  const dx = sc.feet.x - appr.x1
  const dz = sc.feet.z - appr.z1
  const dy = sc.feet.y + a.lookY - eyeY
  appr.yaw1 = appr.yaw0 + wrapAngle(Math.atan2(-dx, -dz) - baseYaw - appr.yaw0)
  appr.pitch1 = Math.atan2(dy, Math.hypot(dx, dz)) - basePitch
  stickX = stickY = 0
  const net = props.net
  net.send({ t: 'phase', phase: 'santa-chiara' })
  net.send({ t: 'hint', text: 'Guarda lo schermo' })
  net.send({ t: 'vibrate', pattern: [60, 40, 60, 40, 120] })
}
function approachStep(dt) {
  appr.t += dt
  const u = easeIO(appr.t / Math.max(0.2, santaChiara.approach.seconds))
  px = appr.x0 + (appr.x1 - appr.x0) * u
  pz = appr.z0 + (appr.z1 - appr.z0) * u
  yaw = tYaw = appr.yaw0 + (appr.yaw1 - appr.yaw0) * u
  pitch = tPitch = appr.pitch0 + (appr.pitch1 - appr.pitch0) * u
  yawVel = pitchVel = vx = vz = 0
  bobAmp *= Math.exp(-8 * dt)
  if (appr.t >= santaChiara.approach.seconds) {
    appr.active = false
    appr.done = true
    apprResolve?.()
  }
}

function santaChiaraStep(dt) {
  const d = santaChiara
  // ultimi secondi della sua clip: parte l'avvicinamento
  if (scSpeaking && !approachStarted() && props.voice.playing === 'santa-chiara') {
    const rem = props.voice.remaining
    if (rem !== null && rem <= d.approach.lead) startApproach()
  }
  if (!scReached && Math.hypot(px - sc.feet.x, pz - sc.feet.z) <= sp.speakDistance) triggerSanta()
  if (scReached) scT += dt
  const idle = d.idleLevel
  const base = scReached ? idle + (1 - idle) * easeIO(scT / Math.max(0.05, d.intensifySeconds)) : idle
  // mentre parla il bagliore "respira" appena
  sc.glow = scSpeaking && !reduce ? base * (1 + 0.07 * Math.sin(scT * 2.4)) : base
  for (const mt of sc.mats) {
    mt.emissive.set(d.glowColor)
    mt.emissiveIntensity = sc.glow * d.glowIntensity
  }
  sc.haloMat.opacity = Math.min(1, sc.glow)
  sc.light.intensity = sc.glow * d.lightIntensity
  if (sc.umats) {
    // punti: luminosita' di base sempre accesa che sale a 1 quando si arriva; aureola e raggi pulsano (di piu' mentre parla)
    const s = p.santa
    const k = clamp((sc.glow - d.idleLevel) / Math.max(0.01, 1 - d.idleLevel), 0, 1)
    // mentre parla (e fino al finale) la pulsazione cresce in ampiezza e in velocita' col tempo di parlato
    if (scSpeaking) scSpeechT += dt
    const prog = scReached ? clamp(scSpeechT / Math.max(1, vociById['santa-chiara']?.duration || 20), 0, 1) : 0
    const grow = prog * prog * (3 - 2 * prog)
    const amp = scReached ? s.pulseSpeaking + (s.pulseMax - s.pulseSpeaking) * grow : s.pulseIdle * (0.6 + 0.4 * k)
    pulsePh += dt * (s.pulseSpeed + (s.pulseSpeedMax - s.pulseSpeed) * (scReached ? grow : 0))
    const wave = Math.pow(0.5 + 0.5 * Math.sin(pulsePh), 1.6) // battito: picchi piu' stretti delle valli
    const pulse = reduce ? 0.5 * amp : wave * amp
    for (const m of sc.umats) {
      m.uniforms.uBase.value = s.base + (1 - s.base) * k
      m.uniforms.uPulse.value = pulse
      m.uniforms.uSize.value = pt.santaSize
    }
    if (!reduce) sc.holder.position.y = sc.feet.y + s.float * Math.sin(tNow * 1.1)
  }
}
const offFrame = props.scene.onFrame(frame)
// solo ?debug: ganci per le prove (posizione, sguardo, suore)
if (debug)
  window.__s3 = {
    nuns,
    sc,
    appr,
    startApproach,
    pops,
    popView,
    teleport(x, z) {
      px = clamp(x, walkBox.minX, walkBox.maxX)
      pz = clamp(z, walkBox.minZ, walkBox.maxZ)
    },
    look(y, pt) {
      yaw = tYaw = y
      pitch = tPitch = pt
      yawVel = pitchVel = 0
    },
    p,
    setSpeech(v) {
      scSpeechT = v // prove: avanza il tempo di parlato di Santa Chiara (fa crescere la pulsazione)
    },
    pt,
  }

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
  el.style.background = `radial-gradient(circle at 50% 50%, rgba(255,255,255,${(0.05 * vg).toFixed(3)}) 0, rgba(255,255,255,0) ${(r * 0.9).toFixed(0)}px, rgba(0,0,6,${(0.55 * vg).toFixed(3)}) ${(r * 3).toFixed(0)}px, rgba(0,0,6,${(0.8 * vg).toFixed(3)}) 100%)`
}

// --- input ---
function onLook(m) {
  if (approachStarted()) return
  const y = Number(m.yaw)
  const pt = Number(m.pitch)
  if (!Number.isFinite(y) || !Number.isFinite(pt)) return
  const lim = rad(p.pitchLimitDeg)
  // yaw: porto vicino al valore corrente (via piu' breve), cosi' il passaggio da +pi a -pi non fa il giro lungo.
  // Zona morta: variazioni minuscole (tremolio del sensore) non muovono la vista.
  const dy = wrapAngle(y * p.gyroSensitivity - tYaw)
  const np = clamp(pt * p.gyroSensitivity, -lim, lim)
  if (Math.abs(dy) < p.lookDeadzone && Math.abs(np - tPitch) < p.lookDeadzone) return
  tYaw += dy
  tPitch = np
}

// il telefono ha preso la sua posizione attuale come "avanti": la vista torna dolcemente verso il palco (yaw 0, pitch 0)
// senza salti (l'orientamento visibile insegue il bersaglio con smorzamento lento all'inizio)
function onRecenter() {
  if (approachStarted()) return
  tYaw = yaw + wrapAngle(0 - yaw)
  tPitch = 0
  yawVel = pitchVel = 0
  recoverT = p.recenterSeconds
}

function onMove(m) {
  if (approachStarted()) return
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
    folder.addBinding(santaChiara.approach, 'lead', { label: 'S. Chiara: avvicinamento negli ultimi (s)', min: 1, max: 15, step: 0.5 })
    folder.addBinding(santaChiara.approach, 'seconds', { label: 'S. Chiara: durata avvicinamento (s)', min: 1, max: 8, step: 0.5 })
    folder.addBinding(santaChiara.approach, 'distance', { label: 'S. Chiara: distanza finale (m)', min: 0.8, max: 4, step: 0.1 })
    folder.addBinding(santaChiara.approach, 'lookY', { label: 'S. Chiara: altezza sguardo (m)', min: 0.8, max: 2.4, step: 0.05 })
    folder.addButton({ title: 'Avvicinamento a Santa Chiara' }).on('click', () => startApproach())
    folder.addBinding(p, 'gyroSensitivity', { label: 'Sensibilità', min: 0.2, max: 3, step: 0.05 })
    folder.addBinding(p, 'beamAngleDeg', { label: 'Angolo fascio (°)', min: 5, max: 40, step: 0.5 })
    folder.addBinding(p, 'lookSmooth', { label: 'Fluidità sguardo (s)', min: 0.02, max: 0.5, step: 0.01 })
    folder.addBinding(p, 'lookDeadzone', { label: 'Zona morta sguardo (rad)', min: 0, max: 0.02, step: 0.0005 })
    if (FINAL) {
      const lf = folder.addFolder({ title: 'Lanterna a punti' })
      lf.addBinding(pt, 'base', { label: 'Livello al buio (aula)', min: 0, max: 0.5, step: 0.001 })
      lf.addBinding(p.beam, 'gain', { label: 'Forza fascio (guadagno)', min: 0, max: 6, step: 0.05 })
      lf.addBinding(p, 'coneOpacity', { label: 'Opacità cono di luce', min: 0, max: 0.6, step: 0.005 })
      lf.addBinding(p.beam, 'softness', { label: 'Bordo sfumato', min: 0, max: 0.95, step: 0.01 })
      lf.addBinding(p.beam, 'maxDist', { label: 'Portata (m)', min: 3, max: 30, step: 0.5 })
      lf.addBinding(pt, 'size', { label: 'Dimensione punti (m)', min: 0.005, max: 0.06, step: 0.001 })
      lf.addBinding(pt, 'ghostSize', { label: 'Dimensione punti suore (m)', min: 0.005, max: 0.04, step: 0.001 })
      lf.addBinding(p.ghost, 'hidden', { label: 'Suore al buio', min: 0, max: 0.3, step: 0.005 })
      lf.addBinding(p.ghost, 'glowLit', { label: 'Suore illuminate', min: 0, max: 2, step: 0.02 })
      lf.addBinding(p.santa, 'base', { label: 'Santa Chiara (base)', min: 0, max: 1, step: 0.02 })
      lf.addBinding(p.santa, 'pulseIdle', { label: 'Alone: pulsazione', min: 0, max: 1, step: 0.02 })
      lf.addBinding(p.santa, 'pulseSpeaking', { label: 'Alone: mentre parla', min: 0, max: 1.5, step: 0.02 })
    } else {
      folder.addBinding(p.flashlight, 'intensity', { label: 'Intensità torcia', min: 0, max: 200, step: 1 })
    }
    folder.addBinding(p, 'revealSeconds', { label: 'Tempo rivelazione (s)', min: 0.2, max: 6, step: 0.1 })
    folder.addBinding(readout, 'found', { label: 'Trovate', readonly: true, min: 0, max: NUNS, format: (v) => String(v) })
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
  props.voice.play('livello3') // narrazione d'apertura del Livello 03 (con sottotitoli)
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
const offSalta = props.net.on('salta', completePopups)

onBeforeUnmount(() => {
  unmounted = true
  clearTimeout(closeTimer)
  stopPeer()
  offFrame()
  offLook()
  offRecenter()
  offMove()
  offSalta()
  props.voice.setExtraSkippable(false)
  if (cone) {
    camera.remove(cone.mesh)
    cone.dispose()
  }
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
    <!-- popup delle suore rivelate (testi segnaposto in content/stadio3.js) -->
    <template v-for="(v, i) in popView" :key="i">
      <div v-if="v.on" :ref="(el) => (popEls[i] = el)" class="popup" role="note">
        <span v-if="v.titolo" class="who">{{ v.titolo }}</span>
        <p><span>{{ v.typed }}</span><span class="rest">{{ v.rest }}</span></p>
      </div>
    </template>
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
.popup {
  position: absolute;
  left: 0;
  top: 0;
  width: min(19rem, 70vw);
  box-sizing: border-box;
  padding: 0.7rem 1.1rem 0.85rem;
  opacity: 0;
  background: rgba(10, 8, 6, 0.66);
  border: 1px solid rgba(217, 201, 166, 0.45);
  border-radius: 8px;
  box-shadow: 0 0 24px 6px rgba(10, 8, 6, 0.4);
  z-index: 40;
  pointer-events: none;
  will-change: transform, opacity;
}
.who {
  display: block;
  margin-bottom: 0.25rem;
  font-family: var(--font-ui);
  font-size: clamp(0.6rem, 0.9vw, 0.75rem);
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: #d9c9a6;
}
.popup p {
  margin: 0;
  font-family: var(--font-serif);
  font-size: clamp(1rem, 1.6vw, 1.3rem);
  line-height: 1.4;
  color: #f7f0e4;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
}
/* il testo non ancora scritto occupa gia' lo spazio (il riquadro non cresce mentre si scrive) ma non si vede */
.rest {
  color: transparent;
  text-shadow: none;
}
</style>

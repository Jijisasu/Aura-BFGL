<script setup>
import { onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import * as THREE from 'three'
import PairCard from './PairCard.vue'
import LevelBadge from './LevelBadge.vue'
import Stadio3 from './Stadio3.vue'
import { createAulaScene } from '../aula/scene.js'
import { loadGlb } from '../aula/loadRoom.js'
import { createDrum, STEP } from '../aula/drum.js'
import { disposeObject } from '../aula/scene.js'
import { createFogLayer } from '../fogLayer.js'
import { tuning } from '../content/stadio2.js'
import { suoraPerScomparto, vociById } from '../content/voci.js'
import { chiusura } from '../content/stadio3.js'
import { aulaConfig } from '../aula/config.js'

// Stadio 2 (display): seconda aula (stessa camera dello stadio 1), nebbia che si dirada da sola, poi un cilindro
// con 3 scomparti che si fa girare con gli swipe dal telefono.
//   Voce: a nebbia dissolta suona 'livello2' e nel frattempo la camera parte dall'ingresso (dietro le colonne) e scivola verso
//     la ruota, arrivando all'inquadratura finale a fine narrazione. Solo allora il cilindro diventa interattivo ('active').
//   Fase A "scopri" (ruota finale): l'apertura guarda la camera VUOTA. Ogni swipe fa fare al tamburo UN giro completo
//     (360 gradi con ease, verso = segno dello swipe) e a meta' giro, con l'apertura girata di spalle, si cambia l'oggetto:
//     ferro (Suor Angela), gomitolo (Suor Lucia), spezie (Suor Chiara Maria). Un solo oggetto e' visibile alla volta. A giro
//     finito parte la clip della suora (sottotitoli col nome, la storia conta come vista); gli swipe durante un giro o una
//     clip sono ignorati. Dopo la 3a clip (+ phaseBDelay) -> fase B. SKIP dal telefono ferma la clip e va alla fase B.
//     (Il cilindro segnaposto a 3 scomparti, se manca il modello finale, usa ancora le 3 soste con "dwell".)
//   Fase B "piu' veloce": girando veloce a lungo scende la notte (le luci della stanza si spengono, tutto vira al blu);
//   a notte piena: un secondo di buio, poi la stanza e il cilindro vengono sostituiti dalla terza stanza, di notte.
// ?debug&stadio=3 parte direttamente dalla terza stanza (?stadio=4 e' un alias di 3).
// FASE 05 (chiusura): quando Stadio3 emette 'chiusura' (Santa Chiara ha finito di parlare + pausa) parte la
// "risalita luminosa": la camera sale e si inclina verso l'alto mentre la scena sfuma nella nebbia bianca. Si invia
// phase 'fine' al telefono e, a risalita finita, si emette 'fine' (DisplayView resetta l'installazione).
const props = defineProps({ net: Object, code: String, voice: Object, stopAt: Number, direct3: Boolean })
const emit = defineEmits(['fine'])

const query = new URLSearchParams(location.search)
const debug = query.has('debug')
const skipPairing = debug && query.get('scena') === 'aula'
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const aulaEl = ref(null)
const fogEl = ref(null)
const veil = ref(null)
const blackEl = ref(null)
const vignetteEl = ref(null)
const riseEl = ref(null)
const capEl = ref(null) // fase B: didascalia "Gira la ruota sempre piu' veloce" con barra sottile
const capBar = ref(null)
const captionOn = ref(false)
const seenShown = ref(0) // scomparti visti (contatore e pallini sul display)
const counterOn = ref(false)
const paneHost = ref(null)
const peer = props.net.peer
const everPaired = ref(false)
watch(peer, (v) => v && (everPaired.value = true), { immediate: true })

// parametri modificabili dal pannello debug (copia dei valori di default)
const p = { ...tuning }
const fogParams = { force: 1, count: 320, opacity: 0.35, returnSpeed: 0.4 }
const readout = { omega: 0, night: 0, seen: 0 }

// stato
let theta = 0 // angolo del cilindro (rad)
let omega = 0 // velocita' angolare (rad/s)
let snapping = false
let lastDragAt = -1e9
let prevDragAt = -1e9
let phase = 'A' // 'A' | 'B'
let active = false // transizione finita: si puo' girare
// 'play' = si gira; 'hold' = notte piena, buio prima del cambio; 'night3' = terza stanza (fine)
let mode = props.direct3 ? 'night3' : 'play'
const stage3 = ref(false) // terza stanza pronta: monta Stadio3 (le suore) nella stessa scena
const sceneRef = shallowRef(null)
const paneRef = shallowRef(null)
const finita = ref(!!props.direct3) // dalla notte in poi il QR non deve piu' ricomparire
let night = 0
let holdT = 0
let revealT = -1 // >= 0: dissolvenza dal nero alla terza stanza
let swapPromise = null
let roomPromise = null // terza stanza, caricata appena inizia la pausa di buio
let lightReg = [] // luci con i valori originali, per la notte reversibile
let bgOrig = null
let fogOrig = null
const seen = [false, false, false]
let seenCount = 0
let dwellIdx = -1
let dwellT = 0
let phaseBT = -1 // conto alla rovescia verso la fase B
let narrating = true // suona 'livello2': il cilindro non e' ancora interattivo
let nunPlaying = false // suona la clip di una suora
let chiusuraDone = false
let lastNightKey = ''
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
  if (mode === 'night3') {
    return // dalla terza stanza in poi fase, testo e conteggio li invia Stadio3
  } else if (!active) {
    net.send({ t: 'phase', phase: 'stadio2-attesa' })
    net.send({ t: 'hint', text: narrating && fogDone ? 'Ascolta…' : 'Guarda lo schermo' })
  } else {
    net.send({ t: 'phase', phase: 'stadio2' })
    net.send({ t: 'hint', text: phase === 'A' ? 'Swipa per girare il cilindro' : 'Più veloce!' })
  }
  net.send({ t: 'seen', count: seenCount })
}
watch(peer, (v) => v && sendState())

// --- Input (telefono e tastiera di debug) ---
function kick(dw) {
  if (!active || mode !== 'play') return
  if (drumIsFinal && phase === 'A') return startRevolution(dw) // un giro per swipe
  omega = clamp(omega + dw, -40, 40)
  snapping = false
}

function onSwipe(m) {
  const v = Number(m.v)
  if (Number.isFinite(v)) kick(clamp(v, -8, 8) * p.swipeGain)
}

function onDrag(m) {
  const dx = Number(m.dx)
  if (!active || mode !== 'play' || !Number.isFinite(dx)) return
  if (drumIsFinal && phase === 'A') return // ruota finale, fase A: solo gli swipe
  const now = performance.now()
  const d = clamp(dx, -400, 400) * p.dragGain // rad
  prevDragAt = lastDragAt
  lastDragAt = now
  snapping = false
  if (phase === 'A') {
    theta += d // fase A: il cilindro segue il dito
    return
  }
  // fase B: il dito AGGIUNGE velocita'. Velocita' angolare istantanea = rad / secondi dall'ultimo drag;
  // omega la insegue, ma non viene mai frenata da un dito piu' lento nella stessa direzione.
  const gap = (now - prevDragAt) / 1000
  const dtS = gap > 0.2 ? 0.033 : Math.max(0.025, gap)
  const rate = clamp(d / dtS, -p.dragMaxRate, p.dragMaxRate)
  if (rate * omega > 0 && Math.abs(omega) > Math.abs(rate)) return
  omega += (rate - omega) * p.dragFollow
}

function onKey(e) {
  if (e.key === 'ArrowLeft') kick(-p.keyKick)
  else if (e.key === 'ArrowRight') kick(p.keyKick)
  else return
  e.preventDefault()
}

// --- Logica ---
// clip della suora dello scomparto idx; a fine clip, se erano state sentite tutte e 3, parte il conto alla rovescia per la fase B
async function playNun(idx) {
  nunPlaying = true
  const completed = await props.voice.play(suoraPerScomparto[idx])
  nunPlaying = false
  if (unmounted || !completed || phase !== 'A') return // fermata (SKIP): ci pensa skipToB
  if (seenCount === 3) phaseBT = p.phaseBDelay
  else sendState() // di nuovo "Swipa per girare" per l'oggetto successivo
}

function enterPhaseB() {
  phase = 'B'
  rev = null
  snapping = false
  captionOn.value = true
  lastSpeed = 0
  sendState()
  props.net.send({ t: 'speed', value: 0 }) // la barra della velocita' sul telefono riparte da zero
}

// Salta la scoperta degli scomparti e va dritto alla fase B (veloce). Dal telefono: {t:'skip'} (solo dopo la 1a storia
// vista); dal pannello debug: force.
function skipToB(force = false) {
  if (!active || mode !== 'play' || phase === 'B') return
  if (!force && seenCount < 1) return
  if (nunPlaying) props.voice.stop() // ferma anche l'audio sul telefono
  rev = null
  seen.fill(true)
  seenCount = 3
  seenShown.value = 3
  phaseBT = -1
  props.net.send({ t: 'seen', count: 3 })
  enterPhaseB()
}

// --- Notte: le luci scendono, tutto vira al blu (reversibile: si ripristina dai valori originali) ---
// nella versione con i modelli finali (scala di grigi) la notte resta neutra; col segnaposto vira al blu
const FINAL = () => !!scene?.room?.final
const NAVY_BG = new THREE.Color(0x05070f)
const NIGHT_HEMI_SKY = new THREE.Color(0x1b2a55)
const NIGHT_HEMI_GROUND = new THREE.Color(0x0a1024)
const NIGHT_LIGHT = new THREE.Color(0x7f9bdc)
const GRAY_BG = new THREE.Color(0x000000)
const GRAY_HEMI_SKY = new THREE.Color(0x303030)
const GRAY_HEMI_GROUND = new THREE.Color(0x101010)
const GRAY_LIGHT = new THREE.Color(0x909090)
const tmpC = new THREE.Color()

function collectLights() {
  lightReg = []
  scene.scene.traverse((o) => {
    if (!o.isLight) return
    lightReg.push({ l: o, i: o.intensity, c: o.color.clone(), g: o.groundColor ? o.groundColor.clone() : null })
  })
  if (!bgOrig) {
    bgOrig = scene.scene.background.clone()
    fogOrig = scene.scene.fog ? scene.scene.fog.color.clone() : null
  }
}

// n = 0..1 (notte), out = 0..1 (spegnimento finale durante la pausa di buio)
function applyNight(n, out = 0) {
  if (!scene || !bgOrig) return
  const key = n.toFixed(4) + '|' + out.toFixed(3)
  if (key === lastNightKey) return
  lastNightKey = key
  const k = (1 - n * (1 - p.nightLights)) * (1 - out)
  const gray = FINAL()
  for (const r of lightReg) {
    r.l.intensity = r.i * k
    if (r.l.isHemisphereLight) {
      r.l.color.copy(r.c).lerp(gray ? GRAY_HEMI_SKY : NIGHT_HEMI_SKY, n)
      r.l.groundColor.copy(r.g).lerp(gray ? GRAY_HEMI_GROUND : NIGHT_HEMI_GROUND, n)
    } else {
      r.l.color.copy(r.c).lerp(gray ? GRAY_LIGHT : NIGHT_LIGHT, n * 0.6)
    }
  }
  const bgN = gray ? GRAY_BG : NAVY_BG
  scene.scene.background.copy(bgOrig).lerp(bgN, n)
  if (scene.scene.fog && fogOrig) scene.scene.fog.color.copy(fogOrig).lerp(bgN, n)
  scene.renderer.setClearColor(scene.scene.background, 1)
  scene.renderer.toneMappingExposure = 1 - n * (1 - p.nightExposure)
  if (vignetteEl.value) vignetteEl.value.style.opacity = (n * 0.55).toFixed(3)
}

// Terza stanza: luce di luna fredda dal lato delle finestre, ambiente quasi spento, sfondo blu notte
function setupMoonRoom() {
  if (scene.room?.final) {
    // modelli finali: il livello 03 e' solo punti su nero (sfondo, nebbia e luci le imposta la scena); resta una vignetta lieve
    if (vignetteEl.value) vignetteEl.value.style.opacity = '0.25'
    lightReg = []
    bgOrig = null
    return
  }
  const m = tuning.moon
  scene.scene.traverse((o) => {
    if (o.isLight) {
      o.intensity *= m.roomLights
      if (o.isHemisphereLight) {
        o.color.set(m.ambientSky)
        o.groundColor.set(m.ambientGround)
        o.intensity = m.ambient
      } else o.color.lerp(NIGHT_LIGHT, 0.7)
    }
    // lampade e finestre del segnaposto sono materiali senza luce: le spengo / le faccio diventare azzurre
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []
    for (const mt of mats) {
      if (mt.isMeshBasicMaterial) mt.color.set(o.isInstancedMesh ? 0x5d7bb8 : 0x1a2238)
      else if (mt.emissive && mt.emissiveIntensity > 0) mt.emissiveIntensity *= 0.2
    }
  })
  const moon = new THREE.DirectionalLight(m.color, m.intensity)
  moon.position.set(14, 9, 4) // da destra, attraverso le finestre
  moon.target.position.set(0, 1, 0)
  scene.scene.add(moon, moon.target)
  const sky = new THREE.Color(m.background)
  scene.scene.background = sky.clone()
  if (scene.scene.fog) scene.scene.fog.color.copy(sky)
  scene.renderer.setClearColor(sky, 1)
  scene.renderer.toneMappingExposure = 1
  if (vignetteEl.value) vignetteEl.value.style.opacity = '0.35'
  lightReg = []
  bgOrig = null
}

function removeDrum() {
  if (drumIsFinal) {
    // la ruota fa parte della stanza 2: la smaltisce swapRoom insieme al resto
    drumGroup = null
    drum = null
    return
  }
  const holder = drumGroup?.parent
  if (holder) {
    holder.parent?.remove(holder)
    disposeObject(holder)
  }
  drumGroup = null
  drum = null
}

// a notte piena: carico la terza stanza durante la pausa di buio, poi scambio tutto
async function swapToNight() {
  const room = await roomPromise
  if (unmounted) return disposeObject(room.root)
  removeDrum()
  scene.swapRoom(room, 3)
  setupMoonRoom()
  mode = 'night3'
  counterOn.value = false
  finita.value = true
  stage3.value = true
  revealT = 0
  sendState()
  props.net.send({ t: 'vibrate', pattern: [100, 50, 100, 50, 200] })
}

function startHold() {
  if (mode !== 'play') return
  mode = 'hold'
  counterOn.value = false
  roomPromise = scene.prepareRoom(3)
  holdT = 0
  night = 1
  finita.value = true
  // la ruota NON si ferma: continua a girare (anzi accelera un poco) finche' lo schermo e' nero
  const dir = Math.sign(omega) || 1
  omega = dir * Math.max(Math.abs(omega), p.speedThreshold * 1.2)
}

// --- Soste del tamburo (solo segnaposto) ---
// segnaposto: 3 scomparti a 120 gradi, il cilindro gira all'infinito con 3 soste.
const nearestStop = (th) => Math.round(th / STEP) * STEP
const stopIndex = (th) => (((-Math.round(th / STEP)) % 3) + 3) % 3

// --- Ruota finale, fase A: un giro completo per swipe, un oggetto alla volta ---
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
let rev = null // { t, dir, swapped, idx }: giro in corso
let objNext = 0 // prossimo oggetto da portare (0 ferro, 1 gomitolo, 2 spezie); 3 = finiti
function showObject(k) {
  const list = scene?.room?.extras?.objects || []
  list.forEach((h, i) => (h.visible = i === k))
}
function startRevolution(dw) {
  if (rev || nunPlaying || objNext >= 3 || phaseBT >= 0 || Math.abs(dw) < p.minSwipe) return
  rev = { t: 0, dir: Math.sign(dw) || 1, swapped: false, idx: objNext }
  props.net.send({ t: 'hint', text: 'Ascolta…' })
}
function revolutionStep(dt) {
  if (rev) {
    rev.t += dt
    const u = clamp(rev.t / Math.max(0.5, p.revolutionSeconds), 0, 1)
    theta = Math.PI + rev.dir * Math.PI * 2 * easeInOutCubic(u)
    if (!rev.swapped && u >= 0.5) {
      rev.swapped = true // apertura di spalle: si cambia l'oggetto
      showObject(rev.idx)
    }
    if (u >= 1) {
      const idx = rev.idx
      rev = null
      theta = Math.PI // stessa posa, senza accumulare giri
      objNext = idx + 1
      seen[idx] = true
      seenCount = seen.filter(Boolean).length
      seenShown.value = seenCount
      props.net.send({ t: 'seen', count: seenCount })
      playNun(idx)
    }
  }
  if (phaseBT >= 0) {
    phaseBT -= dt
    if (phaseBT < 0) enterPhaseB()
  }
}

function physics(dt, now) {
  // fase A: mentre il dito trascina, il dito comanda (attrito alto). Fase B: attrito normale, il dito aggiunge velocita'.
  const dragging = phase === 'A' && now - lastDragAt < 160
  omega *= Math.exp(-(dragging ? 14 : p.friction) * dt)
  if (phase === 'A' && !dragging && Math.abs(omega) < p.snapBelow) snapping = true
  const nearest = nearestStop(theta)
  if (snapping && phase === 'A') {
    omega += (nearest - theta) * p.snapStrength * dt
    omega *= Math.exp(-p.snapDamp * dt)
  }
  theta += omega * dt
  return nearest
}

function logic(dt, now) {
  if (drumIsFinal && phase === 'A') {
    omega = 0
    revolutionStep(dt)
    readout.omega = 0
    readout.night = night
    readout.seen = seenCount
    return
  }
  const nearest = physics(dt, now)
  const err = Math.abs(nearest - theta)
  const idx = stopIndex(theta) // scomparto rivolto alla camera
  const settled = Math.abs(omega) < p.settleSpeed && err <= (p.facingDeg * Math.PI) / 180

  if (phase === 'A') {
    // scomparto visto = di fronte e fermo per `dwell` secondi di fila (conta solo a cilindro interattivo, cioe' dopo 'livello2')
    if (settled && active) {
      if (dwellIdx !== idx) {
        dwellIdx = idx
        dwellT = 0
      }
      dwellT += dt
      // uno scomparto e' "visto" quando parte la sua clip; mentre ne suona un'altra si aspetta (il tempo di sosta resta)
      if (dwellT >= p.dwell && !seen[idx] && !nunPlaying) {
        seen[idx] = true
        seenCount = seen.filter(Boolean).length
        seenShown.value = seenCount
        props.net.send({ t: 'seen', count: seenCount })
        playNun(idx)
      }
    } else {
      dwellIdx = -1
      dwellT = 0
    }
    if (phaseBT >= 0) {
      phaseBT -= dt
      if (phaseBT < 0) enterPhaseB()
    }
  } else {
    // fase B: la notte sale solo con velocita' alta e sostenuta (e le luci tornano se si rallenta)
    if (Math.abs(omega) > p.speedThreshold) night += p.nightRise * dt
    else night -= p.nightFall * dt
    night = clamp(night, 0, 1)
    if (now - speedSentAt > 100) {
      speedSentAt = now
      const v = Math.round(clamp(Math.abs(omega) / p.speedThreshold, 0, 1) * 100) / 100
      if (v !== lastSpeed) {
        lastSpeed = v
        props.net.send({ t: 'speed', value: v })
      }
    }
    applyNight(night)
  }

  readout.omega = omega
  readout.night = night
  readout.seen = seenCount
}

function setBlack(v) {
  if (blackEl.value && v !== lastBlack) {
    lastBlack = v
    blackEl.value.style.opacity = v.toFixed(3)
  }
}

// pausa di buio -> cambio stanza -> dissolvenza dal nero
function endingStep(dt) {
  if (mode === 'hold') {
    holdT += dt
    const fadeLen = Math.min(0.8, p.holdSeconds)
    const into = holdT - (p.holdSeconds - fadeLen)
    const out = smooth(holdT / p.holdSeconds)
    applyNight(1, out)
    setBlack(smooth(into / fadeLen))
    if (holdT >= p.holdSeconds && !swapPromise) swapPromise = swapToNight()
  } else if (mode === 'night3' && revealT >= 0) {
    revealT += dt
    const k = smooth(revealT / p.revealSeconds)
    setBlack(1 - k)
    if (revealT >= p.revealSeconds) {
      revealT = -1
      setBlack(0)
    }
  }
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
    const old = fogLayer
    setTimeout(() => {
      old?.dispose()
      if (fogLayer === old) fogLayer = null
    }, 600)
    playLivello2()
  }
}

// a nebbia dissolta: narrazione del Livello 02, poi il cilindro diventa interattivo
async function playLivello2() {
  narrating = true
  startDolly(performance.now())
  sendState() // hint 'Ascolta…'
  await props.voice.play('livello2')
  if (unmounted) return
  narrating = false
  finishDollyQuick(performance.now())
  maybeActivate()
}

// --- FASE 05: risalita luminosa ---
let riseT = -1
let riseDone = false
let offRiseHook = null

function startRise() {
  if (riseT >= 0 || unmounted || !scene) return
  riseT = 0
  const net = props.net
  chiusuraDone = false
  props.voice.play('chiusura').then(() => (chiusuraDone = true)) // sul telefono parte prima di 'fine' (l'audio continua anche a sessione conclusa)
  net.send({ t: 'phase', phase: 'fine' })
  net.send({ t: 'hint', text: 'Grazie per la visita' })
  net.send({ t: 'vibrate', pattern: [200, 80, 200] })
  counterOn.value = false
  // nuovo strato di nebbia (quello della transizione e' stato eliminato), che parte invisibile e sale con la risalita
  if (fogEl.value) {
    fogEl.value.style.transition = 'none'
    fogEl.value.style.display = ''
    fogEl.value.style.opacity = '0'
  }
  if (!fogLayer) fogLayer = createFogLayer(fogEl.value, fogParams)
  // gancio registrato dopo quello di Stadio3: gira dopo di lui e sovrappone salita e inclinazione alla posa
  offRiseHook = scene.onFrame(() => {
    const k = smooth(riseT / chiusura.riseSeconds)
    scene.camera.position.y += chiusura.lift * k
    scene.camera.rotation.x += chiusura.tilt * k * (reduce ? 0.4 : 1)
  })
}

function riseStep(dt, now) {
  if (riseT < 0) return
  riseT += dt
  const T = chiusura.riseSeconds
  fogLayer?.update(dt, now / 1000, 0, false)
  if (fogEl.value) fogEl.value.style.opacity = smooth((riseT / T) * 1.4).toFixed(3)
  if (riseEl.value) riseEl.value.style.opacity = smooth((riseT - T * 0.3) / (T * 0.7)).toFixed(3)
  // il reset aspetta anche la fine della voce di chiusura
  if (!riseDone && riseT >= T + chiusura.holdWhite && chiusuraDone) {
    riseDone = true
    emit('fine')
  }
}

// didascalia della fase B: barra = avanzamento della notte (la luminosita' segue la velocita'); sfuma quando arriva la notte
function captionStep() {
  const el = capEl.value
  if (!el) return
  const fade = mode === 'play' ? 1 - smooth((night - 0.6) / 0.4) : 0
  el.style.opacity = fade.toFixed(3)
  if (capBar.value) {
    capBar.value.style.transform = `scaleX(${night.toFixed(3)})`
    capBar.value.style.opacity = (0.55 + 0.45 * clamp(Math.abs(omega) / Math.max(0.1, p.speedThreshold), 0, 1)).toFixed(2)
  }
}

function frame(now) {
  raf = requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now

  dollyStep(now)
  if (ready && mode === 'play') {
    logic(dt, now)
    if (phase === 'B' && night >= 1) startHold()
  }
  if (mode !== 'night3') {
    drum?.update(dt)
    if (drumGroup) drumGroup.rotation.y = theta
  }
  if (mode === 'hold') {
    readout.night = 1
    // nessun attrito durante la pausa di buio: la rotazione prosegue e accelera leggermente (+15%/s)
    omega = clamp(omega * Math.exp(0.15 * dt), -40, 40)
    theta += omega * dt
  }
  endingStep(dt)
  captionStep()
  scene?.update(dt, now / 1000, 1, props.stopAt ?? 0.5)
  fogStep(dt, now)
  riseStep(dt, now)
}

// --- Costruzione del cilindro davanti alla camera ---
let drumGroup = null // gruppo che ruota (angolo theta)
let drumIsFinal = false // true: il tamburo e' il nodo ruota_drum di aula_L2

// ?debug&stadio=3: parto direttamente dalla terza stanza (notte), con dissolvenza dal nero
async function buildNight3() {
  await scene.ready
  if (unmounted) return
  setupMoonRoom()
  revealT = 0
  stage3.value = true
}

async function build() {
  await scene.ready
  if (unmounted) return
  const finalDrum = scene.room?.extras?.drum
  if (finalDrum) {
    // modello finale: ruota_drum (con gli oggetti figli) e' gia' nella stanza; camera fissa davanti all'apertura
    drumGroup = finalDrum
    drumIsFinal = true
    theta = Math.PI // l'apertura guarda la camera, VUOTA: il primo swipe porta il ferro
    showObject(-1)
    applyDolly(0) // la camera parte dall'ingresso, dietro le colonne
    collectLights()
    ready = true
    return
  }
  dolly.done = true // segnaposto: la camera resta ferma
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
  collectLights()
  ready = true
}

// posa finale della camera davanti alla ruota (modelli finali): distanza dall'apertura, quota dell'occhio, quota guardata
const wheelCam = { distance: 1.75, eye: 2.05, lookY: 1.72 }
const WHEEL = { x: 0, y: 1.65, z: 1 } // centro del tamburo in aula_L2
// punto di partenza dell'avvicinamento (modificabile dal pannello debug)
const approach = { start: { ...tuning.approach.start }, lookY: tuning.approach.lookY }

// AVVICINAMENTO: e = 0 (ingresso, dietro le colonne) .. 1 (davanti al tamburo)
const dolly = { running: false, done: false, e: 0, t0: 0, dur: 20, sFrom: 0, quickT0: -1, s: 0 }
const easeInOutSine = (x) => -(Math.cos(Math.PI * x) - 1) / 2
function applyDolly(e) {
  if (!scene) return
  dolly.e = e
  const lerp = (a, b) => a + (b - a) * e
  const st = approach.start
  scene.setFixedPose(
    new THREE.Vector3(lerp(st.x, WHEEL.x), lerp(st.y, wheelCam.eye), lerp(st.z, WHEEL.z - wheelCam.distance)),
    new THREE.Vector3(WHEEL.x, lerp(approach.lookY, wheelCam.lookY), WHEEL.z)
  )
}
function startDolly(now) {
  if (!drumIsFinal || dolly.running || dolly.done) return
  dolly.running = true
  dolly.t0 = now
  dolly.dur = Math.max(2, vociById.livello2?.duration || 20)
  dolly.quickT0 = -1
}
// la narrazione e' finita (o saltata) prima dell'arrivo: si completa il movimento in 0,8 s
function finishDollyQuick(now) {
  if (!dolly.running || dolly.quickT0 >= 0) return
  dolly.sFrom = dolly.s
  dolly.quickT0 = now
}
function dollyStep(now) {
  if (!dolly.running) return
  if (dolly.quickT0 >= 0) dolly.s = dolly.sFrom + (1 - dolly.sFrom) * clamp((now - dolly.quickT0) / 800, 0, 1)
  else dolly.s = clamp((now - dolly.t0) / 1000 / dolly.dur, 0, 1)
  applyDolly(easeInOutSine(dolly.s))
  if (dolly.s >= 1) {
    dolly.running = false
    dolly.done = true
    maybeActivate()
  }
}
// il cilindro diventa interattivo solo a narrazione finita E camera arrivata
function maybeActivate() {
  if (active || narrating || !dolly.done || unmounted || mode !== 'play') return
  active = true
  counterOn.value = true
  sendState()
}

// --- Debug ---
async function setupPane() {
  const { Pane } = await import('tweakpane')
  if (unmounted) return
  pane = new Pane({ container: paneHost.value, title: 'Debug' })
  paneRef.value = pane
  const f = pane.addFolder({ title: 'Stadio 2' })
  f.addBinding(p, 'friction', { label: 'Attrito', min: 0.1, max: 4, step: 0.05 })
  f.addBinding(p, 'swipeGain', { label: 'Guadagno swipe', min: 0.5, max: 10, step: 0.1 })
  f.addBinding(p, 'speedThreshold', { label: 'Soglia velocità', min: 1, max: 20, step: 0.5 })
  f.addBinding(p, 'nightRise', { label: 'Salita notte', min: 0.02, max: 2, step: 0.02 })
  f.addBinding(p, 'nightFall', { label: 'Discesa notte', min: 0, max: 1, step: 0.02 })
  f.addBinding(readout, 'omega', { label: 'Velocità', readonly: true, view: 'graph', min: -20, max: 20, interval: 100 })
  f.addBinding(readout, 'night', { label: 'Notte', readonly: true, min: 0, max: 1, format: (v) => v.toFixed(2) })
  f.addBinding(readout, 'seen', { label: 'Visti', readonly: true, min: 0, max: 3, format: (v) => String(v) })
  f.addButton({ title: 'Salta alla fase B' }).on('click', () => skipToB(true))
  f.addButton({ title: 'Salta alla notte' }).on('click', () => {
    if (!active || mode !== 'play') return
    skipToB(true)
    startHold()
  })
  if (!props.direct3) {
    const w = pane.addFolder({ title: 'Camera, ruota e polvere (modelli finali)', expanded: false })
    w.addBinding(wheelCam, 'distance', { label: 'Distanza camera (m)', min: 0.8, max: 5, step: 0.05 }).on('change', () => applyDolly(dolly.e))
    w.addBinding(wheelCam, 'eye', { label: 'Quota occhio (m)', min: 1.2, max: 2.8, step: 0.02 }).on('change', () => applyDolly(dolly.e))
    w.addBinding(wheelCam, 'lookY', { label: 'Quota guardata (m)', min: 1.2, max: 2.4, step: 0.02 }).on('change', () => applyDolly(dolly.e))
    // avvicinamento: posizione di partenza della camera (all'ingresso, dietro le colonne)
    w.addBinding(approach.start, 'x', { label: 'Partenza x (m)', min: -3, max: 3, step: 0.05 }).on('change', () => applyDolly(dolly.e))
    w.addBinding(approach.start, 'y', { label: 'Partenza quota (m)', min: 1, max: 3, step: 0.05 }).on('change', () => applyDolly(dolly.e))
    w.addBinding(approach.start, 'z', { label: 'Partenza z (m)', min: -9.4, max: -1, step: 0.1 }).on('change', () => applyDolly(dolly.e))
    w.addBinding(approach, 'lookY', { label: 'Quota guardata alla partenza (m)', min: 1, max: 2.4, step: 0.02 }).on('change', () => applyDolly(dolly.e))
    const dust = { opacity: aulaConfig.finali.dust.opacity, size: aulaConfig.finali.dust.size }
    const setDust = () => {
      for (const m of scene?.room?.extras?.dustMats || []) {
        m.opacity = dust.opacity
        m.size = dust.size
      }
    }
    w.addBinding(dust, 'opacity', { label: 'Opacità polvere', min: 0, max: 1, step: 0.01 }).on('change', setDust)
    w.addBinding(dust, 'size', { label: 'Dimensione polvere (m)', min: 0.005, max: 0.06, step: 0.001 }).on('change', setDust)
    for (const [i, o] of aulaConfig.finali.wheel.objects.entries()) {
      w.addBinding(o, 'scale', { label: 'Scala oggetto ' + (i + 1), min: 0.5, max: 4, step: 0.05 }).on('change', () => {
        scene?.room?.extras?.objects?.[i]?.children[0]?.scale.setScalar(o.scale)
      })
    }
  }
  props.voice.addToPane(pane)
  const ph = f.addFolder({ title: 'Telefono finto' })
  ph.addButton({ title: 'Apri telefono finto' }).on('click', () => window.open(`/c/${props.code}?debug`, '_blank'))
}

onMounted(() => {
  scene = createAulaScene(aulaEl.value, { reduceMotion: reduce, variant: props.direct3 ? 3 : 2, stopFraction: props.stopAt })
  sceneRef.value = scene
  // solo ?debug: ganci per controllare la scena da console / script di prova (angolo del cilindro, scena)
  if (debug)
    window.__crypta = {
      scene,
      setTheta: (v) => {
        theta = v
        omega = 0
        snapping = false
      },
      get state() {
        return { theta, omega, mode, phase, seenCount, night, active, objNext, rev: !!rev, dolly: dolly.e, dollyDone: dolly.done, nunPlaying }
      },
    }
  offs = [props.net.on('swipe', onSwipe), props.net.on('drag', onDrag), props.net.on('skip', () => skipToB())]
  if (debug) window.addEventListener('keydown', onKey)
  if (props.direct3) {
    narrating = false
    fogDone = true
    if (veil.value) veil.value.style.display = 'none'
    if (fogEl.value) fogEl.value.style.display = 'none'
    setBlack(1)
    buildNight3()
  } else {
    fogLayer = createFogLayer(fogEl.value, fogParams)
    build()
  }
  sendState()
  last = performance.now()
  raf = requestAnimationFrame(frame)
  if (debug) setupPane()
})

onBeforeUnmount(() => {
  unmounted = true
  cancelAnimationFrame(raf)
  offs.forEach((off) => off())
  offRiseHook?.()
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
    <!-- dal basso: aula 3D, velo, nebbia, didascalia, vignettatura notte, nero, QR, debug -->
    <div ref="aulaEl" class="layer"></div>
    <div ref="veil" class="layer veil"></div>
    <div ref="fogEl" class="layer"></div>

    <div ref="vignetteEl" class="layer vignette"></div>
    <Stadio3 v-if="stage3 && sceneRef" :net="net" :voice="voice" :scene="sceneRef" :pane="paneRef" @chiusura="startRise" />

    <!-- badge del livello (2 = sottosuolo, 3 = eco) e, a destra, contatore dei giri -->
    <LevelBadge tone="dark">{{ stage3 ? "Livello 03 · L'Eco" : 'Livello 02 · Sottosuolo' }}</LevelBadge>
    <div v-if="counterOn" class="counter" aria-live="polite">
      <span class="giro">Giro {{ Math.min(3, seenShown + 1) }} / 3</span>
      <span class="dots" aria-hidden="true">
        <i v-for="n in 3" :key="n" :class="{ on: seenShown >= n }"></i>
      </span>
    </div>

    <div v-if="captionOn && stage3 === false" ref="capEl" class="caption" aria-live="polite">
      <span>Gira la ruota sempre più veloce</span>
      <div class="capbar" aria-hidden="true"><i ref="capBar"></i></div>
    </div>

    <div ref="riseEl" class="layer rise"></div>
    <div ref="blackEl" class="layer black"></div>

    <PairCard v-if="!peer && !skipPairing && !finita" :code="code" :ever-paired="everPaired" />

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
.vignette {
  background: radial-gradient(ellipse at center, rgba(2, 4, 12, 0) 45%, rgba(2, 4, 12, 0.85) 100%);
  opacity: 0;
  pointer-events: none;
}
.rise {
  background: rgb(240, 243, 247); /* nebbia bianca della chiusura */
  opacity: 0;
  pointer-events: none;
}
.counter {
  position: absolute;
  right: 28px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 14px 20px;
  color: #f4efe6;
  background: rgba(14, 10, 7, 0.5);
  border: 1.5px solid rgba(244, 239, 230, 0.6);
  border-radius: 14px;
  pointer-events: none;
}
.giro {
  font-size: clamp(12px, 1.2vw, 16px);
  letter-spacing: 0.16em;
  text-transform: uppercase;
  white-space: nowrap;
}
.dots {
  display: flex;
  gap: 10px;
}
.dots i {
  width: 14px;
  height: 14px;
  border: 1.5px solid #f4efe6;
  border-radius: 50%;
  transition: background 0.4s;
}
.dots i.on {
  background: #f4efe6;
}
.caption {
  position: absolute;
  left: 50%;
  bottom: clamp(36px, 9vh, 90px);
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: min(70vw, 560px);
  color: #f4efe6;
  text-align: center;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.75);
  pointer-events: none;
  opacity: 0;
}
.caption span {
  font-family: var(--font-serif);
  font-size: clamp(20px, 2.6vw, 36px);
  letter-spacing: 0.02em;
}
.capbar {
  width: 100%;
  height: 4px;
  overflow: hidden;
  background: rgba(244, 239, 230, 0.22);
  border-radius: 2px;
}
.capbar i {
  display: block;
  height: 100%;
  background: #f4efe6;
  border-radius: 2px;
  transform: scaleX(0);
  transform-origin: left;
}
.black {
  background: #000;
  opacity: 0;
  pointer-events: none;
}
.pane {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 8px;
  width: min(300px, calc(100vw - 16px));
}
</style>

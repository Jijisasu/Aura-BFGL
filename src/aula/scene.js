import * as THREE from 'three'
import { loadRoom } from './loadRoom.js'
import { aulaConfig } from './config.js'
import { beamUniforms } from './pointsReveal.js'
import { createBloom } from './bloom.js'

const easeInOutSine = (x) => -(Math.cos(Math.PI * x) - 1) / 2
const lerp = (a, b, t) => a + (b - a) * t

export function disposeObject(root) {
  root.traverse((o) => {
    o.geometry?.dispose()
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []
    for (const m of mats) {
      for (const v of Object.values(m)) if (v && v.isTexture) v.dispose()
      m.dispose()
    }
    if (o.isInstancedMesh) o.dispose()
  })
}

// Scena Three.js dell'Aula Magna. Il ciclo di rendering e' guidato dal chiamante: update(...) a ogni frame.
//  - ready: Promise risolta quando la stanza (modello o segnaposto) e' pronta
//  - update(dt, time, u, stop): u = avanzamento 0..1 (ease-in-out), stop = frazione del percorso a cui
//    fermarsi. La camera reale insegue il bersaglio con uno smorzamento: scivola, non salta mai.
//  - variant 2 (stadio 2): camera ferma sul punto di arresto dello stadio 1 (o sulla posa di config.variants[2]);
//    stopFraction e' la frazione del percorso 1 dove si e' fermato lo stadio 1. basePose = posa senza dondolio.
export function createAulaScene(container, { reduceMotion = false, variant = 1, stopFraction } = {}) {
  const cfg = aulaConfig
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.setClearColor(cfg.background, 1)
  renderer.domElement.style.display = 'block'
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(cfg.background)
  if (cfg.fog?.density > 0) scene.fog = new THREE.FogExp2(cfg.fog.color, cfg.fog.density)
  const camera = new THREE.PerspectiveCamera(cfg.fov, 1, 0.1, 200)

  const bloom = createBloom(renderer, scene, camera, cfg.bloom?.[variant])

  let path = null
  let f = 0 // posizione attuale sul percorso (0..1), inseguita con smorzamento
  let kind = null
  let basePose = null
  let disposed = false
  const pos = new THREE.Vector3()
  const look = new THREE.Vector3()

  function resize() {
    const w = container.clientWidth || window.innerWidth
    const h = container.clientHeight || window.innerHeight
    renderer.setSize(w, h)
    bloom.setSize(w, h, renderer.getPixelRatio())
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(container)

  function applyPose(frac) {
    const { start, end, lookStart, lookEnd } = path
    pos.set(lerp(start.x, end.x, frac), lerp(start.y, end.y, frac), lerp(start.z, end.z, frac))
    look.set(lerp(lookStart.x, lookEnd.x, frac), lerp(lookStart.y, lookEnd.y, frac), lerp(lookStart.z, lookEnd.z, frac))
  }

  let roomRoot = null
  let extraLights = []
  let currentRoom = null
  let emaDt = 1 / 60
  let lastAdapt = 0
  let curPR = Math.min(window.devicePixelRatio || 1, 2)

  // luci, sfondo e nebbia dei modelli FINALI (vedi config.finali)
  function setupFinalLighting(room, v) {
    const F = cfg.finali
    const L = v === 1 ? F.l1 : v === 2 ? F.l2 : null
    if (!L) {
      // livello 03: solo punti su nero (nessuna luce, nessuna nebbia)
      scene.background = new THREE.Color(0x000000)
      scene.fog = null
      renderer.setClearColor(0x000000, 1)
      renderer.toneMappingExposure = 1
      // i punti escono gia' in valori di schermo (gamma nello shader): l'OutputPass del bloom non deve ritoccarli
      renderer.toneMapping = THREE.NoToneMapping
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace
      return
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.outputColorSpace = THREE.SRGBColorSpace
    scene.background = new THREE.Color(L.background)
    renderer.setClearColor(L.background, 1)
    scene.fog = L.fog?.density > 0 ? new THREE.FogExp2(L.fog.color, L.fog.density) : null
    const hemi = new THREE.HemisphereLight(0xffffff, 0xb8b8b8, L.hemi)
    const sun = new THREE.DirectionalLight(0xffffff, L.sun)
    sun.position.set(3, 12, -6)
    extraLights = [hemi, sun]
    if (v === 2 && L.wheelLight > 0) {
      // faro sulla ruota: illumina gli oggetti nell'apertura
      const pl = new THREE.PointLight(0xffffff, L.wheelLight, 7, 1.6)
      pl.position.set(0.1, 2.3, 0.1)
      extraLights.push(pl)
    }
    scene.add(...extraLights)
  }

  function installRoom(room, v, initial) {
    kind = room.kind
    currentRoom = room
    const fixed = v === 1 ? null : cfg.variants?.[v]?.camera?.[room.kind]
    path = fixed
      ? { start: fixed.pos, end: fixed.pos, lookStart: fixed.look, lookEnd: fixed.look }
      : cfg.camera[room.kind]
    if (initial && v !== 1) f = Math.min(1, Math.max(0, stopFraction ?? cfg.stopFraction))
    roomRoot = room.root
    scene.add(room.root)
    if (room.final) {
      setupFinalLighting(room, v)
    } else if (room.kind === 'model' && v !== 3) {
      // la stanza 3 (notte) riceve le sue luci dal chiamante
      // il modello vero puo' non avere luci: aggiungo un'illuminazione calda di base
      const hemi = new THREE.HemisphereLight(0xfff0d8, 0x6b5440, 1.4)
      const sun = new THREE.DirectionalLight(0xffe6c4, 1.6)
      sun.position.set(6, 12, 8)
      extraLights = [hemi, sun]
      scene.add(hemi, sun)
    }
    applyPose(f)
    basePose = { pos: pos.clone(), look: look.clone() }
    camera.position.copy(pos)
    camera.lookAt(look)
    renderer.render(scene, camera)
  }

  const ready = loadRoom(cfg, variant).then((room) => {
    if (disposed) return disposeObject(room.root)
    installRoom(room, variant, true)
  })

  // Cambio stanza (stadio 2 -> 3): prepara la nuova stanza, poi la scambia di colpo e smaltisce la vecchia.
  function prepareRoom(v) {
    return loadRoom(cfg, v)
  }
  function swapRoom(room, v) {
    if (disposed) return disposeObject(room.root)
    if (roomRoot) {
      scene.remove(roomRoot)
      disposeObject(roomRoot)
      roomRoot = null
    }
    for (const l of extraLights) scene.remove(l)
    extraLights = []
    bloom.setPreset(cfg.bloom?.[v])
    installRoom(room, v, false)
  }

  // sposta la posa fissa della camera (stadi 2 e 3): usato dai pannelli debug
  function setFixedPose(p, l) {
    if (!path) return
    path = { start: p, end: p, lookStart: l, lookEnd: l }
    f = 0
    applyPose(0)
    basePose = { pos: pos.clone(), look: look.clone() }
  }

  // ganci per frame (stadio 3): chiamati dopo la posa della camera e prima del rendering; possono cambiarne l'orientamento
  const frameHooks = new Set()
  function onFrame(fn) {
    frameHooks.add(fn)
    return () => frameHooks.delete(fn)
  }

  function update(dt, time, u, stop) {
    if (disposed || !path) return
    // risoluzione adattiva (solo modelli finali): se i frame durano > ~34 ms si scende di un quarto di pixel ratio (minimo 1)
    emaDt += (dt - emaDt) * 0.04
    if (currentRoom?.final && curPR > 1 && time - lastAdapt > 2 && emaDt > 0.034) {
      curPR = Math.max(1, curPR - 0.25)
      renderer.setPixelRatio(curPR)
      resize()
      lastAdapt = time
      emaDt = 0.02
    }
    beamUniforms.uScale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    beamUniforms.uTime.value = time
    const target = easeInOutSine(Math.min(1, Math.max(0, u))) * Math.min(1, Math.max(0, stop))
    f += (target - f) * (1 - Math.exp(-2.2 * Math.min(dt, 0.1)))
    applyPose(f)
    if (!reduceMotion) {
      const a = cfg.sway.amount
      const s = time * cfg.sway.speed
      pos.x += Math.sin(s) * a
      pos.y += Math.sin(s * 1.6 + 1) * a * 0.7
    }
    camera.position.copy(pos)
    camera.lookAt(look)
    for (const fn of frameHooks) fn(dt, time)
    bloom.render()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    ro.disconnect()
    disposeObject(scene)
    bloom.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }

  return {
    ready,
    prepareRoom,
    swapRoom,
    onFrame,
    setFixedPose,
    get room() {
      return currentRoom
    },
    renderer,
    bloom,
    update,
    dispose,
    scene,
    camera,
    get kind() {
      return kind
    },
    get basePose() {
      return basePose
    },
  }
}

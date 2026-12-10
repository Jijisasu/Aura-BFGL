import * as THREE from 'three'
import { loadRoom } from './loadRoom.js'
import { aulaConfig } from './config.js'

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

  function installRoom(room, v, initial) {
    kind = room.kind
    const fixed = v === 1 ? null : cfg.variants?.[v]?.camera?.[room.kind]
    path = fixed
      ? { start: fixed.pos, end: fixed.pos, lookStart: fixed.look, lookEnd: fixed.look }
      : cfg.camera[room.kind]
    if (initial && v !== 1) f = Math.min(1, Math.max(0, stopFraction ?? cfg.stopFraction))
    roomRoot = room.root
    scene.add(room.root)
    // la stanza 3 (notte) riceve le sue luci dal chiamante
    if (room.kind === 'model' && v !== 3) {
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
    installRoom(room, v, false)
  }

  // ganci per frame (stadio 3): chiamati dopo la posa della camera e prima del rendering; possono cambiarne l'orientamento
  const frameHooks = new Set()
  function onFrame(fn) {
    frameHooks.add(fn)
    return () => frameHooks.delete(fn)
  }

  function update(dt, time, u, stop) {
    if (disposed || !path) return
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
    renderer.render(scene, camera)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    ro.disconnect()
    disposeObject(scene)
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }

  return {
    ready,
    prepareRoom,
    swapRoom,
    onFrame,
    renderer,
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

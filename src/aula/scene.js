import * as THREE from 'three'
import { loadRoom } from './loadRoom.js'
import { aulaConfig } from './config.js'

const easeInOutSine = (x) => -(Math.cos(Math.PI * x) - 1) / 2
const lerp = (a, b, t) => a + (b - a) * t

function disposeObject(root) {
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
export function createAulaScene(container, { reduceMotion = false } = {}) {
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

  const ready = loadRoom(cfg).then((room) => {
    if (disposed) return disposeObject(room.root)
    kind = room.kind
    path = cfg.camera[room.kind]
    scene.add(room.root)
    if (room.kind === 'model') {
      // il modello vero puo' non avere luci: aggiungo un'illuminazione calda di base
      scene.add(new THREE.HemisphereLight(0xfff0d8, 0x6b5440, 1.4))
      const sun = new THREE.DirectionalLight(0xffe6c4, 1.6)
      sun.position.set(6, 12, 8)
      scene.add(sun)
    }
    camera.position.set(path.start.x, path.start.y, path.start.z)
    camera.lookAt(path.lookStart.x, path.lookStart.y, path.lookStart.z)
    renderer.render(scene, camera)
  })

  function update(dt, time, u, stop) {
    if (disposed || !path) return
    const target = easeInOutSine(Math.min(1, Math.max(0, u))) * Math.min(1, Math.max(0, stop))
    f += (target - f) * (1 - Math.exp(-2.2 * Math.min(dt, 0.1)))
    const { start, end, lookStart, lookEnd } = path
    pos.set(lerp(start.x, end.x, f), lerp(start.y, end.y, f), lerp(start.z, end.z, f))
    look.set(lerp(lookStart.x, lookEnd.x, f), lerp(lookStart.y, lookEnd.y, f), lerp(lookStart.z, lookEnd.z, f))
    if (!reduceMotion) {
      const a = cfg.sway.amount
      const s = time * cfg.sway.speed
      pos.x += Math.sin(s) * a
      pos.y += Math.sin(s * 1.6 + 1) * a * 0.7
    }
    camera.position.copy(pos)
    camera.lookAt(look)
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

  return { ready, update, dispose, get kind() { return kind } }
}

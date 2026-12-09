import * as THREE from 'three'
import { createFog } from './fog.js'

const CAM_Z = 10
const FOV = 50
// Secondi di soffio pieno necessari per arrivare al 100% di avanzamento;
// oltre il 50% la dissolvenza diventa irreversibile.
const FULL_BLOW_SECONDS = 3
const POINT_OF_NO_RETURN = 0.5

// Scena Three.js con solo la nebbia a schermo intero (camera fissa, sfondo trasparente).
// params: { threshold, force, count, opacity, returnSpeed } (modificabile dal pannello debug)
// hooks: { onFrame({level, blow, progress}), onCleared() }
export function createFogIntro(container, params, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  container.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
  camera.position.set(0, 0, CAM_Z)

  const fog = createFog()
  scene.add(fog.group)

  function resize() {
    const w = container.clientWidth || window.innerWidth
    const h = container.clientHeight || window.innerHeight
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    // dimensioni dell'area visibile sul piano z = 0
    const vh = 2 * Math.tan((FOV * Math.PI) / 360) * CAM_Z
    fog.layout(vh * camera.aspect, vh)
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(container)

  let micLevel = 0
  let gustUntil = 0
  let progress = 0
  let dissolving = false
  let finished = false
  let raf = 0
  let last = performance.now()

  function startDissolve() {
    dissolving = true
    fog.dissolve()
  }

  function frame(now) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    const sim = now < gustUntil ? 0.9 : 0
    const level = Math.max(micLevel, sim)
    // calibrazione del soffio: invariata
    const s = Math.min(1, Math.max(0, (level - params.threshold) / Math.max(0.05, (1 - params.threshold) * 0.6)))

    // avanzamento cumulativo (non scende mai); oltre il 50% scatta la dissolvenza
    if (!dissolving) {
      progress = Math.min(1, progress + (s * dt) / FULL_BLOW_SECONDS)
      if (progress >= POINT_OF_NO_RETURN) startDissolve()
    }

    const done = fog.update(dt, now / 1000, s, params)
    renderer.render(scene, camera)
    hooks.onFrame?.({ level, blow: s, progress })

    if (done && !finished) {
      finished = true
      cancelAnimationFrame(raf)
      hooks.onCleared?.()
    }
  }
  raf = requestAnimationFrame(frame)

  return {
    setMicLevel(v) {
      micLevel = v
    },
    gust(ms = 1800) {
      gustUntil = performance.now() + ms
    },
    // dissolve la nebbia senza soffio (es. "Entra comunque")
    dissolve: startDissolve,
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      fog.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}

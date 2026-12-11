import * as THREE from 'three'
import { createFog } from './fog.js'

// valori di partenza della nebbia (fitta e granulosa); li usano lo stadio 1 e la transizione dello stadio 2
// residual = quota di nebbia che resta (e si muove) a nebbia "aperta"
export const fogDefaults = { force: 1, count: 540, opacity: 0.55, returnSpeed: 0.4, residual: 0.1 }

const CAM_Z = 10
const FOV = 50

// Strato di nebbia a schermo intero: canvas trasparente da mettere sopra la scena dell'aula.
// params: { force, count, opacity, returnSpeed } (modificabile dal pannello debug)
// Il ciclo di rendering e' del chiamante: update(...) a ogni frame.
export function createFogLayer(container, params) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.domElement.style.display = 'block'
  container.appendChild(renderer.domElement)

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
    // pixel (del buffer di disegno) per unita' di scena a distanza 1: serve alla dimensione dei granelli
    const px = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan((FOV * Math.PI) / 360))
    fog.layout(vh * camera.aspect, vh, px)
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(container)

  return {
    // s: forza del soffio 0..1; closing: richiusura decisa (fine stadio); hold: nebbia aperta con il solo residuo che si muove
    update(dt, time, s, closing, hold = false) {
      fog.update(dt, time, s, params, closing, hold)
      renderer.render(scene, camera)
    },
    // 0 = nebbia piena, 1 = aperta
    get clear() {
      return fog.clear
    },
    dispose() {
      ro.disconnect()
      fog.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}

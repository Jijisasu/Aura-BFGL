import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createTerrain, createTowers } from './mountain.js'
import { createFog, MAX_FOG } from './fog.js'

function skyTexture() {
  const cv = document.createElement('canvas')
  cv.width = 8
  cv.height = 256
  const ctx = cv.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#a9c0d8')
  g.addColorStop(0.55, '#cfdbe6')
  g.addColorStop(1, '#e6e8e4')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 8, 256)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// params: { threshold, force, count, opacity, returnSpeed, rotSpeed } (oggetto modificabile dal pannello)
export function createTitano(container, params, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  container.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.touchAction = 'none'

  const scene = new THREE.Scene()
  scene.background = skyTexture()
  scene.fog = new THREE.FogExp2(0xcdd9e3, 0.02)

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200)
  camera.position.set(6, 5.5, 13)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, 1.8, 0)
  controls.enableDamping = true
  controls.enablePan = false
  controls.minDistance = 7
  controls.maxDistance = 24
  controls.maxPolarAngle = Math.PI * 0.49
  controls.autoRotate = true
  controls.update()

  // luci
  scene.add(new THREE.HemisphereLight(0xdbe8f5, 0x6f7a5a, 1.1))
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.6)
  sun.position.set(-7, 10, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const sc = sun.shadow.camera
  sc.left = -10
  sc.right = 10
  sc.top = 8
  sc.bottom = -8
  sc.near = 1
  sc.far = 35
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  scene.add(sun)

  // terreno e torri
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(60, 48),
    new THREE.MeshStandardMaterial({ color: 0x6a8049, roughness: 1, flatShading: true })
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.03
  ground.receiveShadow = true
  scene.add(ground)
  scene.add(createTerrain(), createTowers())

  // nebbia
  const fog = createFog()
  scene.add(fog.group)

  function resize() {
    const w = container.clientWidth || window.innerWidth
    const h = container.clientHeight || window.innerHeight
    renderer.setSize(w, h)
    const aspect = w / h
    camera.aspect = aspect
    // in verticale allarghiamo il campo visivo per far stare la cresta
    camera.fov = aspect >= 1 ? 50 : Math.min(78, (2 * Math.atan(Math.tan((25 * Math.PI) / 180) / aspect) * 180) / Math.PI)
    camera.updateProjectionMatrix()
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(container)
  window.addEventListener('resize', resize)

  let micLevel = 0
  let hold = false
  let gustUntil = 0
  let raf = 0
  let last = performance.now()
  let smoothedBlow = 0

  function frame(now) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    const sim = hold || now < gustUntil ? 0.9 : 0
    const level = Math.max(micLevel, sim)
    const s = Math.min(1, Math.max(0, (level - params.threshold) / Math.max(0.05, (1 - params.threshold) * 0.6)))
    smoothedBlow = s

    controls.autoRotate = params.rotSpeed > 0
    controls.autoRotateSpeed = params.rotSpeed
    controls.update(dt)

    fog.update(dt, now / 1000, s, params)

    // nebbia esponenziale legata alla stessa "quantità di nebbia"
    const amount = (Math.min(MAX_FOG, params.count) / MAX_FOG) * Math.min(1.5, params.opacity / 0.3)
    scene.fog.density = 0.008 + 0.034 * amount * (1 - 0.9 * fog.clear)

    renderer.render(scene, camera)
    hooks.onFrame?.({ level, blow: smoothedBlow, threshold: params.threshold })
  }
  raf = requestAnimationFrame(frame)

  return {
    setMicLevel(v) {
      micLevel = v
    },
    setHold(b) {
      hold = b
    },
    gust(ms = 1600) {
      gustUntil = performance.now() + ms
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('resize', resize)
      controls.dispose()
      fog.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

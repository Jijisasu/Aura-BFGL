import * as THREE from 'three'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function vnoise(x, z) {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const fx = x - xi
  const fz = z - zi
  const u = fx * fx * (3 - 2 * fx)
  const v = fz * fz * (3 - 2 * fz)
  const a = hash(xi, zi)
  const b = hash(xi + 1, zi)
  const c = hash(xi, zi + 1)
  const d = hash(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
function fbm(x, z) {
  return vnoise(x, z) * 0.55 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.15
}

// Altezza del terreno: cresta allungata lungo X, falesia ripida verso +Z, pendio dolce verso -Z.
export function heightAt(x, z) {
  const taper = 1 - smooth(3.0, 6.6, Math.abs(x))
  const zw = z + (fbm(x * 0.6 + 10, 3.3) - 0.5) * 0.6 // bordo della falesia irregolare
  let p
  if (zw < 0) {
    p = Math.exp(-Math.pow(zw / 2.2, 2)) * (1 - smooth(2.0, 3.8, -zw))
  } else {
    p = 1 - smooth(0.3, 1.0, zw) // scarpata quasi verticale
  }
  const base = 3.0 * p * Math.pow(taper, 0.8)
  const rough = (fbm(x * 1.4, z * 1.4) - 0.5) * 0.8
  const streaks = (vnoise(x * 6, z * 0.9) - 0.5) * 0.5 * smooth(0.2, 0.9, zw) * (1 - smooth(0.9, 1.4, zw))
  const k = Math.min(1, base * 1.2)
  return Math.max(0, base + (rough + streaks) * k)
}

export function createTerrain() {
  const W = 14
  const D = 8
  const geo = new THREE.PlaneGeometry(W, D, 150, 86)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i) - 0.5 // piano z da -4.5 a 3.5
    pos.setXYZ(i, x, heightAt(x, z), z)
  }
  geo.computeVertexNormals()

  const nrm = geo.attributes.normal
  const colors = new Float32Array(pos.count * 3)
  const grass = new THREE.Color(0x5f7a46)
  const grass2 = new THREE.Color(0x7d8f55)
  const rock = new THREE.Color(0x9b9386)
  const rockDark = new THREE.Color(0x77706a)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i)
    const steep = 1 - nrm.getY(i)
    const n = hash(pos.getX(i) * 3.1, pos.getZ(i) * 3.1)
    const t = Math.max(smooth(0.12, 0.4, steep), smooth(1.4, 2.8, h) * 0.55)
    c.copy(grass).lerp(grass2, n * 0.8)
    const r = rock.clone().lerp(rockDark, smooth(0.35, 0.8, steep) * 0.8 + n * 0.25)
    c.lerp(r, t)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

const stone = new THREE.MeshStandardMaterial({ color: 0xcfc3ab, flatShading: true, roughness: 0.9 })
const stoneDark = new THREE.MeshStandardMaterial({ color: 0xb2a68f, flatShading: true, roughness: 0.95 })

function makeTower(w, h, x, z) {
  const g = new THREE.Group()
  const hs = w * 0.9
  let minY = Infinity
  for (const dx of [-hs, hs]) for (const dz of [-hs, hs]) minY = Math.min(minY, heightAt(x + dx, z + dz))
  const baseY = minY - 0.2
  const total = h + 0.2

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w * 1.35, 0.35, w * 1.35), stoneDark)
  plinth.position.y = baseY + 0.17
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, total, w), stone)
  body.position.y = baseY + total / 2
  const corbel = new THREE.Mesh(new THREE.BoxGeometry(w * 1.3, 0.14, w * 1.3), stoneDark)
  corbel.position.y = baseY + total + 0.07
  g.add(plinth, body, corbel)

  // merli: 8 blocchi lungo il perimetro
  const a = w * 0.56
  const m = w * 0.3
  const mh = Math.max(0.12, w * 0.4)
  const topY = baseY + total + 0.14
  for (const [mx, mz] of [
    [-a, -a], [0, -a], [a, -a],
    [-a, 0], [a, 0],
    [-a, a], [0, a], [a, a],
  ]) {
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(m, mh, m), stone)
    merlon.position.set(mx, topY + mh / 2, mz)
    g.add(merlon)
  }
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  g.position.set(x, 0, z)
  return g
}

// Guaita (est), Cesta (la più alta, al centro), Montale (la più piccola, a ovest)
export function createTowers() {
  const g = new THREE.Group()
  g.add(makeTower(0.6, 1.15, -3.0, -0.2)) // Guaita
  g.add(makeTower(0.46, 1.0, 0.3, -0.25)) // Cesta
  g.add(makeTower(0.34, 0.75, 3.0, -0.2)) // Montale
  return g
}

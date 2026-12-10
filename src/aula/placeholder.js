import * as THREE from 'three'

// Aula Magna segnaposto, procedurale e low-poly.
// Sistema di coordinate: ingresso a z = +22, palco a z = -22, corridoio centrale lungo z, y verso l'alto.
// Le file di sedili salgono verso l'ingresso (z crescente).

const W = 18 // larghezza
const L = 44 // lunghezza
const H = 9 // altezza
const HW = W / 2

const ROWS = 12
const ROW_DEPTH = 1.0
const TIER = 0.12 // dislivello tra due file
const ROW_Z0 = -6 // z di inizio della prima fila (vicino al palco)
const AISLE_HALF = 1.3
const SEATS = 9
const SEAT_PITCH = 0.78

const std = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...extra })

function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  m.position.set(x, y, z)
  return m
}

export function buildPlaceholder() {
  const group = new THREE.Group()
  const dummy = new THREE.Object3D()

  // --- Pavimento, pareti, soffitto ---
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), std(0x7b5a3d))
  floor.rotation.x = -Math.PI / 2
  group.add(floor)

  const plaster = std(0xd9c9ad)
  group.add(box(0.2, H, L, plaster, -(HW + 0.1), H / 2, 0))
  group.add(box(0.2, H, L, plaster, HW + 0.1, H / 2, 0))
  group.add(box(W, H, 0.2, plaster, 0, H / 2, L / 2 + 0.1)) // parete ingresso
  group.add(box(W, H, 0.2, plaster, 0, H / 2, -(L / 2 + 0.1))) // parete palco
  group.add(box(W + 0.4, 0.2, L + 0.4, std(0xcbb895), 0, H + 0.1, 0))

  // zoccolo in legno
  const wood = std(0x5a3e2a)
  group.add(box(0.3, 2.4, L, wood, -(HW - 0.1), 1.2, 0))
  group.add(box(0.3, 2.4, L, wood, HW - 0.1, 1.2, 0))

  // porta d'ingresso
  group.add(box(3, 3.4, 0.15, std(0x3b2a1e), 0, 1.7, L / 2 - 0.05))

  // lesene e travi del soffitto (istanziate)
  const zs = []
  for (let z = -20; z <= 20; z += 5) zs.push(z)
  const pilasters = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, H, 0.6), std(0xcdbb9c), zs.length * 2)
  zs.forEach((z, i) => {
    dummy.position.set(-(HW - 0.25), H / 2, z)
    dummy.updateMatrix()
    pilasters.setMatrixAt(i * 2, dummy.matrix)
    dummy.position.set(HW - 0.25, H / 2, z)
    dummy.updateMatrix()
    pilasters.setMatrixAt(i * 2 + 1, dummy.matrix)
  })
  group.add(pilasters)

  const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(W, 0.35, 0.5), std(0x4d3826), zs.length)
  zs.forEach((z, i) => {
    dummy.position.set(0, H - 0.2, z)
    dummy.updateMatrix()
    beams.setMatrixAt(i, dummy.matrix)
  })
  group.add(beams)

  // finestre luminose tra le lesene
  const winZ = []
  for (let z = -17.5; z <= 17.5; z += 5) winZ.push(z)
  const windows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2.2, 3.4),
    new THREE.MeshBasicMaterial({ color: 0xffe6bd }),
    winZ.length * 2
  )
  winZ.forEach((z, i) => {
    dummy.scale.setScalar(1)
    dummy.position.set(-(HW - 0.02), 5.6, z)
    dummy.rotation.set(0, Math.PI / 2, 0)
    dummy.updateMatrix()
    windows.setMatrixAt(i * 2, dummy.matrix)
    dummy.position.set(HW - 0.02, 5.6, z)
    dummy.rotation.set(0, -Math.PI / 2, 0)
    dummy.updateMatrix()
    windows.setMatrixAt(i * 2 + 1, dummy.matrix)
  })
  dummy.rotation.set(0, 0, 0)
  group.add(windows)

  // --- Corridoio centrale (rampa) ---
  const rise = ROWS * TIER
  const run = ROWS * ROW_DEPTH
  const slope = Math.atan2(rise, run)
  const aisleLen = Math.hypot(run, rise)
  const aisle = box(AISLE_HALF * 2, 0.1, aisleLen, std(0x6e5a48), 0, rise / 2 - 0.05, ROW_Z0 + run / 2)
  aisle.rotation.x = -slope
  group.add(aisle)

  // piattaforma d'ingresso, in cima alle file
  group.add(box(W, rise, L / 2 + 0.01 - (ROW_Z0 + run), std(0x4a382a), 0, rise / 2, (L / 2 + ROW_Z0 + run) / 2))

  // --- Gradoni e sedili (InstancedMesh) ---
  const sideW = HW - AISLE_HALF
  const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0x5b4636), ROWS * 2)
  const count = ROWS * 2 * SEATS
  const seatMat = std(0x7a2e2e)
  const seatBase = new THREE.InstancedMesh(new THREE.BoxGeometry(0.58, 0.08, 0.5), seatMat, count)
  const seatBack = new THREE.InstancedMesh(new THREE.BoxGeometry(0.58, 0.55, 0.08), seatMat, count)
  const seatFoot = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.45, 0.4), std(0x2b2420), count)
  const tint = new THREE.Color()
  let si = 0
  let ti = 0
  for (let r = 0; r < ROWS; r++) {
    const zc = ROW_Z0 + r * ROW_DEPTH + ROW_DEPTH / 2
    const top = (r + 1) * TIER
    for (const side of [-1, 1]) {
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(sideW, top, ROW_DEPTH)
      dummy.position.set(side * (AISLE_HALF + sideW / 2), top / 2, zc)
      dummy.updateMatrix()
      steps.setMatrixAt(ti++, dummy.matrix)
      dummy.scale.setScalar(1)
      for (let k = 0; k < SEATS; k++) {
        const x = side * (AISLE_HALF + 0.5 + k * SEAT_PITCH)
        dummy.position.set(x, top + 0.45, zc)
        dummy.updateMatrix()
        seatBase.setMatrixAt(si, dummy.matrix)
        dummy.position.set(x, top + 0.45 + 0.3, zc + 0.23)
        dummy.updateMatrix()
        seatBack.setMatrixAt(si, dummy.matrix)
        dummy.position.set(x, top + 0.225, zc + 0.03)
        dummy.updateMatrix()
        seatFoot.setMatrixAt(si, dummy.matrix)
        tint.setScalar(0.9 + Math.random() * 0.2)
        seatBase.setColorAt(si, tint)
        seatBack.setColorAt(si, tint)
        si++
      }
    }
  }
  group.add(steps, seatBase, seatBack, seatFoot)

  // --- Palco ---
  const stageZ = -L / 2 + 3.75
  group.add(box(W - 0.2, 0.9, 7.5, std(0x6a4a30), 0, 0.45, stageZ))
  group.add(box(W - 0.2, 0.45, 0.8, std(0x5a3e2a), 0, 0.225, stageZ + 4.1)) // gradino davanti

  // schermo
  group.add(box(9.6, 5.4, 0.1, std(0x2a2018), 0, 4.2, -L / 2 + 0.1))
  group.add(
    box(9, 4.8, 0.1, std(0xf1ead8, { emissive: 0xf1ead8, emissiveIntensity: 0.55 }), 0, 4.2, -L / 2 + 0.17)
  )
  // tende ai lati
  const drape = std(0x6b2a2a)
  group.add(box(1.8, 7.5, 0.35, drape, -6.4, 4.65, -L / 2 + 0.3))
  group.add(box(1.8, 7.5, 0.35, drape, 6.4, 4.65, -L / 2 + 0.3))
  group.add(box(W - 0.4, 0.9, 0.4, drape, 0, 8.1, -L / 2 + 0.3))

  // leggio
  const lectern = new THREE.Group()
  lectern.position.set(3.4, 0.9, -17)
  lectern.add(box(0.8, 1.1, 0.6, std(0x3b2a1e), 0, 0.55, 0))
  const lecternTop = box(0.95, 0.06, 0.7, std(0x4a3626), 0, 1.15, 0)
  lecternTop.rotation.x = -0.25
  lectern.add(lecternTop)
  group.add(lectern)

  // tavolo dei relatori
  group.add(box(4.2, 0.78, 0.9, std(0x4a3626), -3.4, 0.9 + 0.39, -18.4))

  // --- Luci ---
  const lights = []
  group.add(new THREE.HemisphereLight(0xfff0d8, 0x5a4636, 1.1))

  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0 })
  const lampGeo = new THREE.IcosahedronGeometry(0.32, 0)
  const cordGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.4, 4)
  for (const z of [-11, -1, 9, 17]) {
    const p = new THREE.PointLight(0xffd9a0, 90, 0, 2)
    p.position.set(0, 7.4, z)
    group.add(p)
    lights.push(p)
    const lamp = new THREE.Mesh(lampGeo, lampMat)
    lamp.position.copy(p.position)
    group.add(lamp)
    const cord = new THREE.Mesh(cordGeo, std(0x222222))
    cord.position.set(0, 8.3, z)
    group.add(cord)
  }

  const spot = new THREE.SpotLight(0xfff2dc, 420, 0, 0.55, 0.6, 2)
  spot.position.set(0, 8.4, -9)
  spot.target.position.set(0, 1.2, -18)
  group.add(spot, spot.target)
  const fill = new THREE.PointLight(0xffe0b0, 70, 0, 2)
  fill.position.set(0, 5, -16)
  group.add(fill)

  return group
}

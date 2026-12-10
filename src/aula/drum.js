import * as THREE from 'three'

// Cilindro (tamburo) segnaposto con 3 scomparti da 120 gradi. Asse verticale Y, centrato nell'origine.
// Lo scomparto i e' centrato sulla direzione (sin(i*120deg), 0, cos(i*120deg)): con rotation.y = 0
// lo scomparto 0 guarda verso +Z (la camera). Pareti esterne in vetro trasparente, divisori opachi:
// il contenuto di ogni scomparto si vede dal davanti.
export const STEP = (Math.PI * 2) / 3

export function createDrum({ radius = 1.1, height = 2.2 } = {}) {
  const group = new THREE.Group()
  const spinners = []

  const body = new THREE.MeshStandardMaterial({ color: 0x4a3b2e, roughness: 0.55, metalness: 0.35 })
  const wall = new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: 0.8 })
  const glass = new THREE.MeshStandardMaterial({
    color: 0xcfe3ee,
    roughness: 0.1,
    transparent: true,
    opacity: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  })

  // basi
  for (const y of [-height / 2, height / 2]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.06, radius + 0.06, 0.1, 48), body)
    cap.position.y = y
    group.add(cap)
  }

  const items = [
    { color: 0xe4572e, geo: new THREE.SphereGeometry(0.38, 32, 20) },
    { color: 0x2ec4b6, geo: new THREE.BoxGeometry(0.62, 0.62, 0.62) },
    { color: 0x9b5de5, geo: new THREE.TorusKnotGeometry(0.28, 0.09, 96, 14) },
  ]

  for (let i = 0; i < 3; i++) {
    const phi = i * STEP
    const sx = Math.sin(phi)
    const cz = Math.cos(phi)

    // parete esterna trasparente dello scomparto
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, height, 24, 1, true, phi - STEP / 2, STEP),
      glass
    )
    shell.renderOrder = 2
    group.add(shell)

    // divisore radiale a +60 gradi
    const divider = new THREE.Group()
    divider.rotation.y = phi + STEP / 2
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.05, height, radius), wall)
    plate.position.z = radius / 2
    divider.add(plate)
    group.add(divider)

    // oggetto dello scomparto
    const it = items[i]
    const mat = new THREE.MeshStandardMaterial({
      color: it.color,
      roughness: 0.35,
      metalness: 0.15,
      emissive: it.color,
      emissiveIntensity: 0.18,
    })
    const mesh = new THREE.Mesh(it.geo, mat)
    mesh.position.set(sx * radius * 0.58, 0, cz * radius * 0.58)
    group.add(mesh)
    spinners.push({ mesh, speed: 0.5 + i * 0.15, tilt: 0.3 * i })

    // luce interna colorata, cosi' ogni scomparto si legge bene
    const light = new THREE.PointLight(it.color, 7, 3.6, 2)
    light.position.set(sx * radius * 0.32, height * 0.3, cz * radius * 0.32)
    group.add(light)
  }

  return {
    group,
    update(dt) {
      for (const s of spinners) {
        s.mesh.rotation.y += s.speed * dt
        s.mesh.rotation.x = Math.sin(s.mesh.rotation.y * 0.7) * 0.25 + s.tilt
      }
    },
  }
}

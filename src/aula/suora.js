import * as THREE from 'three'

// Suora segnaposto: sagoma scura (tunica a campana, spalle, braccia giunte, testa con velo svasato).
// Origine ai piedi, rivolta verso +Z. Un materiale solo per suora, cosi' il bagliore e' individuale.
export function buildSuora(color = 0x07070a) {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 1,
    metalness: 0,
    emissive: 0xffb877,
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
  })
  const g = new THREE.Group()
  const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)

  // tunica lunga
  g.add(new THREE.Mesh(lathe([[0, 0], [0.34, 0], [0.33, 0.05], [0.27, 0.5], [0.2, 0.95], [0.17, 1.2], [0.19, 1.32], [0, 1.36]]), mat))
  // spalle
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), mat)
  shoulders.scale.set(1.35, 0.5, 0.8)
  shoulders.position.y = 1.34
  g.add(shoulders)
  // testa
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), mat)
  head.position.set(0, 1.58, 0.01)
  g.add(head)
  // velo: cappuccio che si svasa fino alle spalle
  g.add(new THREE.Mesh(lathe([[0, 1.74], [0.1, 1.72], [0.15, 1.63], [0.19, 1.47], [0.26, 1.32], [0.3, 1.2], [0.24, 1.2]]), mat))
  // braccia giunte
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.36, 8), mat)
    arm.position.set(s * 0.14, 1.14, 0.08)
    arm.rotation.set(-0.55, 0, s * 0.3)
    g.add(arm)
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), mat)
    hand.position.set(s * 0.05, 0.98, 0.2)
    g.add(hand)
  }
  return { group: g, materials: [mat] }
}

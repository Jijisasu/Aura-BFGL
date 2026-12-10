import * as THREE from 'three'
import { buildSuora } from './suora.js'

// Santa Chiara segnaposto: la sagoma della suora, ma piu' alta, con veste e velo avorio, un'aureola (anello sottile
// luminoso dietro la testa) e una luce calda. Origine ai piedi, rivolta verso +Z.
// Ritorna { group (figura: scalabile/sostituibile), materials (con emissivo), halo (Mesh), haloMat, light (PointLight) }.
// halo e light stanno FUORI da group, nel sistema di coordinate dei piedi (gia' scalate), cosi' restano anche se il
// gruppo viene sostituito da un modello .glb.
export function buildSantaChiara(def) {
  const built = buildSuora(def.color)
  for (const m of built.materials) {
    m.roughness = 0.9
    m.emissive.set(def.glowColor)
  }
  built.group.scale.setScalar(def.scale)

  const headY = 1.6 * def.scale
  const haloMat = new THREE.MeshBasicMaterial({
    color: def.haloColor,
    transparent: true,
    opacity: 0,
    toneMapped: false,
    fog: false,
    depthWrite: false,
  })
  const r = def.haloRadius * def.scale
  const halo = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012 * def.scale, 8, 64), haloMat)
  halo.position.set(0, headY + 0.1 * def.scale, -0.14 * def.scale) // dietro la testa, ruotato verso la camera (+Z)

  const light = new THREE.PointLight(def.lightColor, 0, def.lightDistance, 2)
  light.position.set(0, headY, 0.9) // davanti al volto, cosi' illumina la veste

  return { group: built.group, materials: built.materials, halo, haloMat, light }
}

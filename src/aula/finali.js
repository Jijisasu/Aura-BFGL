import * as THREE from 'three'
import { loadGlb } from './loadRoom.js'
import { applyToPoints, applyDust, createRevealMaterial } from './pointsReveal.js'
import { aulaConfig } from './config.js'

// Modelli FINALI (public/models/finali/): vedi README e docs/LEGGIMI-modellatore.md.
// Ogni funzione ritorna { root, kind: 'model', extras } oppure null se il file principale non e' utilizzabile
// (allora loadRoom ripiega sul segnaposto). I file secondari (polvere, oggetti, fantasmi) sono facoltativi.

const U = aulaConfig.finali.url
const rad = (d) => (d * Math.PI) / 180

// materiali speciali dei GLB di mesh: lightshafts additivi, edera a cutout, vetro/trasparenze senza scrittura di profondita'
function fixMaterials(root) {
  root.traverse((o) => {
    if (!o.isMesh) return
    const list = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of list) {
      if (m.name === 'shaft_L2') {
        m.blending = THREE.AdditiveBlending
        m.transparent = true
        m.depthWrite = false
        m.side = THREE.DoubleSide
        m.fog = false
        o.renderOrder = 4
      } else if (m.name === 'ivy_L2') {
        m.alphaTest = m.alphaTest || 0.5
        m.transparent = false
        m.side = THREE.DoubleSide
      } else if (m.name === 'vetro_semplice') {
        m.depthWrite = false
      }
    }
  })
}

// ---------------- Livello 01: aula_L1 ----------------
async function buildL1() {
  const root = await loadGlb(U.L1)
  if (!root) return null
  fixMaterials(root)
  return { root, kind: 'model', extras: {} }
}

// Sostituisce SOLO geometria e materiale del tamburo con quelli di ruota_rotante.glb (nodo ruota_drum): il nodo (posizione,
// rotazione, figli = oggetti) resta quello di aula_L2. Il nuovo mesh ha la stessa origine locale e le stesse dimensioni del vecchio
// (+-0,45 x +-0,65 x +-0,45 m, centro nell'origine del nodo). Se il file manca o non e' valido si tiene il tamburo vecchio.
function firstMesh(o) {
  let m = null
  o?.traverse((c) => {
    if (!m && c.isMesh) m = c
  })
  return m
}
function swapDrumMesh(drum, newRoot) {
  try {
    const dst = firstMesh(drum)
    const src = firstMesh(newRoot?.getObjectByName('ruota_drum') || newRoot)
    if (!dst || !src) return
    src.geometry.computeBoundingBox()
    dst.geometry.computeBoundingBox()
    const a = src.geometry.boundingBox
    const b = dst.geometry.boundingBox
    const d = a.min.distanceTo(b.min) + a.max.distanceTo(b.max)
    if (d > 0.05) {
      // origine/scala diversa: si allinea il centro e l'altezza della nuova geometria a quella vecchia
      const ca = a.getCenter(new THREE.Vector3())
      const cb = b.getCenter(new THREE.Vector3())
      const sa = a.getSize(new THREE.Vector3())
      const sb = b.getSize(new THREE.Vector3())
      const k = sb.y / Math.max(1e-6, sa.y)
      src.geometry.translate(-ca.x, -ca.y, -ca.z)
      src.geometry.scale(k, k, k)
      src.geometry.translate(cb.x, cb.y, cb.z)
    }
    const oldGeo = dst.geometry
    const oldMats = Array.isArray(dst.material) ? dst.material : [dst.material]
    dst.geometry = src.geometry
    dst.material = src.material
    oldGeo.dispose()
    for (const m of oldMats) {
      for (const v of Object.values(m)) if (v && v.isTexture) v.dispose()
      m.dispose()
    }
    console.info('[modelli] tamburo sostituito con ruota_rotante.glb')
  } catch (e) {
    console.warn('[modelli] ruota_rotante.glb non utilizzabile, resta il tamburo vecchio:', e?.message || e)
  }
}

// ---------------- Livello 02: aula_L2 + polvere + ruota con gli oggetti ----------------
async function buildL2() {
  const [root, dust, ferro, gomitolo, spezie, newDrum] = await Promise.all([
    loadGlb(U.L2),
    loadGlb(U.L2points),
    loadGlb(U.ferro),
    loadGlb(U.gomitolo),
    loadGlb(U.spezie),
    loadGlb(U.drum),
  ])
  if (!root) return null
  fixMaterials(root)
  const extras = { drum: null, dustMats: [], objects: [] }

  if (dust) {
    extras.dustMats = applyDust(dust, aulaConfig.finali.dust)
    dust.name = 'polvere_L2'
    root.add(dust)
    extras.dust = dust
  }

  // la ruota e' gia' dentro aula_L2: nodo ruota_drum (gira attorno a Y). Gli oggetti diventano figli del tamburo
  const drum = root.getObjectByName('ruota_drum')
  if (drum) {
    extras.drum = drum
    swapDrumMesh(drum, newDrum)
    const w = aulaConfig.finali.wheel
    const src = [ferro, gomitolo, spezie]
    src.forEach((obj, i) => {
      if (!obj) return
      const cfg = w.objects[i]
      const holder = new THREE.Group()
      holder.name = 'scomparto_' + i
      // Il tamburo ha UNA sola apertura (larga ~140 gradi, centrata sul +Z locale) e un ripiano a mezzaluna sullo stesso lato.
      // Si vede UN oggetto alla volta: tutti e 3 stanno nello stesso punto del ripiano, al centro dell'apertura (con
      // theta = PI l'apertura guarda la camera), ma uno solo e' visibile (Stadio2 li accende a turno mentre l'apertura e'
      // girata dall'altra parte).
      holder.position.set(0, w.shelfY, w.radius)
      holder.rotation.y = rad(cfg.rotYDeg || 0)
      holder.visible = false
      obj.scale.setScalar(cfg.scale)
      obj.rotation.x = rad(cfg.tiltXDeg || 0) // il ferro, piatto, si legge male dal davanti: lo si appoggia inclinato verso la camera
      obj.position.y = cfg.lift || 0
      holder.add(obj)
      drum.add(holder)
      extras.objects.push(holder)
    })
  }
  return { root, kind: 'model', extras }
}

// ---------------- Livello 03: punti + occlusore + fantasmi ----------------
async function buildL3() {
  const [pts, shell, ghosts] = await Promise.all([loadGlb(U.L3points), loadGlb(U.L3shell), loadGlb(U.L3ghosts)])
  if (!pts) return null
  const c = aulaConfig.finali.l3
  const root = new THREE.Group()
  const extras = { ghosts: new Map(), roomMats: [], ghostMats: [] }

  extras.roomMats = applyToPoints(pts, () => createRevealMaterial({ base: c.base, gain: c.gain, size: c.size, grow: c.grow }), 1)
  root.add(pts)

  if (shell) {
    // occlusore: scrive solo la profondita', cosi' i punti dietro i muri non si vedono
    shell.traverse((o) => {
      if (!o.isMesh) return
      const list = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of list) {
        m.colorWrite = false
        m.depthWrite = true
        m.side = THREE.DoubleSide
      }
      o.renderOrder = -10
    })
    root.add(shell)
  }

  if (ghosts) {
    const names = ['monaca_01', 'monaca_02', 'monaca_03', 'monaca_04', 'monaca_05', 'monaca_06', 'santa_chiara']
    for (const name of names) {
      const node = ghosts.getObjectByName(name)
      if (!node) continue
      node.removeFromParent()
      const isSanta = name === 'santa_chiara'
      const mats = applyToPoints(
        node,
        () =>
          createRevealMaterial(
            isSanta
              ? { base: c.santa.base, gain: 0.8, size: c.santa.size, grow: 0.1, minPx: 1.5, maxPx: 3.5 }
              : { base: c.ghost.hidden, gain: c.ghost.gain, size: c.ghost.size, grow: 0.4, minPx: 1.4, maxPx: 3.2 }
          ),
        2
      )
      extras.ghostMats.push(...mats)
      extras.ghosts.set(name, { node, mats })
    }
  }
  return { root, kind: 'model', extras }
}

export async function loadFinalRoom(variant) {
  try {
    const r = variant === 1 ? await buildL1() : variant === 2 ? await buildL2() : variant === 3 ? await buildL3() : null
    if (r) r.final = true
    return r
  } catch (e) {
    console.warn('[modelli] stanza finale non utilizzabile:', e?.message || e)
  }
  return null
}

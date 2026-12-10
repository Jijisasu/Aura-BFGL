import * as THREE from 'three'
import { buildPlaceholder } from './placeholder.js'

// Carica /models/aula.glb se esiste, altrimenti costruisce l'aula segnaposto.
// Ritorna { root, kind: 'model' | 'placeholder' }. Non lancia mai: in caso di errore usa il segnaposto.
export async function loadRoom(config) {
  try {
    const res = await fetch(config.modelUrl, { cache: 'no-cache' })
    if (res.ok) {
      const buf = await res.arrayBuffer()
      // L'hosting puo' rispondere con index.html (fallback SPA) al posto di un 404: controllo i 4 byte "glTF"
      const magic = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(4, buf.byteLength)))
      if (magic === 'glTF') {
        const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
        const base = config.modelUrl.slice(0, config.modelUrl.lastIndexOf('/') + 1)
        const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buf, base, resolve, reject))
        const root = new THREE.Group()
        const t = config.modelTransform || {}
        root.add(gltf.scene)
        root.scale.setScalar(t.scale ?? 1)
        root.position.set(t.x ?? 0, t.y ?? 0, t.z ?? 0)
        root.rotation.y = t.rotY ?? 0
        console.info('[aula] modello caricato:', config.modelUrl)
        return { root, kind: 'model' }
      }
    }
  } catch (e) {
    console.warn('[aula] modello non utilizzabile, uso il segnaposto:', e?.message || e)
  }
  return { root: buildPlaceholder(), kind: 'placeholder' }
}

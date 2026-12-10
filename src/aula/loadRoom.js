import * as THREE from 'three'
import { buildPlaceholder } from './placeholder.js'
import { loadFinalRoom } from './finali.js'

// Carica un .glb solo se e' valido: l'hosting puo' rispondere con index.html (fallback SPA) al posto di un 404,
// quindi controllo i 4 byte "glTF". Ritorna un Group con la trasformazione applicata, oppure null. Non lancia mai.
export async function loadGlb(url, transform = {}) {
  try {
    const res = await fetch(url, { cache: 'no-cache' })
    if (res.ok) {
      const buf = await res.arrayBuffer()
      const magic = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(4, buf.byteLength)))
      if (magic === 'glTF') {
        const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
        const base = url.slice(0, url.lastIndexOf('/') + 1)
        const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buf, base, resolve, reject))
        const root = new THREE.Group()
        const t = transform || {}
        root.add(gltf.scene)
        root.scale.setScalar(t.scale ?? 1)
        root.position.set(t.x ?? 0, t.y ?? 0, t.z ?? 0)
        root.rotation.y = t.rotY ?? 0
        console.info('[modelli] caricato:', url)
        return root
      }
    }
  } catch (e) {
    console.warn('[modelli] non utilizzabile (' + url + '):', e?.message || e)
  }
  return null
}

// Carica il modello dell'aula (variante 1 = /models/aula.glb, variante 2 = /models/aula2.glb, vedi config.variants)
// oppure costruisce l'aula segnaposto. Ritorna { root, kind: 'model' | 'placeholder' }. Non lancia mai.
export async function loadRoom(config, variant = 1) {
  // 1) modelli FINALI (public/models/finali/); 2) vecchio modello unico (/models/aula*.glb); 3) aula segnaposto
  if (config.finali?.enabled !== false) {
    const fin = await loadFinalRoom(variant)
    if (fin) return fin
  }
  const src = variant === 1 ? config : { ...config, ...(config.variants?.[variant] || {}) }
  const root = await loadGlb(src.modelUrl, src.modelTransform)
  if (root) return { root, kind: 'model' }
  return { root: buildPlaceholder(), kind: 'placeholder' }
}

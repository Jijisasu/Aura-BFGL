import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'

// clamp: porta il colore a 1 PRIMA del bagliore. Serve ai punti additivi dello stadio 3 (decine di punti sovrapposti sommano molto
// oltre 1: senza limite il bagliore li trasformerebbe in macchie bianche enormi); a schermo l'immagine resta uguale a quella senza bagliore.

// Bagliore (bloom) riutilizzabile per le scene Three.js dell'aula: RenderPass -> UnrealBloomPass -> OutputPass.
// L'OutputPass applica tone mapping e conversione di colore del renderer (come il rendering diretto), quindi senza bloom
// l'immagine resta identica. Con `params.enabled = false` il bagliore e' spento (si passa comunque dal composer).
//   params: { enabled, threshold, strength, radius, clamp }  (oggetto semplice: lo si puo' modificare dal pannello debug o dal codice)
//   render(): sostituisce renderer.render(scene, camera)
//   setSize(w, h, pixelRatio): da chiamare al ridimensionamento e a ogni cambio di pixel ratio
//   setPreset(p): copia i valori di un preset nei parametri (l'oggetto params resta lo stesso)
//   addToPane(pane): cartella "Bagliore (bloom)" nel pannello Tweakpane
//   dispose(): libera i render target
export const BLOOM_LAYER = 1

// BAGLIORE SELETIVO (params.selective = true): il bagliore si calcola solo sugli oggetti marcati col livello BLOOM_LAYER
// (mesh.layers.enable(BLOOM_LAYER)): in un passaggio a parte tutto il resto della scena e' reso nero (ma resta nella
// profondita', quindi le occlusioni sono giuste), si sfoca quell'immagine e la si somma a quella normale. Il resto della
// stanza (raggi di luce, soffitto, finestre) non emette alcun alone.
const darkMat = new THREE.MeshBasicMaterial({ color: 0x000000 })
const mixPassShader = {
  uniforms: { tDiffuse: { value: null }, bloomTexture: { value: null } },
  vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader:
    'uniform sampler2D tDiffuse;\nuniform sampler2D bloomTexture;\nvarying vec2 vUv;\nvoid main() { gl_FragColor = texture2D(tDiffuse, vUv) + vec4(texture2D(bloomTexture, vUv).rgb, 0.0); }',
}

export function createBloom(renderer, scene, camera, preset = {}) {
  const params = { enabled: true, threshold: 0.8, strength: 0.6, radius: 0.6, clamp: false, selective: false, ...preset }
  const size = renderer.getSize(new THREE.Vector2())
  const pr = renderer.getPixelRatio()
  const target = new THREE.WebGLRenderTarget(Math.max(1, size.x * pr), Math.max(1, size.y * pr), {
    type: THREE.HalfFloatType,
    samples: 4, // antialiasing (il renderer non lo fa piu' sul render target del composer)
  })
  const composer = new EffectComposer(renderer, target)
  composer.setPixelRatio(pr)
  composer.setSize(size.x, size.y)
  const renderPass = new RenderPass(scene, camera)
  const clampPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tDiffuse;\nvarying vec2 vUv;\nvoid main() { vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = vec4(min(c.rgb, vec3(1.0)), c.a); }',
  })
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), params.strength, params.radius, params.threshold)
  const outputPass = new OutputPass()
  // bagliore selettivo: secondo composer (mezza risoluzione) con la scena "annerita" + sfocatura; il risultato si somma
  const SEL_SCALE = 0.5
  const selComposer = new EffectComposer(renderer)
  selComposer.renderToScreen = false
  selComposer.setPixelRatio(pr * SEL_SCALE)
  selComposer.setSize(size.x, size.y)
  const selRender = new RenderPass(scene, camera)
  const selBloom = new UnrealBloomPass(new THREE.Vector2(size.x * SEL_SCALE, size.y * SEL_SCALE), params.strength, params.radius, params.threshold)
  selComposer.addPass(selRender)
  selComposer.addPass(selBloom)
  const mixPass = new ShaderPass(new THREE.ShaderMaterial(mixPassShader), 'tDiffuse')
  composer.addPass(renderPass)
  composer.addPass(clampPass)
  composer.addPass(bloomPass)
  composer.addPass(mixPass)
  composer.addPass(outputPass)

  const swapped = []
  const tmpColor = new THREE.Color()
  function darken(o) {
    if (o.isLight || o.layers.isEnabled(BLOOM_LAYER)) return
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return
    if (!o.visible) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    const solid = o.isMesh && mats.every((m) => m && !m.transparent && m.blending === THREE.NormalBlending)
    if (solid) {
      swapped.push([o, o.material])
      o.material = darkMat
    } else {
      swapped.push([o, null]) // trasparenti, additivi, punti: nascosti (non scrivono profondita' utile)
      o.visible = false
    }
  }

  function renderSelective() {
    const bg = scene.background
    const fog = scene.fog
    renderer.getClearColor(tmpColor)
    const clearA = renderer.getClearAlpha()
    scene.traverse(darken)
    scene.background = null
    scene.fog = null
    renderer.setClearColor(0x000000, 1)
    selBloom.threshold = params.threshold
    selBloom.strength = params.strength
    selBloom.radius = params.radius
    selComposer.render()
    renderer.setClearColor(tmpColor, clearA)
    scene.background = bg
    scene.fog = fog
    for (const [o, m] of swapped) {
      if (m) o.material = m
      else o.visible = true
    }
    swapped.length = 0
    mixPass.uniforms.bloomTexture.value = selComposer.readBuffer.texture
  }

  function render() {
    const sel = params.enabled && params.selective && params.strength > 0.0001
    clampPass.enabled = params.clamp
    bloomPass.enabled = params.enabled && !params.selective && params.strength > 0.0001
    mixPass.enabled = sel
    bloomPass.threshold = params.threshold
    bloomPass.strength = params.strength
    bloomPass.radius = params.radius
    if (sel) renderSelective()
    composer.render()
  }

  function setSize(w, h, ratio = renderer.getPixelRatio()) {
    composer.setPixelRatio(ratio)
    composer.setSize(w, h)
    selComposer.setPixelRatio(ratio * SEL_SCALE)
    selComposer.setSize(w, h)
  }

  function setPreset(p = {}) {
    params.selective = false
    for (const k of ['enabled', 'threshold', 'strength', 'radius', 'clamp', 'selective']) if (p[k] !== undefined) params[k] = p[k]
  }

  function addToPane(pane) {
    const f = pane.addFolder({ title: 'Bagliore (bloom)', expanded: false })
    f.addBinding(params, 'enabled', { label: 'Attivo' })
    f.addBinding(params, 'strength', { label: 'Intensità', min: 0, max: 3, step: 0.01 })
    f.addBinding(params, 'radius', { label: 'Raggio', min: 0, max: 1.5, step: 0.01 })
    f.addBinding(params, 'threshold', { label: 'Soglia', min: 0, max: 1.5, step: 0.01 })
    f.addBinding(params, 'selective', { label: 'Solo sull\'oggetto' })
    return f
  }

  function dispose() {
    renderPass.dispose?.()
    bloomPass.dispose()
    outputPass.dispose()
    composer.dispose()
    selRender.dispose?.()
    selBloom.dispose()
    selComposer.dispose()
    mixPass.dispose?.()
    target.dispose()
  }

  return { params, render, setSize, setPreset, addToPane, dispose, composer }
}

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
export function createBloom(renderer, scene, camera, preset = {}) {
  const params = { enabled: true, threshold: 0.8, strength: 0.6, radius: 0.6, clamp: false, ...preset }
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
  composer.addPass(renderPass)
  composer.addPass(clampPass)
  composer.addPass(bloomPass)
  composer.addPass(outputPass)

  function render() {
    clampPass.enabled = params.clamp
    bloomPass.enabled = params.enabled && params.strength > 0.0001
    bloomPass.threshold = params.threshold
    bloomPass.strength = params.strength
    bloomPass.radius = params.radius
    composer.render()
  }

  function setSize(w, h, ratio = renderer.getPixelRatio()) {
    composer.setPixelRatio(ratio)
    composer.setSize(w, h)
  }

  function setPreset(p = {}) {
    for (const k of ['enabled', 'threshold', 'strength', 'radius', 'clamp']) if (p[k] !== undefined) params[k] = p[k]
  }

  function addToPane(pane) {
    const f = pane.addFolder({ title: 'Bagliore (bloom)', expanded: false })
    f.addBinding(params, 'enabled', { label: 'Attivo' })
    f.addBinding(params, 'strength', { label: 'Intensità', min: 0, max: 3, step: 0.01 })
    f.addBinding(params, 'radius', { label: 'Raggio', min: 0, max: 1.5, step: 0.01 })
    f.addBinding(params, 'threshold', { label: 'Soglia', min: 0, max: 1.5, step: 0.01 })
    return f
  }

  function dispose() {
    renderPass.dispose?.()
    bloomPass.dispose()
    outputPass.dispose()
    composer.dispose()
    target.dispose()
  }

  return { params, render, setSize, setPreset, addToPane, dispose, composer }
}

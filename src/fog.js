import * as THREE from 'three'

export const MAX_FOG = 560

// intensita' base della grana (0 = liscia)
const GRAIN = 1.0
// con centinaia di sprite sovrapposti la copertura satura subito: la frazione `residual` (0..1) e' scalata cosi' da corrispondere
// grosso modo alla nebbia VISTA (0,10 = un velo leggero), non all'opacita' del singolo sprite
const RESIDUAL_K = 0.05

export const MOTES = 5200 // granelli di polvere fini (THREE.Points)

// Rumore di valore (cella intera casuale + interpolazione): serve a rendere la nebbia granulosa e non liscia
function valueNoise(size, cell, rnd) {
  const n = Math.ceil(size / cell) + 2
  const g = new Float32Array(n * n)
  for (let i = 0; i < g.length; i++) g[i] = rnd()
  return (x, y) => {
    const fx = x / cell
    const fy = y / cell
    const ix = Math.floor(fx)
    const iy = Math.floor(fy)
    let tx = fx - ix
    let ty = fy - iy
    tx = tx * tx * (3 - 2 * tx)
    ty = ty * ty * (3 - 2 * ty)
    const a = g[iy * n + ix]
    const b = g[iy * n + ix + 1]
    const c = g[(iy + 1) * n + ix]
    const d = g[(iy + 1) * n + ix + 1]
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty
  }
}

// Texture morbida (grigio-azzurro chiaro) per i singoli sprite di nebbia, con grana: due ottave di rumore a frequenza alta
// (celle di ~6 px e ~2 px) e un po' di grana per pixel modulano l'opacita' del gradiente.
function makeFogTexture() {
  const s = 128
  const cv = document.createElement('canvas')
  cv.width = cv.height = s
  const ctx = cv.getContext('2d')
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  g.addColorStop(0, 'rgba(196,205,215,1)')
  g.addColorStop(0.45, 'rgba(200,209,219,0.7)')
  g.addColorStop(0.78, 'rgba(205,213,223,0.25)')
  g.addColorStop(1, 'rgba(205,213,223,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  const img = ctx.getImageData(0, 0, s, s)
  const n1 = valueNoise(s, 6, Math.random)
  const n2 = valueNoise(s, 2.2, Math.random)
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const k = (y * s + x) * 4
      const m = 0.45 + 1.1 * n1(x, y) * 0.5 + 0.9 * n2(x, y) * 0.4 + (Math.random() - 0.5) * 0.6
      img.data[k + 3] = Math.max(0, Math.min(255, img.data[k + 3] * m))
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// La nebbia vive su un piano davanti alla camera fissa (centrato in 0,0).
export function createFog() {
  const group = new THREE.Group()
  const tex = makeFogTexture()
  const parts = []

  // Grana in spazio schermo: l'opacita' di ogni sprite e' modulata da un rumore a pixel (stesso per tutti gli sprite, quindi
  // non si "media" quando si sovrappongono) che cambia ~12 volte al secondo. Meno liscia, piu' pulviscolare.
  const grain = { uSeed: { value: 0 }, uGrain: { value: GRAIN } }
  const onBeforeCompile = (shader) => {
    shader.uniforms.uSeed = grain.uSeed
    shader.uniforms.uGrain = grain.uGrain
    shader.fragmentShader =
      'uniform float uSeed;\nuniform float uGrain;\n' +
      'float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float gFine = h21(floor(gl_FragCoord.xy * 0.7));
        float gMid = h21(floor(gl_FragCoord.xy / 3.0) + 17.0);
        diffuseColor.a *= clamp(1.0 + uGrain * ((gFine - 0.5) * 1.9 + (gMid - 0.5) * 1.1), 0.0, 2.2);
        #include <opaque_fragment>`
      )
  }
  const customKey = () => 'fog-grain'

  for (let i = 0; i < MAX_FOG; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.3,
      fog: false,
      rotation: Math.random() * Math.PI * 2,
    })
    mat.onBeforeCompile = onBeforeCompile
    mat.customProgramCacheKey = customKey
    const sprite = new THREE.Sprite(mat)
    group.add(sprite)
    parts.push({
      sprite,
      rest: new THREE.Vector3(),
      unit: Math.random(), // dimensione relativa 0..1
      rnd: new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1),
      vel: new THREE.Vector3(),
      phase: Math.random() * Math.PI * 2,
      weight: 0.6 + Math.random() * 0.8,
      spin: (Math.random() - 0.5) * 0.05,
    })
  }

  // --- Granelli di polvere: tanti puntini morbidi e minuscoli che si muovono piano con una lieve turbolenza e un po' di
  // parallasse (quelli piu' vicini alla camera scorrono piu' veloci e sono piu' grandi). Visibili nella nebbia, sfumano
  // quando la nebbia si dirada (uFade). Posizione calcolata nel vertex shader: nessun costo per frame in JS.
  const mGeo = new THREE.BufferGeometry()
  const mPos = new Float32Array(MOTES * 3)
  const mSeed = new Float32Array(MOTES * 4)
  for (let i = 0; i < MOTES; i++) {
    mPos[i * 3] = Math.random() - 0.5 // x, y in una scatola unitaria (poi scalata a tutto lo schermo)
    mPos[i * 3 + 1] = Math.random() - 0.5
    mPos[i * 3 + 2] = -3 + Math.random() * 9 // z: da dietro la nebbia fin quasi alla camera (z = 10)
    mSeed[i * 4] = Math.random()
    mSeed[i * 4 + 1] = Math.random()
    mSeed[i * 4 + 2] = Math.random()
    mSeed[i * 4 + 3] = Math.random()
  }
  mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3))
  mGeo.setAttribute('aSeed', new THREE.BufferAttribute(mSeed, 4))
  const mMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 }, uPx: { value: 700 }, uBox: { value: new THREE.Vector2(16, 9) } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uPx;
      uniform vec2 uBox;
      varying float vA;
      varying float vTone;
      void main() {
        float par = 0.35 + (position.z + 3.0) / 9.0 * 1.3;            // parallasse: vicino = piu' veloce
        float t = uTime * (0.6 + aSeed.w * 0.8);
        vec2 q = position.xy;
        // deriva lenta (orizzontale e leggermente verso l'alto) con avvolgimento nella scatola
        q.x += t * 0.0045 * par + sin(t * 0.21 + aSeed.x * 40.0) * 0.012;
        q.y += t * 0.0030 * par * (aSeed.y - 0.35) + cos(t * 0.17 + aSeed.y * 40.0) * 0.010;
        // turbolenza fine
        q.x += sin(t * 0.9 + aSeed.y * 31.0) * 0.004 + sin(t * 2.3 + aSeed.z * 17.0) * 0.0016;
        q.y += cos(t * 0.8 + aSeed.x * 27.0) * 0.004 + cos(t * 2.1 + aSeed.w * 13.0) * 0.0016;
        q = fract(q + 0.5) - 0.5;
        vec3 p = vec3(q * uBox * 1.1 * (10.0 - position.z) / 10.0, position.z); // la scatola si restringe verso la camera: riempie sempre lo schermo
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float size = (0.02 + aSeed.z * aSeed.z * 0.06);               // unita' di scena
        gl_PointSize = clamp(size * uPx / max(-mv.z, 0.5), 1.5, 7.0);
        vA = (0.3 + 0.65 * aSeed.x * aSeed.x) * mix(0.7, 1.0, step(0.45, aSeed.y));
        vTone = step(0.45, aSeed.y);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying float vA;
      varying float vTone;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r2 = dot(c, c);
        if (r2 > 0.25) discard;
        float a = (1.0 - smoothstep(0.02, 0.25, r2)) * vA * uFade;
        vec3 col = mix(vec3(0.42, 0.47, 0.54), vec3(0.98, 0.99, 1.0), vTone); // granelli scuri e chiari sulla nebbia
        gl_FragColor = vec4(col, a);
      }
    `,
  })
  const motes = new THREE.Points(mGeo, mMat)
  motes.frustumCulled = false
  motes.renderOrder = 5
  group.add(motes)

  let clear = 0 // 0 = nebbia piena, 1 = dissolta
  const tmp = new THREE.Vector3()

  // Distribuisce la nebbia su tutta l'area visibile (w x h in unita' di scena)
  function layout(w, h, pxPerUnit = 700) {
    mMat.uniforms.uBox.value.set(w, h)
    mMat.uniforms.uPx.value = pxPerUnit
    const big = Math.max(w, h)
    for (const q of parts) {
      const size = big * (0.28 + q.unit * 0.3)
      q.sprite.scale.set(size, size, 1)
      q.rest.set(q.rnd.x * w * 0.62, q.rnd.y * h * 0.62, q.rnd.z * 1.5)
      q.sprite.position.copy(q.rest)
    }
  }

  // s: intensita' del soffio 0..1; closing: la nebbia si richiude con decisione (fine stadio)
  function update(dt, time, s, p, closing = false, hold = false) {
    const back = closing ? Math.max(p.returnSpeed, 1.2) : p.returnSpeed
    const target = hold ? 1 : Math.min(1, s)
    const res = p.residual ?? 0.06 // nebbia residua (frazione dell'opacita' piena) a nebbia aperta
    if (target > clear) clear += (target - clear) * (1 - Math.exp(-6 * dt))
    else clear += (target - clear) * (1 - Math.exp(-back * 0.8 * dt))

    const count = Math.min(MAX_FOG, Math.round(p.count))
    const damp = Math.exp(-1.1 * dt)
    const pull = 1 - Math.exp(-back * dt)
    const resEff = res * RESIDUAL_K
    const opacity = p.opacity * (resEff + (1 - resEff) * Math.pow(1 - clear, 2.5)) // curva ripida: la nebbia si dirada in modo progressivo
    // polvere: scorre con il tempo, svanisce con la nebbia
    mMat.uniforms.uTime.value = time
    mMat.uniforms.uFade.value = res + (1 - res) * Math.max(0, 1 - clear * 1.15)
    grain.uSeed.value = Math.floor(time * 12) * 1.37
    grain.uGrain.value = GRAIN * (1 - 0.35 * clear)

    for (let i = 0; i < MAX_FOG; i++) {
      const q = parts[i]
      const sp = q.sprite
      if (i >= count) {
        sp.visible = false
        continue
      }
      sp.visible = true

      // posizione di riposo con una lenta deriva (a nebbia residua e' piu' ampia: si vede la nebbia che si muove)
      const t = time * 0.12
      const dr = 1 + clear * 1.6
      const rx = q.rest.x + Math.sin(t + q.phase) * 0.35 * dr + Math.sin(time * 0.31 + q.phase * 3) * 0.5 * clear
      const ry = q.rest.y + Math.sin(t * 1.3 + q.phase * 2) * 0.35 * dr + Math.sin(time * 0.23 + q.phase * 5) * 0.3 * clear
      const rz = q.rest.z

      if (s > 0.02 && !hold) {
        // spinta radiale dal centro dello schermo verso i bordi
        tmp.set(sp.position.x, sp.position.y, 0)
        if (tmp.lengthSq() < 1e-4) tmp.set(q.rnd.x, q.rnd.y, 0)
        tmp.normalize()
        const k = s * p.force * q.weight * 14
        q.vel.x += tmp.x * k * dt
        q.vel.y += tmp.y * k * dt
      }
      q.vel.multiplyScalar(damp)
      sp.position.addScaledVector(q.vel, dt)

      if (s < 0.05 || hold) {
        sp.position.x += (rx - sp.position.x) * pull
        sp.position.y += (ry - sp.position.y) * pull
        sp.position.z += (rz - sp.position.z) * pull
      }
      sp.material.rotation += q.spin * dt
      sp.material.opacity = opacity
    }
  }

  return {
    group,
    layout,
    update,
    get clear() {
      return clear
    },
    dispose() {
      tex.dispose()
      parts.forEach((q) => q.sprite.material.dispose())
      mGeo.dispose()
      mMat.dispose()
    },
  }
}

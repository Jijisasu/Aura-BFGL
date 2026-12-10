import * as THREE from 'three'

// Punti "rivelati dalla lanterna" (livello 03) e punti semplici (polvere del livello 02).
//
// I punti dei modelli finali hanno COLOR_0 in grigio LINEARE (R=G=B). Il materiale sotto e' uno ShaderMaterial:
//   luminosita = colore * (base + gain * fascio)
// dove `fascio` (0..1) e' un cono attorno alla direzione della camera (la lanterna e' il telefono = la camera),
// morbido sia ai bordi (angolo) sia in lontananza. `base` e' il livello "al buio": per l'aula e' basso (si intuisce la
// sala), per le suore e' ~0 (invisibili finche' non le illumini). In uscita si converte con pow(1/2.2).

// uniformi condivise da tutti i materiali di punti (le aggiorna Stadio3 e scene.js a ogni frame)
export const beamUniforms = {
  uCamPos: { value: new THREE.Vector3(0, 1.6, -8.4) },
  uDir: { value: new THREE.Vector3(0, 0, 1) },
  uCosIn: { value: Math.cos(0.2) },
  uCosOut: { value: Math.cos(0.35) },
  uMaxDist: { value: 11 },
  uScale: { value: 700 }, // altezza schermo in pixel / (2 tan(fov/2)): converte metri in pixel
  uTime: { value: 0 },
}

// imposta il cono da un'apertura (gradi, semi-apertura) e dalla morbidezza del bordo (0 = netto, 1 = tutto sfumato)
export function setBeam(angleDeg, softness, maxDist) {
  const out = (angleDeg * Math.PI) / 180
  beamUniforms.uCosOut.value = Math.cos(out)
  beamUniforms.uCosIn.value = Math.cos(out * (1 - Math.min(0.95, Math.max(0, softness))))
  beamUniforms.uMaxDist.value = maxDist
}

const VERT = /* glsl */ `
uniform float uScale;
uniform float uSize;
uniform float uMinPx;
uniform float uMaxPx;
uniform float uBase;
uniform float uGain;
uniform float uGrow;
uniform vec3 uCamPos;
uniform vec3 uDir;
uniform float uCosIn;
uniform float uCosOut;
uniform float uMaxDist;
uniform float uTime;
uniform float uPulse;      // 0..1 (alone che pulsa)
uniform vec3 uHaloC;       // centro dell'aureola (coordinate locali)
uniform vec2 uHaloR;       // raggio interno / spessore: i punti oltre il raggio interno sono aureola e raggi (0 = disattivo)
varying float vB;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * wp;
  vec3 d = wp.xyz - uCamPos;
  float dist = length(d);
  float c = dot(d / max(dist, 0.0001), uDir);
  float cone = smoothstep(uCosOut, uCosIn, c);
  float fall = 1.0 - smoothstep(uMaxDist * 0.3, uMaxDist, dist);
  float beam = cone * fall;
  float halo = 0.0;
  if (uHaloR.x > 0.0) {
    vec2 q = position.xy - uHaloC.xy;
    halo = step(uHaloR.x, length(q)) * step(uHaloC.y - 0.35, position.y);
  }
  float lin = color.r;
  float b = lin * (uBase + uGain * beam);
  b *= 1.0 + halo * (uPulse * 0.9);
  vB = b;
  float px = uSize * uScale / max(-mv.z, 0.05);
  px *= 1.0 + uGrow * beam + halo * uPulse * 0.5;
  gl_PointSize = clamp(px, uMinPx, uMaxPx);
  gl_Position = projectionMatrix * mv;
}
`

const FRAG = /* glsl */ `
varying float vB;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot(q, q);
  if (r2 > 0.25) discard;
  float a = 1.0 - smoothstep(0.12, 0.25, r2);
  float g = pow(clamp(vB, 0.0, 1.0), 1.0 / 2.2);
  gl_FragColor = vec4(vec3(g) * a, 1.0);
}
`

// base: livello al buio; gain: forza del fascio; size: metri (con attenuazione); grow: ingrandimento nel fascio
export function createRevealMaterial({ base = 0.1, gain = 1.6, size = 0.022, minPx = 1.3, maxPx = 4.5, grow = 0.25 } = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      ...beamUniforms, // stessi oggetti { value }: aggiornandoli si aggiornano tutti i materiali
      uBase: { value: base },
      uGain: { value: gain },
      uSize: { value: size },
      uMinPx: { value: minPx },
      uMaxPx: { value: maxPx },
      uGrow: { value: grow },
      uPulse: { value: 0 },
      uHaloC: { value: new THREE.Vector3(0, 1.8, 0) },
      uHaloR: { value: new THREE.Vector2(0, 0) },
    },
  })
}

// sostituisce il materiale di ogni THREE.Points nel gruppo; ritorna i materiali creati
export function applyToPoints(root, makeMaterial, renderOrder = 1) {
  const mats = []
  root.traverse((o) => {
    if (!o.isPoints) return
    o.material?.dispose?.()
    const m = makeMaterial()
    o.material = m
    o.frustumCulled = false
    o.renderOrder = renderOrder
    mats.push(m)
  })
  return mats
}

// polvere/memoria del livello 02: punti additivi semplici, bassa opacita'
export function applyDust(root, { opacity = 0.18, size = 0.02 } = {}) {
  const mats = []
  root.traverse((o) => {
    if (!o.isPoints) return
    o.material?.dispose?.()
    const m = new THREE.PointsMaterial({
      size,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    o.material = m
    o.frustumCulled = false
    o.renderOrder = 3
    mats.push(m)
  })
  return mats
}

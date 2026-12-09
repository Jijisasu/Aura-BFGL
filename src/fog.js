import * as THREE from 'three'

export const MAX_FOG = 420

// Texture morbida (grigio-azzurro chiaro) per i singoli sprite di nebbia
function makeFogTexture() {
  const s = 128
  const cv = document.createElement('canvas')
  cv.width = cv.height = s
  const ctx = cv.getContext('2d')
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  g.addColorStop(0, 'rgba(196,205,215,0.95)')
  g.addColorStop(0.4, 'rgba(200,209,219,0.55)')
  g.addColorStop(0.75, 'rgba(205,213,223,0.15)')
  g.addColorStop(1, 'rgba(205,213,223,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export const DISSOLVE_TIME = 1.5 // secondi per dissolvere la nebbia

// La nebbia vive su un piano davanti alla camera fissa (centrato in 0,0).
export function createFog() {
  const group = new THREE.Group()
  const tex = makeFogTexture()
  const parts = []

  for (let i = 0; i < MAX_FOG; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.3,
      fog: false,
      rotation: Math.random() * Math.PI * 2,
    })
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

  let clear = 0 // 0 = nebbia piena, 1 = dissolta
  let dissolveT = -1 // <0: non in dissolvenza; altrimenti secondi trascorsi
  const tmp = new THREE.Vector3()

  // Distribuisce la nebbia su tutta l'area visibile (w x h in unita' di scena)
  function layout(w, h) {
    const big = Math.max(w, h)
    for (const q of parts) {
      const size = big * (0.28 + q.unit * 0.3)
      q.sprite.scale.set(size, size, 1)
      q.rest.set(q.rnd.x * w * 0.62, q.rnd.y * h * 0.62, q.rnd.z * 1.5)
      if (dissolveT < 0) q.sprite.position.copy(q.rest)
    }
  }

  function dissolve() {
    if (dissolveT < 0) dissolveT = 0
  }

  // s: intensita' del soffio 0..1
  function update(dt, time, s, p) {
    const dissolving = dissolveT >= 0
    if (dissolving) {
      dissolveT += dt
      s = 1 // durante la dissolvenza la nebbia viene spinta via con forza
    }
    const target = Math.min(1, s)
    if (target > clear) clear += (target - clear) * (1 - Math.exp(-6 * dt))
    else clear += (target - clear) * (1 - Math.exp(-p.returnSpeed * 0.8 * dt))

    const count = Math.min(MAX_FOG, Math.round(p.count))
    const damp = Math.exp(-1.1 * dt)
    const pull = 1 - Math.exp(-p.returnSpeed * dt)
    let opacity = p.opacity * (1 - 0.94 * clear)
    if (dissolving) opacity *= Math.max(0, 1 - dissolveT / DISSOLVE_TIME)

    for (let i = 0; i < MAX_FOG; i++) {
      const q = parts[i]
      const sp = q.sprite
      if (i >= count) {
        sp.visible = false
        continue
      }
      sp.visible = true

      // posizione di riposo con una lenta deriva
      const t = time * 0.12
      const rx = q.rest.x + Math.sin(t + q.phase) * 0.35
      const ry = q.rest.y + Math.sin(t * 1.3 + q.phase * 2) * 0.35
      const rz = q.rest.z

      if (s > 0.02) {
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

      if (s < 0.05 && !dissolving) {
        sp.position.x += (rx - sp.position.x) * pull
        sp.position.y += (ry - sp.position.y) * pull
        sp.position.z += (rz - sp.position.z) * pull
      }
      sp.material.rotation += q.spin * dt
      sp.material.opacity = opacity
    }
    return dissolving && dissolveT >= DISSOLVE_TIME // true a dissolvenza finita
  }

  return {
    group,
    layout,
    update,
    dissolve,
    get clear() {
      return clear
    },
    dispose() {
      tex.dispose()
      parts.forEach((q) => q.sprite.material.dispose())
    },
  }
}

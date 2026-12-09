import * as THREE from 'three'

export const MAX_FOG = 420

function makeFogTexture() {
  const s = 128
  const cv = document.createElement('canvas')
  cv.width = cv.height = s
  const ctx = cv.getContext('2d')
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.35, 'rgba(250,252,255,0.5)')
  g.addColorStop(0.7, 'rgba(245,249,255,0.15)')
  g.addColorStop(1, 'rgba(245,249,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const CENTER = new THREE.Vector3(0, 2.0, 0)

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
    const size = 2.6 + Math.random() * 2.8
    sprite.scale.set(size, size, 1)
    const rest = new THREE.Vector3(
      (Math.random() * 2 - 1) * 7.2,
      0.2 + Math.random() * 4.6,
      (Math.random() * 2 - 1) * 4.2
    )
    sprite.position.copy(rest)
    group.add(sprite)
    parts.push({
      sprite,
      rest,
      vel: new THREE.Vector3(),
      phase: Math.random() * Math.PI * 2,
      weight: 0.6 + Math.random() * 0.8,
      spin: (Math.random() - 0.5) * 0.05,
    })
  }

  let clear = 0 // 0 = nebbia piena, 1 = nebbia dissolta
  const tmp = new THREE.Vector3()

  // s: intensità del soffio 0..1
  function update(dt, time, s, p) {
    const target = Math.min(1, s)
    if (target > clear) clear += (target - clear) * (1 - Math.exp(-6 * dt))
    else clear += (target - clear) * (1 - Math.exp(-p.returnSpeed * 0.8 * dt))

    const count = Math.min(MAX_FOG, Math.round(p.count))
    const damp = Math.exp(-1.1 * dt)
    const pull = 1 - Math.exp(-p.returnSpeed * dt)
    const opacity = p.opacity * (1 - 0.94 * clear)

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
      const ry = q.rest.y + Math.sin(t * 1.3 + q.phase * 2) * 0.15
      const rz = q.rest.z + Math.cos(t * 0.9 + q.phase) * 0.35

      if (s > 0.02) {
        tmp.copy(sp.position).sub(CENTER)
        tmp.y *= 0.35
        tmp.normalize()
        const k = s * p.force * q.weight * 14
        q.vel.x += tmp.x * k * dt
        q.vel.z += tmp.z * k * dt
        q.vel.y += (tmp.y * 0.5 + 0.55) * k * dt
      }
      q.vel.multiplyScalar(damp)
      sp.position.addScaledVector(q.vel, dt)

      if (s < 0.05) {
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
    update,
    get clear() {
      return clear
    },
    dispose() {
      tex.dispose()
      parts.forEach((q) => q.sprite.material.dispose())
    },
  }
}

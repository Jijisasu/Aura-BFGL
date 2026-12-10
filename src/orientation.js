// Orientamento del telefono -> imbardata (yaw) e beccheggio (pitch), senza dipendenze (il telefono non carica three).
// Matematica come in DeviceOrientationControls di three.js: alpha/beta/gamma -> quaternione, poi si tiene conto
// dell'orientamento dello schermo. Il telefono e' una "finestra": la camera guarda dal retro del telefono.
//   yaw   = rotazione attorno alla verticale del mondo, positiva = verso sinistra (antiorario visto dall'alto)
//   pitch = positivo = in su
// Si legge il vettore "avanti" della camera, non gli angoli di Eulero: niente scambi di assi vicino alla verticale.

const D2R = Math.PI / 180
const S = Math.SQRT1_2

function qMul(a, b) {
  return [
    a[0] * b[3] + a[3] * b[0] + a[1] * b[2] - a[2] * b[1],
    a[1] * b[3] + a[3] * b[1] + a[2] * b[0] - a[0] * b[2],
    a[2] * b[3] + a[3] * b[2] + a[0] * b[1] - a[1] * b[0],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ]
}

// Euler 'YXZ' (x = beta, y = alpha, z = -gamma) -> quaternione [x, y, z, w]
function qFromYXZ(x, y, z) {
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2)
  const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2)
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 - s1 * s2 * c3,
    c1 * c2 * c3 + s1 * s2 * s3,
  ]
}

function rotate(q, v) {
  const [qx, qy, qz, qw] = q
  const tx = 2 * (qy * v[2] - qz * v[1])
  const ty = 2 * (qz * v[0] - qx * v[2])
  const tz = 2 * (qx * v[1] - qy * v[0])
  return [
    v[0] + qw * tx + (qy * tz - qz * ty),
    v[1] + qw * ty + (qz * tx - qx * tz),
    v[2] + qw * tz + (qx * ty - qy * tx),
  ]
}

// alpha, beta, gamma in gradi (come da deviceorientation); screenAngle in gradi. Ritorna { yaw, pitch } in radianti.
export function orientationToLook(alpha, beta, gamma, screenAngle = 0) {
  let q = qFromYXZ(beta * D2R, alpha * D2R, -gamma * D2R)
  q = qMul(q, [-S, 0, 0, S]) // la camera guarda fuori dal retro del telefono
  const o = -screenAngle * D2R
  q = qMul(q, [0, 0, Math.sin(o / 2), Math.cos(o / 2)])
  const f = rotate(q, [0, 0, -1])
  return { yaw: Math.atan2(-f[0], -f[2]), pitch: Math.asin(Math.max(-1, Math.min(1, f[1]))) }
}

// porta un angolo in (-pi, pi]
export function wrapAngle(a) {
  a = (a + Math.PI) % (2 * Math.PI)
  if (a <= 0) a += 2 * Math.PI
  return a - Math.PI
}

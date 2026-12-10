// Client WebSocket condiviso (display e telefono) con riconnessione automatica.
// Messaggi: JSON { t: "tipo", ... }. I tipi sono liberi: il server li inoltra cosi' come sono.
import { ref } from 'vue'

export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // senza O/0/I/1

export function randomCode() {
  const a = new Uint32Array(4)
  crypto.getRandomValues(a)
  return Array.from(a, (n) => CODE_CHARS[n % CODE_CHARS.length]).join('')
}

export function normalizeCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

// Battito: ogni lato invia {t:'ping'} ogni PING_MS. L'altro lato conta come connesso solo se il server lo
// dice E se ne abbiamo sentito un messaggio negli ultimi PEER_TIMEOUT_MS. Cosi' un telefono "fantasma"
// (pagina chiusa male, telefono bloccato) non nasconde il QR.
const PING_MS = 2000
const PEER_TIMEOUT_MS = 6000

// status: 'connecting' | 'open' | 'closed'; peer: l'altro ruolo e' connesso (e vivo)?
export function connect(code, role) {
  const status = ref('connecting')
  const peer = ref(false)
  const handlers = new Map()
  let ws = null
  let attempt = 0
  let timer = 0
  let stopped = false
  let serverPeer = false // cosa dice il server
  let lastPeerAt = -Infinity // ultimo messaggio ricevuto dall'altro lato

  function updatePeer() {
    peer.value = serverPeer && performance.now() - lastPeerAt < PEER_TIMEOUT_MS
  }
  const beat = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send('{"t":"ping"}')
    updatePeer()
  }, PING_MS)

  function emit(type, msg) {
    handlers.get(type)?.forEach((cb) => cb(msg))
    handlers.get('*')?.forEach((cb) => cb(msg))
  }

  function open() {
    if (stopped) return
    status.value = 'connecting'
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
    ws = new WebSocket(`${proto}//${location.host}/api/room/${code}/ws?role=${role}`)
    const mine = ws
    ws.onopen = () => {
      attempt = 0
      status.value = 'open'
      ws.send('{"t":"ping"}') // fatti sentire subito
    }
    ws.onmessage = (ev) => {
      let msg
      try {
        msg = JSON.parse(ev.data)
      } catch {
        return
      }
      if (!msg || typeof msg.t !== 'string') return
      if (msg.t === 'peer') {
        serverPeer = !!msg.connected
        if (!serverPeer) lastPeerAt = -Infinity
      } else {
        lastPeerAt = performance.now() // qualunque messaggio dall'altro lato dimostra che e' vivo
      }
      updatePeer()
      if (msg.t === 'ping') return
      emit(msg.t, msg)
    }
    ws.onclose = (ev) => {
      if (mine !== ws) return
      status.value = 'closed'
      serverPeer = false
      lastPeerAt = -Infinity
      peer.value = false
      emit('peer', { t: 'peer', connected: false, local: true })
      if (stopped) return
      if (ev.code === 4000) return // sostituito da un altro telefono: non riconnettere
      const delay = Math.min(10000, 500 * 2 ** attempt++) + Math.random() * 300
      timer = setTimeout(open, delay)
    }
    ws.onerror = () => {}
  }
  open()

  return {
    status,
    peer,
    send(obj) {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj))
    },
    on(type, cb) {
      if (!handlers.has(type)) handlers.set(type, new Set())
      handlers.get(type).add(cb)
      return () => handlers.get(type).delete(cb)
    },
    close() {
      stopped = true
      clearTimeout(timer)
      clearInterval(beat)
      ws?.close()
    },
  }
}

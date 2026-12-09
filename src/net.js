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

// status: 'connecting' | 'open' | 'closed'; peer: l'altro ruolo e' connesso?
export function connect(code, role) {
  const status = ref('connecting')
  const peer = ref(false)
  const handlers = new Map()
  let ws = null
  let attempt = 0
  let timer = 0
  let stopped = false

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
    }
    ws.onmessage = (ev) => {
      let msg
      try {
        msg = JSON.parse(ev.data)
      } catch {
        return
      }
      if (!msg || typeof msg.t !== 'string') return
      if (msg.t === 'peer') peer.value = !!msg.connected
      emit(msg.t, msg)
    }
    ws.onclose = (ev) => {
      if (mine !== ws) return
      status.value = 'closed'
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
      ws?.close()
    },
  }
}

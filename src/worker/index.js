// Worker: solo /api/* arriva qui (run_worker_first); il resto e' servito dagli asset statici.
import { DurableObject } from 'cloudflare:workers'

const CODE_RE = /^[A-Z0-9]{4}$/
const ROLES = ['display', 'phone']

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const m = url.pathname.match(/^\/api\/room\/([^/]+)\/ws$/)
    if (!m) {
      if (url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
      return env.ASSETS.fetch(request)
    }
    const code = decodeURIComponent(m[1]).toUpperCase()
    if (!CODE_RE.test(code)) return new Response('Codice non valido', { status: 400 })
    const role = url.searchParams.get('role')
    if (!ROLES.includes(role)) return new Response('Ruolo non valido', { status: 400 })
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Richiesto WebSocket', { status: 426, headers: { Upgrade: 'websocket' } })
    }
    const stub = env.ROOMS.get(env.ROOMS.idFromName(code))
    return stub.fetch(request)
  },
}

function other(role) {
  return role === 'display' ? 'phone' : 'display'
}

export class Room extends DurableObject {
  async fetch(request) {
    const role = new URL(request.url).searchParams.get('role')
    if (!ROLES.includes(role)) return new Response('Ruolo non valido', { status: 400 })

    // un solo telefono: il nuovo sostituisce il vecchio
    if (role === 'phone') {
      for (const old of this.ctx.getWebSockets('phone')) {
        try {
          old.close(4000, 'Sostituito da un altro telefono')
        } catch {}
      }
    }

    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)
    this.ctx.acceptWebSocket(server, [role])

    // al nuovo arrivato: l'altro ruolo e' presente?
    const peers = this.#alive(other(role), server)
    server.send(JSON.stringify({ t: 'peer', role: other(role), connected: peers.length > 0 }))
    // all'altro lato: nuovo peer connesso
    this.#broadcast(other(role), { t: 'peer', role, connected: true })

    return new Response(null, { status: 101, webSocket: client })
  }

  #alive(role, except) {
    return this.ctx.getWebSockets(role).filter((w) => w !== except && w.readyState === WebSocket.OPEN)
  }

  #broadcast(role, obj) {
    const data = typeof obj === 'string' ? obj : JSON.stringify(obj)
    for (const w of this.#alive(role)) {
      try {
        w.send(data)
      } catch {}
    }
  }

  webSocketMessage(ws, message) {
    const [role] = this.ctx.getTags(ws)
    if (!role || typeof message !== 'string') return
    let obj
    try {
      obj = JSON.parse(message)
    } catch {
      return
    }
    if (!obj || typeof obj.t !== 'string') return
    // relay as-is verso l'altro ruolo (tipi sconosciuti inclusi)
    this.#broadcast(other(role), message)
  }

  #left(ws, role) {
    // se il ruolo ha ancora altri socket aperti (es. sostituzione) non notificare
    if (this.#alive(role, ws).length === 0) {
      this.#broadcast(other(role), { t: 'peer', role, connected: false })
    }
  }

  webSocketClose(ws, code, reason, wasClean) {
    const [role] = this.ctx.getTags(ws)
    try {
      ws.close(code && code !== 1005 && code !== 1006 ? code : 1000, reason)
    } catch {}
    if (role) this.#left(ws, role)
  }

  webSocketError(ws) {
    const [role] = this.ctx.getTags(ws)
    try {
      ws.close(1011, 'errore')
    } catch {}
    if (role) this.#left(ws, role)
  }
}

// Accesso al microfono e calcolo del livello di "soffio".
// Il soffio genera forte rumore a bassa frequenza: misuriamo l'energia sotto ~1,2 kHz.

export class MicError extends Error {
  constructor(message) {
    super(message)
    this.name = 'MicError'
  }
}

// Va chiamata direttamente dentro un gestore di tocco/click (richiesto da iOS Safari).
export async function startMic() {
  const AC = window.AudioContext || window.webkitAudioContext
  if (!navigator.mediaDevices?.getUserMedia || !AC) {
    throw new MicError(
      window.isSecureContext
        ? 'Questo browser non supporta l\u2019accesso al microfono.'
        : 'Il microfono richiede una connessione sicura (HTTPS).'
    )
  }

  // Creare e riattivare l'AudioContext in modo sincrono, dentro il gesto dell'utente.
  const ctx = new AC()
  ctx.resume?.()

  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // echo cancellation attiva: nello stadio 1 la voce esce dal telefono mentre si soffia nel microfono
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
  } catch (err) {
    ctx.close?.()
    const name = err && err.name
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
      throw new MicError('Permesso al microfono negato. Consentilo dalle impostazioni del browser e riprova.')
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
      throw new MicError('Nessun microfono trovato su questo dispositivo.')
    }
    if (name === 'NotReadableError' || name === 'AbortError') {
      throw new MicError('Il microfono \u00e8 in uso da un\u2019altra applicazione o non \u00e8 disponibile.')
    }
    throw new MicError('Impossibile attivare il microfono.')
  }

  await ctx.resume?.()

  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  analyser.smoothingTimeConstant = 0.3
  analyser.minDecibels = -100
  analyser.maxDecibels = -30
  const source = ctx.createMediaStreamSource(stream)
  source.connect(analyser) // non colleghiamo alle casse: niente feedback

  const freq = new Uint8Array(analyser.frequencyBinCount)
  const time = new Float32Array(analyser.fftSize)
  const binHz = ctx.sampleRate / analyser.fftSize
  const lowBins = Math.max(4, Math.min(freq.length, Math.round(1200 / binHz)))
  let level = 0
  // rumore di fondo stimato (media a bassa frequenza, scala in dB 0..1): scende subito se l'ambiente si fa piu' silenzioso, sale
  // molto piano. Si sottrae, cosi' un soffio normale supera la soglia anche in una stanza rumorosa.
  let floor = -1

  return {
    // AudioContext condiviso: il telefono lo usa anche per riprodurre le voci (stesso contesto creato nel gesto INIZIA)
    ctx,
    // Livello smussato 0..1, da chiamare a ogni frame.
    read() {
      analyser.getByteFrequencyData(freq)
      let e = 0
      for (let i = 1; i < lowBins; i++) e += freq[i] / 255
      const lin = e / (lowBins - 1) // livello medio a bassa frequenza (scala dB lineare 0..1: il soffio e' rumore a banda larga)

      analyser.getFloatTimeDomainData(time)
      let s = 0
      for (let i = 0; i < time.length; i++) s += time[i] * time[i]
      const rms = Math.sqrt(s / time.length) // volume RMS

      if (floor < 0) floor = lin
      else floor += (lin - floor) * (lin < floor ? 0.2 : 0.0003) // 0,0003 per lettura (20/s): ~+0,06 in 10 s di soffio continuo
      floor = Math.min(0.45, floor)
      const fromBands = Math.min(1, Math.max(0, (lin - floor - 0.04) / 0.4)) // 0 = fondo, ~1 = soffio forte
      const fromRms = Math.min(1, rms * 5) * 0.8
      const raw = Math.max(fromBands, fromRms)
      level += (raw - level) * (raw > level ? 0.5 : 0.12) // attacco rapido, rilascio lento
      return level
    },
    // ferma il microfono ma lascia vivo l'AudioContext (serve ancora per le voci)
    stop() {
      stream.getTracks().forEach((t) => t.stop())
      try {
        source.disconnect()
      } catch {}
    },
    // chiude anche l'AudioContext
    close() {
      this.stop()
      ctx.close?.()
    },
  }
}

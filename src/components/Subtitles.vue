<script setup>
// Sottotitoli condivisi da tutti gli stadi: in basso al centro, serif (Garabosse), con riquadro scuro semitrasparente per
// leggersi sia sulla nebbia chiara sia sulle scene scure. Una riga alla volta (al massimo 2 righe di testo), dissolvenza
// ~0,25 s. Sopra la riga, in piccolo e in grottesco, il nome di chi parla (suore e Santa Chiara).
defineProps({ voice: Object })
</script>

<template>
  <div class="subs" aria-live="polite">
    <Transition name="sub">
      <div v-if="voice.state.line" :key="voice.state.line.key" class="sub">
        <span v-if="voice.state.line.speaker" class="who">{{ voice.state.line.speaker }}</span>
        <p>{{ voice.state.line.text }}</p>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* le righe sono sovrapposte nello stesso punto: nella dissolvenza incrociata quella che esce e quella che entra non si affiancano */
.subs {
  position: fixed;
  left: 0;
  right: 0;
  bottom: clamp(24px, 6vh, 64px);
  height: 0;
  z-index: 50;
  pointer-events: none;
}
.sub {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  margin: 0 auto;
  width: max-content;
  max-width: min(46rem, 92vw);
  box-sizing: border-box;
  padding: 0.7rem 1.5rem 0.8rem;
  text-align: center;
  background: rgba(14, 10, 7, 0.62);
  border-radius: 8px;
  box-shadow: 0 0 28px 8px rgba(14, 10, 7, 0.35);
}
.who {
  display: block;
  margin-bottom: 0.15rem;
  font-family: var(--font-ui);
  font-size: clamp(0.62rem, 0.95vw, 0.8rem);
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: #d9c9a6;
}
.sub p {
  margin: 0;
  font-family: var(--font-serif);
  font-size: clamp(1.15rem, 2.1vw, 1.7rem);
  line-height: 1.45;
  letter-spacing: 0.01em;
  color: #f7f0e4;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
  text-wrap: balance;
}
.sub-enter-active,
.sub-leave-active {
  transition: opacity 0.25s ease;
}
.sub-enter-from,
.sub-leave-to {
  opacity: 0;
}
</style>

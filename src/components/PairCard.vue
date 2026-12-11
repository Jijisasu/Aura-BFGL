<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import QRCode from 'qrcode'
import Logo from './Logo.vue'

// l'audio esce dalle casse del PC solo dopo un clic sulla pagina (regola del browser)
const audioOk = ref(!!navigator.userActivation?.hasBeenActive)
const unlock = () => (audioOk.value = true)
window.addEventListener('pointerdown', unlock)
window.addEventListener('keydown', unlock)
onUnmounted(() => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) })

// QR e codice per abbinare il telefono.
//  - entry: FASE 01 "Ingresso e sincronizzazione": logo (che contiene gia' il titolo), QR e "Scansiona per entrare" (nessuna scheda).
//    Quando il telefono e' collegato (connected) al posto del QR c'e' l'invito a premere INIZIA sul telefono.
//  - entry + quiet (con telefono collegato): solo il logo, mentre suona l'introduzione.
//  - senza entry: scheda compatta usata quando il telefono si scollega a meta' esperienza.
const props = defineProps({ code: String, everPaired: Boolean, entry: Boolean, connected: Boolean, quiet: Boolean })
const qr = ref('')
const joinUrl = `${location.origin}/c/${props.code}`

onMounted(() => {
  // entry: sfondo trasparente (i moduli scuri si leggono sulla nebbia chiara); scheda compatta: sfondo bianco (scene scure)
  QRCode.toDataURL(joinUrl, { margin: 1, width: 360, color: { dark: '#2f3943', light: props.entry ? '#0000' : '#ffffff' } }).then(
    (url) => (qr.value = url)
  )
})
</script>

<template>
  <div v-if="entry" class="entry">
    <Logo class="logo" :class="{ gone: connected && quiet }" width="min(30vw, 42vh, 380px)" />
    <template v-if="connected && quiet"></template>
    <template v-else-if="connected">
      <p class="label">Connesso</p>
      <p class="sub">Premi INIZIA sul telefono</p>
    </template>
    <template v-else>
      <img v-if="qr" :src="qr" alt="QR code" />
      <div v-else class="qrph"></div>
      <p class="label">Scansiona per entrare</p>
      <div class="code">{{ code }}</div>
      <button v-if="!audioOk" class="audio-on" type="button" @click="audioOk = true">Clicca per attivare l'audio</button>
      <small v-if="everPaired" role="status">Telefono disconnesso</small>
    </template>
  </div>

  <div v-else class="card">
    <img v-if="qr" :src="qr" alt="QR code" width="90" height="90" />
    <div class="code">{{ code }}</div>
    <p>Scansiona per entrare</p>
    <small v-if="everPaired" role="status">Telefono disconnesso</small>
  </div>
</template>

<style scoped>
.audio-on { margin-top: 1.2rem; font: inherit; font-family: var(--font-ui); letter-spacing: 0.12em; text-transform: uppercase; font-size: 0.8rem; padding: 0.7em 1.4em; border-radius: 999px; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; animation: audio-pulse 1.6s ease-in-out infinite; }
@keyframes audio-pulse { 50% { opacity: 0.45; } }
.entry {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(8px, 1.6vh, 16px);
  padding: 24px;
  color: #2f3943;
  text-align: center;
  pointer-events: none;
}
.entry h1 {
  margin: 0;
  font-family: var(--font-serif);
  font-weight: normal;
  font-size: clamp(2.2rem, 5.4vw, 4.6rem);
  line-height: 1;
  letter-spacing: 0.06em;
}
/* QR: meta' della dimensione di prima, senza quadrato bianco dietro (moduli scuri direttamente sulla nebbia) */
.entry img,
.entry .qrph {
  display: block;
  width: clamp(70px, 8.5vw, 110px);
  height: clamp(70px, 8.5vw, 110px);
  margin-top: clamp(8px, 2vh, 24px);
  box-sizing: border-box;
}
/* intro: appena il telefono preme INIZIA il logo sfuma in 1,5 s e restano solo i testi fluttuanti */
.logo {
  transition: opacity 1.5s ease;
}
.logo.gone {
  opacity: 0;
}
.label {
  margin: 0;
  font-size: clamp(13px, 1.5vw, 20px);
  letter-spacing: 0.18em;
  text-transform: uppercase;
}
.sub {
  margin: 0;
  font-family: var(--font-serif);
  font-size: clamp(1.2rem, 2.2vw, 1.9rem);
}
.entry .code {
  font-size: clamp(14px, 1.4vw, 18px);
  letter-spacing: 0.4em;
  padding-left: 0.4em;
  opacity: 0.55;
}
.entry small {
  font-size: 12px;
  letter-spacing: 0.08em;
  color: #8a5a44;
}

.card {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  padding: 16px 20px 14px;
  text-align: center;
  color: #3d4752;
  background: rgba(255, 255, 255, 0.82);
  border-radius: 16px;
  box-shadow: 0 6px 30px rgba(40, 50, 60, 0.15);
}
.card img {
  display: block;
  margin: 0 auto;
  border-radius: 8px;
}
.card .code {
  margin-top: 8px;
  font-size: 28px;
  letter-spacing: 0.3em;
  padding-left: 0.3em;
}
.card p {
  margin: 4px 0 0;
  font-size: 14px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
.card small {
  display: block;
  margin-top: 6px;
  font-size: 12px;
  color: #8a5a44;
}
</style>

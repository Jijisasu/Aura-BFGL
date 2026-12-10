<script setup>
import { ref, onMounted } from 'vue'
import QRCode from 'qrcode'

// Scheda con QR e codice per abbinare il telefono (usata da Stadio 1 e Stadio 2)
const props = defineProps({ code: String, everPaired: Boolean })
const qr = ref('')
const joinUrl = `${location.origin}/c/${props.code}`

onMounted(() => {
  QRCode.toDataURL(joinUrl, { margin: 1, width: 360, color: { dark: '#2f3943', light: '#ffffff' } }).then(
    (url) => (qr.value = url)
  )
})
</script>

<template>
  <div class="card">
    <img v-if="qr" :src="qr" alt="QR code" width="180" height="180" />
    <div class="code">{{ code }}</div>
    <p>Inquadra con il telefono</p>
    <small v-if="everPaired" role="status">Telefono disconnesso</small>
  </div>
</template>

<style scoped>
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
.code {
  margin-top: 8px;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: 0.3em;
  padding-left: 0.3em;
}
.card p {
  margin: 4px 0 0;
  font-size: 15px;
}
.card small {
  display: block;
  margin-top: 6px;
  font-size: 12px;
  color: #8a5a44;
}
</style>

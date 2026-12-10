<script setup>
// Logo CRYPTA. E' una maschera: il colore e' quello del testo (`color` del genitore), cosi' si legge sia
// sulla nebbia chiara sia sulle scene scure. La larghezza si imposta con la prop `width` (qualunque unita' CSS).
defineProps({ width: { type: String, default: '12rem' } })
</script>

<template>
  <span class="logo" role="img" aria-label="CRYPTA" :style="{ width }"></span>
</template>

<style scoped>
.logo {
  display: block;
  aspect-ratio: 1080 / 790.7;
  background-color: currentColor;
  -webkit-mask: url('../assets/logo-crypta.svg') center / contain no-repeat;
  mask: url('../assets/logo-crypta.svg') center / contain no-repeat;
}
</style>

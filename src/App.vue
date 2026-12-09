<script setup>
import { ref } from 'vue'
import IntroNebbia from './components/IntroNebbia.vue'
import Benvenuto from './components/Benvenuto.vue'

// L'intro viene mostrata una sola volta per caricamento pagina
const view = ref('intro') // intro | benvenuto
</script>

<template>
  <Transition name="fade" mode="out-in">
    <IntroNebbia v-if="view === 'intro'" @done="view = 'benvenuto'" />
    <Benvenuto v-else />
  </Transition>
</template>

<style>
.fade-enter-active {
  transition: opacity 1s ease;
}
.fade-enter-from {
  opacity: 0;
}
</style>

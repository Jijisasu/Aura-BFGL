<script setup>
// Badge a pillola in alto a sinistra: nome del livello. tone 'light' = per sfondi chiari (nebbia), 'dark' = per scene scure.
defineProps({ tone: { type: String, default: 'dark' } })
</script>

<template>
  <div class="badge" :class="tone"><slot /></div>
</template>

<style scoped>
.badge {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 24px);
  left: 28px;
  padding: 8px 18px;
  font-family: var(--font-ui);
  font-size: clamp(11px, 1.05vw, 14px);
  letter-spacing: 0.16em;
  text-transform: uppercase;
  white-space: nowrap;
  border: 1.5px solid currentColor;
  border-radius: 999px;
  pointer-events: none;
}
.badge.light {
  color: #2f3943;
  background: rgba(255, 255, 255, 0.4);
}
.badge.dark {
  color: #f4efe6;
  background: rgba(14, 10, 7, 0.5);
}
</style>

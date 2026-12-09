<template><component :is="activeView" /></template>

<script setup>
import { computed, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const program = defineAsyncComponent(() => import('./RadioProgramView.vue'))
const music = defineAsyncComponent(() => import('./MusicPlayerView.vue'))
// Never instantiate the real player in the Pages showcase.
const activeView = computed(() => import.meta.env.MODE === 'pages-preview' || route.query.demo === '1' ? program : music)
</script>

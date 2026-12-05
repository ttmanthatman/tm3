<script setup lang="ts">
import type { WinterClockFace } from "./winterScenes";
import type { beijingClockTime } from "./beijingClock";
defineProps<{ face: WinterClockFace; time: ReturnType<typeof beijingClockTime> }>();
</script>

<template>
  <svg class="winter-tower-clock" viewBox="0 0 100 100" :data-beijing-time="time.label"
    :style="{ left: `${face.x}px`, top: `${face.y}px`, width: `${face.width}px`, height: `${face.height}px`, transform: `translate(-50%, -50%) skewY(${face.tilt}deg)` }">
    <circle cx="50" cy="50" r="48" fill="#f4dcad" stroke="#9a6235" stroke-width="4" />
    <path v-for="hour in 12" :key="hour" d="M50 10 V18" stroke="#745132" stroke-width="3" :transform="`rotate(${hour * 30} 50 50)`" />
    <path class="clock-hour" d="M50 52 V28" stroke="#503f2a" stroke-width="6" stroke-linecap="round" :transform="`rotate(${time.hour} 50 50)`" />
    <path class="clock-minute" d="M50 54 V15" stroke="#503f2a" stroke-width="4" stroke-linecap="round" :transform="`rotate(${time.minute} 50 50)`" />
    <path class="clock-second" d="M50 58 V13" stroke="#b64031" stroke-width="2" :transform="`rotate(${time.second} 50 50)`" />
    <circle cx="50" cy="50" r="4" fill="#68482d" />
  </svg>
</template>

<style scoped>
.winter-tower-clock { position: absolute; overflow: visible; }
@media (prefers-reduced-motion: reduce) { .clock-second { display: none; } }
</style>

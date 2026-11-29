<template>
  <div class="christmas-channel-banner">
    <div><small>郑州 · 雪夜相聚</small><strong>圣诞平安</strong></div>
    <svg aria-hidden="true" viewBox="0 0 100 72" focusable="false">
      <g fill="none" stroke="#476b53" stroke-linecap="round">
        <path d="M94 4Q67 34 30 57M81 19L66 15M81 19L84 36M68 32L50 27M68 32L72 49M52 43L37 39M52 43L53 58" stroke-width="2" />
        <path d="M87 13L76 8M87 13L92 27M75 25L58 20M75 25L79 43M60 38L43 33M60 38L63 55M43 49L28 46M43 49L43 62" stroke-width="3" />
      </g>
      <path d="M29 12v18" stroke="#ba9456" />
      <circle cx="29" cy="37" r="11" fill="#a43743" />
      <path d="M22 30Q24 27 29 28" fill="none" stroke="#f9d7ba" stroke-width="2" stroke-linecap="round" />
      <path d="M22 13Q14 3 13 11Q14 17 22 13Q30 3 31 11Q30 17 22 13L19 23M22 13L27 22" fill="none" stroke="#a43743" stroke-width="2" />
      <path d="M15 49l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#c7a161" />
    </svg>
  </div>
</template>

<style scoped>
.christmas-channel-banner {
  flex: 0 0 auto; min-height: 82px; padding: 14px 18px;
  display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid #cbb8875c;
  background: radial-gradient(ellipse at top right, #ead8a64d, transparent 72%);
}
.christmas-channel-banner small { display: block; color: #7d6b4c; font-size: 11px; letter-spacing: .12em; }
.christmas-channel-banner strong { display: block; margin-top: 5px; color: #315443; font-size: 22px; font-weight: 500; letter-spacing: .2em; }
.christmas-channel-banner svg { flex: 0 0 84px; width: 84px; height: 60px; }
</style>

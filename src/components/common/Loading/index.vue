<template>
  <section class="sp-loading-container" role="status" aria-label="Loading">
    <svg class="sp-activity-spinner" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(0 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(30 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(60 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(90 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(120 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(150 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(180 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(210 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(240 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(270 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(300 16 16)" />
      <rect x="14.75" y="2" width="2.5" height="7.5" rx="1.25" transform="rotate(330 16 16)" />
    </svg>
  </section>
</template>

<style scoped>
.sp-loading-container {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  width: 100%;
  color: var(--sp-text-secondary, currentColor);
}

.sp-activity-spinner {
  width: 26px;
  height: 26px;
  display: block;
}

.sp-activity-spinner rect {
  fill: currentColor;
  opacity: 0.16;
  animation: sp-activity-spoke 1s linear infinite;
}

.sp-activity-spinner rect:nth-child(1) { animation-delay: -0.9167s; }
.sp-activity-spinner rect:nth-child(2) { animation-delay: -0.8333s; }
.sp-activity-spinner rect:nth-child(3) { animation-delay: -0.75s; }
.sp-activity-spinner rect:nth-child(4) { animation-delay: -0.6667s; }
.sp-activity-spinner rect:nth-child(5) { animation-delay: -0.5833s; }
.sp-activity-spinner rect:nth-child(6) { animation-delay: -0.5s; }
.sp-activity-spinner rect:nth-child(7) { animation-delay: -0.4167s; }
.sp-activity-spinner rect:nth-child(8) { animation-delay: -0.3333s; }
.sp-activity-spinner rect:nth-child(9) { animation-delay: -0.25s; }
.sp-activity-spinner rect:nth-child(10) { animation-delay: -0.1667s; }
.sp-activity-spinner rect:nth-child(11) { animation-delay: -0.0833s; }
.sp-activity-spinner rect:nth-child(12) { animation-delay: 0s; }

@keyframes sp-activity-spoke {
  0% {
    opacity: 0.96;
  }
  100% {
    opacity: 0.14;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sp-activity-spinner rect {
    animation: none;
    opacity: 0.55;
  }
}
</style>

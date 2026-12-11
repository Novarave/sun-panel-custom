<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ItemIcon, SvgIcon } from '@/components/common'
import { useDockPins } from '@/hooks/useDockPins'

const props = defineProps<{
  allItems: Panel.ItemInfo[]
  onlineSummary?: string
}>()

const emit = defineEmits<{
  (e: 'launch', item: Panel.ItemInfo): void
  (e: 'open-search'): void
  (e: 'open-theme'): void
  (e: 'jump-telemetry'): void
}>()

const { locale } = useI18n({ useScope: 'global' })
const { pinnedItemIds } = useDockPins()

const isZh = computed(() => String(locale.value || '').toLowerCase().startsWith('zh'))
const dockLabels = computed(() => isZh.value
  ? {
      search: 'Spotlight 搜索 (⌘K)',
      telemetry: '服务与 VPS 探针监控',
      theme: '外观与毛玻璃工坊',
    }
  : {
      search: 'Spotlight Search (⌘K)',
      telemetry: 'Services & VPS Telemetry',
      theme: 'Appearance & Glass Studio',
    })

const MAGNIFY_RADIUS = 144
const MAX_SCALE_DELTA = 0.26
const MARGIN_EXPAND_PX = 22
const MAX_LIFT_PX = 8.5
const SETTLE_MS = 300

const dockRef = ref<HTMLElement | null>(null)
const isTracking = ref(false)
const pointerX = ref<number | null>(null)
const bouncingIdx = ref<number | null>(null)

const itemElMap = new Map<number, HTMLElement>()
let cachedCenters: number[] = []
let lastLeaveAt = 0
let rafId: number | null = null
let pendingClientX: number | null = null
let bounceTimer: ReturnType<typeof setTimeout> | null = null
let bounceRafId: number | null = null

const preferredKeywords = [
  'moviepilot',
  '1panel',
  'npm',
  'chatgpt',
  'claude',
  'deepseek',
  'github',
  'youtube',
  '探针',
  '我的官网',
]

const dockApps = computed<Panel.ItemInfo[]>(() => {
  const list = props.allItems || []
  if (list.length === 0)
    return []

  const byId = new Map<number, Panel.ItemInfo>()
  for (const item of list) {
    if (item.id)
      byId.set(item.id, item)
  }

  // Prefer explicit user pins from right-click menu
  const pinned: Panel.ItemInfo[] = []
  for (const id of pinnedItemIds.value) {
    const found = byId.get(id)
    if (found)
      pinned.push(found)
  }
  if (pinned.length > 0)
    return pinned.slice(0, 8)

  // Smart default curated quick-launch dock from user's real items
  const picked: Panel.ItemInfo[] = []
  const usedIds = new Set<number>()
  for (const kw of preferredKeywords) {
    if (picked.length >= 7)
      break
    const match = list.find((item) => {
      if (!item.id || usedIds.has(item.id))
        return false
      const t = (item.title || '').toLowerCase()
      return t === kw || t.includes(kw)
    })
    if (match && match.id) {
      picked.push(match)
      usedIds.add(match.id)
    }
  }
  for (const item of list) {
    if (picked.length >= 7)
      break
    if (item.id && !usedIds.has(item.id) && item.icon?.src) {
      picked.push(item)
      usedIds.add(item.id)
    }
  }
  return picked
})

function setItemRef(index: number, el: unknown) {
  if (el instanceof HTMLElement)
    itemElMap.set(index, el)
  else
    itemElMap.delete(index)
}

function cacheItemCenters() {
  const dockEl = dockRef.value
  if (!dockEl)
    return
  const dockRect = dockEl.getBoundingClientRect()
  const total = dockApps.value.length + 3
  const centers: number[] = []
  for (let i = 0; i < total; i++) {
    const el = itemElMap.get(i)
    if (!el) {
      centers.push(0)
      continue
    }
    if (el.offsetParent === dockEl) {
      centers.push(dockRect.left + el.offsetLeft + el.offsetWidth / 2)
    }
    else {
      const rect = el.getBoundingClientRect()
      centers.push(rect.left + rect.width / 2)
    }
  }
  cachedCenters = centers
}

function handleResize() {
  if (isTracking.value)
    cachedCenters = []
  else
    cacheItemCenters()
}

function schedulePointerUpdate(clientX: number) {
  pendingClientX = clientX
  if (rafId !== null)
    return
  rafId = requestAnimationFrame(() => {
    rafId = null
    if (isTracking.value)
      pointerX.value = pendingClientX
  })
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function ensureRestingCenters() {
  const total = dockApps.value.length + 3
  const hasSettled = Date.now() - lastLeaveAt >= SETTLE_MS
  if (cachedCenters.length !== total || (!isTracking.value && hasSettled))
    cacheItemCenters()
}

function onDockPointerEnter(e: PointerEvent) {
  if (e.pointerType === 'touch' || prefersReducedMotion())
    return
  ensureRestingCenters()
  isTracking.value = true
  schedulePointerUpdate(e.clientX)
}

function onDockPointerMove(e: PointerEvent) {
  if (e.pointerType === 'touch')
    return
  if (prefersReducedMotion()) {
    if (isTracking.value)
      onDockPointerLeave()
    return
  }
  if (!isTracking.value || cachedCenters.length !== dockApps.value.length + 3) {
    ensureRestingCenters()
    isTracking.value = true
  }
  schedulePointerUpdate(e.clientX)
}

function onDockPointerLeave() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  pendingClientX = null
  isTracking.value = false
  pointerX.value = null
  lastLeaveAt = Date.now()
}

function computeMetrics(index: number) {
  const px = pointerX.value
  const cx = cachedCenters[index]
  if (!isTracking.value || px === null || !cx)
    return { scale: 1, lift: 0, margin: 0 }

  const dist = Math.abs(cx - px)
  if (dist >= MAGNIFY_RADIUS)
    return { scale: 1, lift: 0, margin: 0 }

  const ratio = dist / MAGNIFY_RADIUS
  const influence = 0.5 * (1 + Math.cos(ratio * Math.PI))
  const scaleDelta = MAX_SCALE_DELTA * influence
  const scale = 1 + scaleDelta
  const lift = MAX_LIFT_PX * influence
  const margin = scaleDelta * MARGIN_EXPAND_PX
  return { scale, lift, margin }
}

function itemMotionStyle(index: number) {
  const { lift, scale } = computeMetrics(index)
  return {
    transform: `translate3d(0, ${(-lift).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
  }
}

function itemContainerStyle(index: number) {
  const { lift, margin } = computeMetrics(index)
  return {
    'marginInline': `${margin.toFixed(2)}px`,
    '--dock-lift': `${lift.toFixed(2)}px`,
  }
}

function triggerBounce(index: number) {
  if (prefersReducedMotion())
    return
  if (bounceTimer !== null) {
    clearTimeout(bounceTimer)
    bounceTimer = null
  }
  if (bounceRafId !== null) {
    cancelAnimationFrame(bounceRafId)
    bounceRafId = null
  }
  bouncingIdx.value = null
  bounceRafId = requestAnimationFrame(() => {
    bounceRafId = null
    bouncingIdx.value = index
    bounceTimer = setTimeout(() => {
      bouncingIdx.value = null
      bounceTimer = null
    }, 370)
  })
}

function handleLaunch(item: Panel.ItemInfo, index: number) {
  triggerBounce(index)
  emit('launch', item)
}

function handleOpenSearch(index: number) {
  onDockPointerLeave()
  triggerBounce(index)
  emit('open-search')
}

function handleJumpTelemetry(index: number) {
  triggerBounce(index)
  emit('jump-telemetry')
}

function getDockSquircleStyle(item: Panel.ItemInfo) {
  const raw = (item.backgroundColor || item.icon?.backgroundColor || '').trim()
  if (!raw || raw.toLowerCase() === '#2a2a2a6b')
    return undefined
  return { backgroundColor: raw, backgroundImage: 'none' }
}

function handleOpenTheme(index: number) {
  onDockPointerLeave()
  triggerBounce(index)
  emit('open-theme')
}

watch(() => dockApps.value.length, () => {
  cachedCenters = []
  nextTick(() => {
    if (!isTracking.value)
      cacheItemCenters()
  })
})

onMounted(() => {
  nextTick(() => {
    cacheItemCenters()
  })
  window.addEventListener('resize', handleResize, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  if (bounceRafId !== null) {
    cancelAnimationFrame(bounceRafId)
    bounceRafId = null
  }
  if (bounceTimer !== null) {
    clearTimeout(bounceTimer)
    bounceTimer = null
  }
})
</script>

<template>
  <div v-if="dockApps.length > 0" class="macos-dock-anchor">
    <div
      ref="dockRef"
      class="macos-dock"
      :class="{ 'is-tracking': isTracking }"
      @pointerenter="onDockPointerEnter"
      @pointermove="onDockPointerMove"
      @pointerleave="onDockPointerLeave"
    >
      <!-- Pinned / Quick-Launch Apps -->
      <button
        v-for="(item, idx) in dockApps"
        :key="item.id || idx"
        :ref="el => setItemRef(idx, el)"
        type="button"
        class="dock-app-item"
        :style="itemContainerStyle(idx)"
        @click="handleLaunch(item, idx)"
      >
        <span class="dock-tooltip">{{ item.title }}</span>
        <div class="dock-motion" :style="itemMotionStyle(idx)">
          <div class="dock-press" :class="{ 'is-bouncing': bouncingIdx === idx }">
            <div
              class="dock-squircle"
              :style="getDockSquircleStyle(item)"
            >
              <ItemIcon :item-icon="item.icon" :fallback-text="item.title" :size="40" />
            </div>
            <span class="dock-active-dot" />
          </div>
        </div>
      </button>

      <span class="dock-sep" />

      <!-- System Quick Controls -->
      <button
        :ref="el => setItemRef(dockApps.length, el)"
        type="button"
        class="dock-sys-item"
        :style="itemContainerStyle(dockApps.length)"
        @click="handleOpenSearch(dockApps.length)"
      >
        <span class="dock-tooltip">{{ dockLabels.search }}</span>
        <div class="dock-motion" :style="itemMotionStyle(dockApps.length)">
          <div class="dock-press" :class="{ 'is-bouncing': bouncingIdx === dockApps.length }">
            <div class="dock-sys-tile">
              <SvgIcon icon="iconamoon:search-fill" class="w-[18px] h-[18px]" />
            </div>
          </div>
        </div>
      </button>

      <button
        :ref="el => setItemRef(dockApps.length + 1, el)"
        type="button"
        class="dock-sys-item"
        :style="itemContainerStyle(dockApps.length + 1)"
        @click="handleJumpTelemetry(dockApps.length + 1)"
      >
        <span class="dock-tooltip">{{ props.onlineSummary || dockLabels.telemetry }}</span>
        <div class="dock-motion" :style="itemMotionStyle(dockApps.length + 1)">
          <div class="dock-press" :class="{ 'is-bouncing': bouncingIdx === dockApps.length + 1 }">
            <div class="dock-sys-tile is-telemetry">
              <svg class="w-[19px] h-[19px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="22 12 18 12 15 20 9 4 6 12 2 12" />
              </svg>
              <span class="sys-live-dot" />
            </div>
          </div>
        </div>
      </button>

      <button
        :ref="el => setItemRef(dockApps.length + 2, el)"
        type="button"
        class="dock-sys-item"
        :style="itemContainerStyle(dockApps.length + 2)"
        @click="handleOpenTheme(dockApps.length + 2)"
      >
        <span class="dock-tooltip">{{ dockLabels.theme }}</span>
        <div class="dock-motion" :style="itemMotionStyle(dockApps.length + 2)">
          <div class="dock-press" :class="{ 'is-bouncing': bouncingIdx === dockApps.length + 2 }">
            <div class="dock-sys-tile">
              <SvgIcon icon="ion:color-palette-outline" class="w-[19px] h-[19px]" />
            </div>
          </div>
        </div>
      </button>
    </div>
  </div>
</template>

<style scoped>
.macos-dock-anchor {
  position: fixed;
  left: 50%;
  bottom: 14px;
  transform: translate3d(-50%, 0, 0);
  z-index: 45;
  pointer-events: none;
  max-width: calc(100vw - 24px);
}

.macos-dock {
  position: relative;
  pointer-events: auto;
  display: inline-flex;
  align-items: flex-end;
  gap: 8px;
  padding: 7px 14px 6px;
  border-radius: 22px;
  background: rgba(14, 22, 36, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.20);
  backdrop-filter: blur(36px) saturate(175%);
  -webkit-backdrop-filter: blur(36px) saturate(175%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    inset 0 -0.5px 0 rgba(255, 255, 255, 0.12),
    0 22px 52px -12px rgba(2, 8, 18, 0.56),
    0 4px 14px rgba(2, 8, 18, 0.28);
}

.dock-app-item,
.dock-sys-item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0;
  border: none;
  outline: none;
  background: transparent;
  cursor: pointer;
  flex-shrink: 0;
  margin-inline: 0;
  transition: margin-inline 260ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.macos-dock.is-tracking .dock-app-item,
.macos-dock.is-tracking .dock-sys-item {
  transition: margin-inline 140ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
}

.dock-motion {
  transform-origin: bottom center;
  transform: translate3d(0, 0, 0) scale(1);
  transition: transform 260ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.macos-dock.is-tracking .dock-motion {
  will-change: transform;
  transition: transform 140ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
}

.dock-press {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  transform-origin: bottom center;
  transition: transform 140ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
}

.dock-app-item:active .dock-press,
.dock-sys-item:active .dock-press {
  transform: scale(0.92);
}

.dock-press.is-bouncing {
  animation: sp-dock-bounce 360ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
}

@keyframes sp-dock-bounce {
  0% {
    transform: translate3d(0, 0, 0) scale(1);
  }
  32% {
    transform: translate3d(0, -10px, 0) scale(1.03, 0.98);
  }
  62% {
    transform: translate3d(0, 0, 0) scale(0.98, 1.02);
  }
  82% {
    transform: translate3d(0, -3.5px, 0) scale(1.01, 0.99);
  }
  100% {
    transform: translate3d(0, 0, 0) scale(1);
  }
}

.dock-squircle {
  width: 40px;
  height: 40px;
  border-radius: 11px;
  overflow: hidden;
  background: linear-gradient(155deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.08));
  box-shadow:
    inset 0 0.75px 0 rgba(255, 255, 255, 0.52),
    0 6px 14px -4px rgba(2, 8, 18, 0.42);
}

.dock-active-dot {
  width: 3.5px;
  height: 3.5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.78);
  opacity: 0.62;
}

.dock-sep {
  width: 1px;
  height: 30px;
  margin: 0 3px 6px;
  background: rgba(255, 255, 255, 0.22);
  opacity: 0.85;
  flex-shrink: 0;
}

.dock-sys-tile {
  position: relative;
  width: 40px;
  height: 40px;
  margin-bottom: 6px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.92);
  background: rgba(255, 255, 255, 0.10);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: inset 0 0.75px 0 rgba(255, 255, 255, 0.30);
  transition: background-color 180ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1)), border-color 180ms ease;
}

.dock-sys-item:hover .dock-sys-tile {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(255, 255, 255, 0.32);
}

.sys-live-dot {
  position: absolute;
  top: 7px;
  right: 7px;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--sp-ok);
  box-shadow: 0 0 0 2px var(--sp-ok-soft);
}

.dock-tooltip {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 50%;
  transform: translate3d(-50%, calc(var(--dock-lift, 0px) * -1 + 4px), 0) scale(0.94);
  transform-origin: bottom center;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: -0.005em;
  white-space: nowrap;
  color: var(--sp-tooltip-text, rgba(255, 255, 255, 0.96));
  background: var(--sp-tooltip-bg, rgba(14, 24, 38, 0.92));
  border: 1px solid var(--sp-tooltip-border, rgba(255, 255, 255, 0.18));
  box-shadow: 0 10px 26px -6px rgba(0, 0, 0, 0.32), 0 2px 6px rgba(0, 0, 0, 0.14);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  pointer-events: none;
  opacity: 0;
  transition:
    opacity 160ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    transform 180ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.dock-app-item:hover .dock-tooltip,
.dock-sys-item:hover .dock-tooltip,
.dock-app-item:focus-visible .dock-tooltip,
.dock-sys-item:focus-visible .dock-tooltip {
  opacity: 1;
  transform: translate3d(-50%, calc(var(--dock-lift, 0px) * -1 - 2px), 0) scale(1);
}

@media (max-width: 720px) {
  .macos-dock-anchor {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dock-app-item,
  .dock-sys-item,
  .macos-dock.is-tracking .dock-app-item,
  .macos-dock.is-tracking .dock-sys-item,
  .dock-motion,
  .macos-dock.is-tracking .dock-motion,
  .dock-press,
  .dock-tooltip,
  .dock-sys-tile {
    transition-duration: 0.01ms !important;
  }

  .dock-press.is-bouncing {
    animation: none !important;
  }

  .dock-app-item:active .dock-press,
  .dock-sys-item:active .dock-press {
    transform: none !important;
  }
}
</style>

<style>
[data-sp-theme='ivory-paper'] .macos-dock,
[data-sp-theme='ivory-paper'] .macos-dock-anchor .macos-dock {
  background: rgba(250, 252, 255, 0.78);
  border-color: rgba(15, 23, 42, 0.10);
  backdrop-filter: blur(36px) saturate(185%);
  -webkit-backdrop-filter: blur(36px) saturate(185%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.94),
    inset 0 -0.5px 0 rgba(15, 23, 42, 0.06),
    0 18px 42px -12px rgba(15, 23, 42, 0.18),
    0 3px 10px rgba(15, 23, 42, 0.08);
  color: rgba(15, 23, 42, 0.90);
}

[data-sp-theme='ivory-paper'] .macos-dock-anchor .dock-sys-tile {
  color: rgba(15, 23, 42, 0.88);
  background: rgba(15, 23, 42, 0.06);
  border-color: rgba(15, 23, 42, 0.10);
  box-shadow: inset 0 0.75px 0 rgba(255, 255, 255, 0.85);
}

[data-sp-theme='ivory-paper'] .macos-dock-anchor .dock-sys-item:hover .dock-sys-tile {
  color: rgba(15, 23, 42, 0.96);
  background: rgba(15, 23, 42, 0.11);
  border-color: rgba(15, 23, 42, 0.18);
}

[data-sp-theme='ivory-paper'] .macos-dock-anchor .dock-sep {
  background: rgba(15, 23, 42, 0.14);
}

[data-sp-theme='ivory-paper'] .macos-dock-anchor .dock-active-dot {
  background: rgba(15, 23, 42, 0.56);
}

[data-sp-theme='ivory-paper'] .macos-dock-anchor .dock-squircle {
  background-color: rgba(255, 255, 255, 0.88);
  background-image: none;
  box-shadow:
    inset 0 0.75px 0 rgba(255, 255, 255, 0.96),
    0 5px 12px -4px rgba(15, 23, 42, 0.18);
}

[data-sp-theme='ivory-paper'] .macos-dock-anchor .dock-tooltip {
  color: rgba(15, 23, 42, 0.92);
  background: rgba(250, 252, 255, 0.92);
  border-color: rgba(15, 23, 42, 0.10);
  box-shadow: 0 10px 24px -6px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08);
}

html[data-sp-theme='warm-dusk'] .macos-dock,
html[data-sp-theme='warm-dusk'] .macos-dock-anchor .macos-dock {
  background: rgba(34, 23, 19, 0.68);
  border-color: rgba(255, 234, 214, 0.24);
  backdrop-filter: blur(36px) saturate(180%);
  -webkit-backdrop-filter: blur(36px) saturate(180%);
  box-shadow:
    inset 0 1px 0 rgba(255, 239, 222, 0.36),
    inset 0 -0.5px 0 rgba(255, 234, 214, 0.12),
    0 22px 52px -12px rgba(14, 8, 5, 0.58),
    0 4px 14px rgba(14, 8, 5, 0.30);
}

html[data-sp-theme='warm-dusk'] .macos-dock-anchor .dock-sys-tile {
  color: rgba(255, 248, 240, 0.94);
  background: rgba(255, 236, 218, 0.10);
  border-color: rgba(255, 234, 214, 0.18);
  box-shadow: inset 0 0.75px 0 rgba(255, 239, 222, 0.28);
}

html[data-sp-theme='warm-dusk'] .macos-dock-anchor .dock-sys-item:hover .dock-sys-tile {
  background: rgba(255, 236, 218, 0.18);
  border-color: rgba(255, 234, 214, 0.34);
}

html[data-sp-theme='warm-dusk'] .macos-dock-anchor .dock-sep {
  background: rgba(255, 234, 214, 0.22);
}

html[data-sp-theme='warm-dusk'] .macos-dock-anchor .dock-active-dot {
  background: rgba(255, 244, 232, 0.80);
}
</style>

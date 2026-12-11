<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ProbeNodesResponse } from '@/api/probe'
import type { ServiceMonitorListResp, ServiceMonitorView } from '@/api/serviceMonitor'

const props = defineProps<{
  probeSummary: ProbeNodesResponse['summary'] | null
  serviceSummary: ServiceMonitorListResp['summary'] | null
  serviceItems: ServiceMonitorView[]
}>()

const emit = defineEmits<{
  (e: 'jump', anchorId: string): void
}>()

const { locale } = useI18n({ useScope: 'global' })

const isZh = computed(() => String(locale.value || '').toLowerCase().startsWith('zh'))

const copy = computed(() => isZh.value
  ? {
      title: '云端实时概览',
      allMonitors: '全部监控',
      vpsOnline: 'VPS 在线',
      clusterCpu: '集群 CPU',
      clusterMem: '集群内存',
      uptime: '可用',
      offline: '离线',
      pending: '检测中',
    }
  : {
      title: 'Cloud Live Overview',
      allMonitors: 'All Monitors',
      vpsOnline: 'VPS Online',
      clusterCpu: 'Cluster CPU',
      clusterMem: 'Cluster RAM',
      uptime: 'Uptime',
      offline: 'Offline',
      pending: 'Checking',
    })

const RING_R = 20
const RING_C = 2 * Math.PI * RING_R

let cachedRect: DOMRect | null = null
let sheenEl: HTMLElement | null = null
let sheenRafId: number | null = null
let pendingMx = 0
let pendingMy = 0

function safeNumber(value: unknown, fallback = 0): number {
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

function formatPercent(value: unknown, digits = 0): string {
  if (value === null || value === undefined)
    return '--'
  const num = Number(value)
  return Number.isFinite(num) ? `${num.toFixed(digits)}%` : '--'
}

function formatLatency(value: unknown): string {
  if (value === null || value === undefined)
    return '--'
  const num = Number(value)
  return Number.isFinite(num) ? `${Math.round(num)}ms` : '--'
}

function hasValidSsl(days: unknown): boolean {
  if (days === null || days === undefined)
    return false
  const num = Number(days)
  return Number.isFinite(num) && num >= 0
}

function ringOffset(pct: number): number {
  const clamped = Math.max(0, Math.min(100, safeNumber(pct, 0)))
  return RING_C * (1 - clamped / 100)
}

function formatSpeed(bps: unknown): string {
  const safeBps = safeNumber(bps, 0)
  if (safeBps <= 0)
    return '0 B/s'
  const units = ['B/s', 'KB/s', 'MB/s', 'GB/s']
  let i = 0
  let v = safeBps
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`
}

const vpsOnlinePct = computed(() => {
  const s = props.probeSummary
  const total = safeNumber(s?.totalNodes, 0)
  const online = safeNumber(s?.onlineNodes, 0)
  if (!s || total <= 0)
    return 0
  return (online / total) * 100
})

const vpsOnlineText = computed(() => {
  const s = props.probeSummary
  if (!s)
    return '--'
  return `${safeNumber(s.onlineNodes, 0)}/${safeNumber(s.totalNodes, 0)}`
})

const cpuPct = computed(() => safeNumber(props.probeSummary?.avgCpu, 0))
const memPct = computed(() => safeNumber(props.probeSummary?.avgMem, 0))

const cpuPctText = computed(() => {
  if (!props.probeSummary)
    return '--'
  return formatPercent(props.probeSummary.avgCpu ?? 0, 0)
})

const memPctText = computed(() => {
  if (!props.probeSummary)
    return '--'
  return formatPercent(props.probeSummary.avgMem ?? 0, 0)
})

const avgUptimeText = computed(() => {
  const s = props.serviceSummary
  if (!s || s.avgUptime === null || s.avgUptime === undefined)
    return '--'
  return formatPercent(s.avgUptime, 1)
})

const overallDotClass = computed(() => {
  if (safeNumber(props.serviceSummary?.down, 0) > 0)
    return 'sp-dot-down'
  if (safeNumber(props.probeSummary?.offlineNodes, 0) > 0)
    return 'sp-dot-degraded'
  if (safeNumber(props.serviceSummary?.degraded, 0) > 0)
    return 'sp-dot-degraded'
  return 'sp-dot-up sp-dot-live'
})

const highlightServices = computed(() => {
  return Array.isArray(props.serviceItems) ? props.serviceItems.slice(0, 4) : []
})

function serviceTooltip(svc: ServiceMonitorView): string {
  const latencyText = svc.status === 'down'
    ? copy.value.offline
    : svc.status === 'pending'
      ? copy.value.pending
      : formatLatency(svc.latencyMs)
  const sslText = hasValidSsl(svc.sslDaysLeft) ? ` · SSL ${safeNumber(svc.sslDaysLeft, 0)}d` : ''
  return `${svc.name || '--'} · ${latencyText}${sslText}`
}

function serviceLatencyText(svc: ServiceMonitorView): string {
  if (svc.status === 'down')
    return copy.value.offline
  if (svc.status === 'pending')
    return copy.value.pending
  return formatLatency(svc.latencyMs)
}

function flushSheen() {
  sheenRafId = null
  if (!sheenEl)
    return
  sheenEl.style.setProperty('--sp-mx', `${Math.round(pendingMx)}px`)
  sheenEl.style.setProperty('--sp-my', `${Math.round(pendingMy)}px`)
  sheenEl.style.setProperty('--sp-sheen', '1')
}

function onPointerEnter(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement | null
  if (!el)
    return
  sheenEl = el
  cachedRect = el.getBoundingClientRect()
  pendingMx = e.clientX - cachedRect.left
  pendingMy = e.clientY - cachedRect.top
  if (sheenRafId === null)
    sheenRafId = requestAnimationFrame(flushSheen)
}

function onPointerMove(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement | null
  if (!el)
    return
  sheenEl = el
  if (!cachedRect)
    cachedRect = el.getBoundingClientRect()
  pendingMx = e.clientX - cachedRect.left
  pendingMy = e.clientY - cachedRect.top
  if (sheenRafId === null)
    sheenRafId = requestAnimationFrame(flushSheen)
}

function onPointerLeave(e: PointerEvent) {
  if (sheenRafId !== null) {
    cancelAnimationFrame(sheenRafId)
    sheenRafId = null
  }
  cachedRect = null
  const el = (e.currentTarget as HTMLElement | null) || sheenEl
  if (el)
    el.style.setProperty('--sp-sheen', '0')
}

onBeforeUnmount(() => {
  if (sheenRafId !== null) {
    cancelAnimationFrame(sheenRafId)
    sheenRafId = null
  }
  cachedRect = null
  sheenEl = null
})
</script>

<template>
  <aside
    class="cockpit-tray sp-glass-tray sp-fade-up"
    @pointerenter="onPointerEnter"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <!-- 顶部标题行 -->
    <div class="cockpit-head">
      <div class="cockpit-title-wrap">
        <span class="sp-dot" :class="overallDotClass" />
        <h2 class="cockpit-title sp-section-title">
          {{ copy.title }}
        </h2>
      </div>
      <button type="button" class="cockpit-jump-btn" @click="emit('jump', 'service-health-anchor')">
        <span>{{ copy.allMonitors }}</span>
        <span class="cockpit-arrow">↘</span>
      </button>
    </div>

    <!-- 3 组 Apple Watch 风格光学进度环 -->
    <div class="cockpit-rings">
      <!-- 1. VPS 节点在线 -->
      <button type="button" class="ring-cell" @click="emit('jump', 'probe-monitor-anchor')">
        <div class="ring-svg-wrap">
          <svg class="ring-svg" viewBox="0 0 50 50">
            <circle class="ring-track" cx="25" cy="25" :r="RING_R" />
            <circle
              class="ring-arc is-ok"
              cx="25"
              cy="25"
              :r="RING_R"
              :stroke-dasharray="RING_C"
              :stroke-dashoffset="ringOffset(vpsOnlinePct)"
            />
          </svg>
          <span class="ring-val sp-mono">
            {{ vpsOnlineText }}
          </span>
        </div>
        <span class="ring-label">{{ copy.vpsOnline }}</span>
      </button>

      <!-- 2. 集群平均 CPU -->
      <button type="button" class="ring-cell" @click="emit('jump', 'probe-monitor-anchor')">
        <div class="ring-svg-wrap">
          <svg class="ring-svg" viewBox="0 0 50 50">
            <circle class="ring-track" cx="25" cy="25" :r="RING_R" />
            <circle
              class="ring-arc is-accent"
              cx="25"
              cy="25"
              :r="RING_R"
              :stroke-dasharray="RING_C"
              :stroke-dashoffset="ringOffset(cpuPct)"
            />
          </svg>
          <span class="ring-val sp-mono">
            {{ cpuPctText }}
          </span>
        </div>
        <span class="ring-label">{{ copy.clusterCpu }}</span>
      </button>

      <!-- 3. 集群平均内存 -->
      <button type="button" class="ring-cell" @click="emit('jump', 'probe-monitor-anchor')">
        <div class="ring-svg-wrap">
          <svg class="ring-svg" viewBox="0 0 50 50">
            <circle class="ring-track" cx="25" cy="25" :r="RING_R" />
            <circle
              class="ring-arc"
              :class="memPct >= 80 ? 'is-warn' : 'is-mint'"
              cx="25"
              cy="25"
              :r="RING_R"
              :stroke-dasharray="RING_C"
              :stroke-dashoffset="ringOffset(memPct)"
            />
          </svg>
          <span class="ring-val sp-mono">
            {{ memPctText }}
          </span>
        </div>
        <span class="ring-label">{{ copy.clusterMem }}</span>
      </button>
    </div>

    <!-- 实时吞吐与服务可用率单行摘要 -->
    <div class="cockpit-net-strip sp-mono" @click="emit('jump', 'probe-monitor-anchor')">
      <span class="net-item">
        <span class="net-ico">↓</span>{{ formatSpeed(props.probeSummary?.totalNetIn) }}
      </span>
      <span class="net-sep" />
      <span class="net-item">
        <span class="net-ico">↑</span>{{ formatSpeed(props.probeSummary?.totalNetOut) }}
      </span>
      <span class="net-sep" />
      <span class="net-item is-uptime">
        {{ copy.uptime }} {{ avgUptimeText }}
      </span>
    </div>

    <!-- 443 / HTTPS 核心服务微脉搏条 -->
    <div v-if="highlightServices.length > 0" class="cockpit-services">
      <button
        v-for="svc in highlightServices"
        :key="svc.id"
        type="button"
        class="svc-micro"
        :title="serviceTooltip(svc)"
        @click="emit('jump', 'service-health-anchor')"
      >
        <span
          class="svc-dot"
          :class="svc.status === 'up' ? 'is-up' : svc.status === 'degraded' ? 'is-warn' : svc.status === 'pending' ? 'is-pending' : 'is-down'"
        />
        <span class="svc-name">{{ svc.name }}</span>
        <span class="svc-ms sp-mono">{{ serviceLatencyText(svc) }}</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.cockpit-tray {
  padding: 15px 18px 16px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 11px;
  min-height: 100%;
}

.cockpit-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.cockpit-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cockpit-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.015em;
}

.cockpit-jump-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--sp-hairline, transparent);
  background: var(--sp-surface-subtle);
  color: var(--sp-text-secondary);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 180ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    color 180ms ease,
    border-color 180ms ease,
    transform 150ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.cockpit-jump-btn:hover {
  color: var(--sp-text-primary);
  background: var(--sp-surface-hover);
  border-color: var(--sp-border-hover);
}

.cockpit-jump-btn:active {
  transform: scale(0.96);
}

.cockpit-arrow {
  font-size: 10px;
  opacity: 0.78;
  transition: transform 180ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.cockpit-jump-btn:hover .cockpit-arrow {
  transform: translate3d(1px, 1px, 0);
}

/* 3 Activity Rings */
.cockpit-rings {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 2px 0;
}

.ring-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 5px 2px;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
  border-radius: 12px;
  transition:
    transform 240ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1)),
    background-color 180ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 180ms ease;
}

.ring-cell:hover {
  transform: translate3d(0, -2px, 0);
  background: var(--sp-surface-subtle);
  border-color: var(--sp-hairline, var(--sp-border));
}

.ring-cell:active {
  transform: translate3d(0, 0, 0) scale(0.97);
}

.ring-svg-wrap {
  position: relative;
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.ring-svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.ring-track {
  fill: none;
  stroke: var(--sp-bar-track);
  stroke-width: 4;
}

.ring-arc {
  fill: none;
  stroke-width: 4.2;
  stroke-linecap: round;
  transition: stroke-dashoffset 680ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.ring-arc.is-ok {
  stroke: var(--sp-ok);
}

.ring-arc.is-accent {
  stroke: var(--sp-accent);
}

.ring-arc.is-mint {
  stroke: #38d9a9;
}

.ring-arc.is-warn {
  stroke: var(--sp-warn);
}

.ring-val {
  position: absolute;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--sp-text-primary);
}

.ring-label {
  font-size: 11px;
  color: var(--sp-text-secondary);
  font-weight: 500;
}

/* Throughput Strip */
.cockpit-net-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, var(--sp-border));
  font-size: 11px;
  color: var(--sp-text-secondary);
  cursor: pointer;
  transition:
    background-color 180ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 180ms ease,
    transform 150ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.cockpit-net-strip:hover {
  background: var(--sp-surface-hover);
  border-color: var(--sp-border-hover);
}

.cockpit-net-strip:active {
  transform: scale(0.99);
}

.net-item {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
}

.net-item.is-uptime {
  color: var(--sp-ok);
  font-weight: 600;
}

.net-ico {
  color: var(--sp-accent);
  font-weight: 700;
}

.net-sep {
  width: 1px;
  height: 10px;
  background: var(--sp-hairline, var(--sp-border));
  opacity: 0.75;
}

/* 443 & HTTPS Quick-Pulse Row */
.cockpit-services {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 8px;
}

.svc-micro {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3.5px 6px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-text-secondary);
  font-size: 11px;
  cursor: pointer;
  min-width: 0;
  text-align: left;
  transition:
    background-color 160ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 160ms ease,
    color 160ms ease,
    transform 140ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.svc-micro:hover {
  background: var(--sp-surface-subtle);
  border-color: var(--sp-hairline, transparent);
  color: var(--sp-text-primary);
}

.svc-micro:active {
  transform: scale(0.98);
}

.svc-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  flex-shrink: 0;
}

.svc-dot.is-up {
  background: var(--sp-ok);
}

.svc-dot.is-warn {
  background: var(--sp-warn);
}

.svc-dot.is-down {
  background: var(--sp-danger);
}

.svc-dot.is-pending {
  background: var(--sp-text-muted);
}

.svc-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.svc-ms {
  font-size: 10px;
  color: var(--sp-text-muted);
  flex-shrink: 0;
}
</style>

<style>
html[data-sp-theme='ivory-paper'] .cockpit-tray .ring-arc.is-mint {
  stroke: #0d9488;
}
</style>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  NButton, NForm, NFormItem, NInput, NInputNumber, NModal,
  NPopconfirm, NSelect, NSwitch, NTag, NTooltip, useMessage,
} from 'naive-ui'
import type { ProbeNodeItem, ProbeNodesResponse, ProbeSourceItem } from '@/api/probe'
import {
  deleteProbeSources,
  getProbeNodes,
  listProbeSources,
  saveProbeSource,
  testProbeConnection,
} from '@/api/probe'
import { SvgIcon } from '@/components/common'

const props = defineProps<{
  allowEdit?: boolean
}>()

const emit = defineEmits<{
  (e: 'summary-update', summary: ProbeNodesResponse['summary']): void
}>()

const { locale } = useI18n({ useScope: 'global' })
const ms = useMessage()

const isZh = computed(() => String(locale.value || '').toLowerCase().startsWith('zh'))

const copy = computed(() => isZh.value
  ? {
      title: 'VPS 节点探针',
      demoBadge: '演示预览',
      online: '在线',
      offline: '离线',
      avgCpu: '均载 CPU',
      all: '全部',
      switchCardView: '切换卡片视图',
      switchCompactView: '切换紧凑视图',
      refreshNow: '立即刷新',
      probeSources: '探针源',
      connectProbe: '接入探针',
      emptyText: '尚未获取到 VPS 节点数据，支持接入 Komari、ServerStatus、哪吒探针等。',
      configNow: '立即配置探针',
      nodeDetail: '节点详情',
      onlineRunning: '在线运行中',
      nodeOffline: '节点离线',
      uptimePrefix: '运行时长',
      platform: '系统平台',
      cpu: '处理器',
      cpuUsage: 'CPU 使用率',
      loadAvg: '系统负载',
      memUsage: '内存使用',
      diskUsage: '硬盘使用',
      liveSpeed: '实时速率',
      totalTraffic: '累计流量',
      manageTitle: 'VPS 探针源管理',
      manageDesc: '支持 Komari、ServerStatus（cppla / Rust）、哪吒探针 v0/v1；数据由后端代理拉取，无跨域限制。',
      addSourceBtn: '+ 添加探针源',
      noSources: '暂无已保存的探针源（首页当前展示演示数据），点击右上角「添加探针源」接入你的真实探针。',
      disabledTag: '已停用',
      demoSourceDesc: '内置动态仿真节点',
      edit: '编辑',
      delete: '删除',
      deleteConfirmPrefix: '确定删除探针源「',
      deleteConfirmSuffix: '」？',
      sourceName: '探针名称',
      sourceNamePlaceholder: '例如：主力 Komari 探针',
      sourceProvider: '探针类型',
      baseUrlLabel: '探针访问地址 (Base URL)',
      baseUrlPlaceholder: 'Komari/Nezha 填 https://status.example.com；ServerStatus 可填根域名或 .../json/stats.json',
      apiTokenLabel: 'API Token / Key（公开探针可留空）',
      apiTokenPlaceholder: 'Komari 私有站点 API Key 或 Nezha API Token',
      refreshIntervalLabel: '刷新缓存 (秒)',
      enabledLabel: '启用状态',
      insecureTlsLabel: '忽略 TLS 证书校验',
      testConnectionBtn: '测试连接与自动识别',
      backToList: '返回列表',
      saveConfigBtn: '保存配置',
      loadSourcesFail: '加载探针源失败',
      fillUrlWarn: '请先填写探针地址',
      testSuccess: (label: string, count: number) => `连接成功 · 识别类型：${label} · 发现 ${count} 台节点`,
      testConnectFail: '无法连接到探针接口',
      testRequestFail: '测试请求失败',
      fillNameWarn: '请输入探针名称',
      fillBaseUrlWarn: '请输入探针访问地址',
      saveSuccess: '探针配置已保存',
      saveFail: '保存失败',
      deleteSuccess: '已删除探针源',
      deleteFail: '删除失败',
    }
  : {
      title: 'VPS Probe Nodes',
      demoBadge: 'Demo Preview',
      online: 'Online',
      offline: 'Offline',
      avgCpu: 'Avg CPU',
      all: 'All',
      switchCardView: 'Switch to Card View',
      switchCompactView: 'Switch to Compact View',
      refreshNow: 'Refresh Now',
      probeSources: 'Sources',
      connectProbe: 'Add Probe',
      emptyText: 'No VPS node telemetry yet. Supports Komari, ServerStatus, and Nezha probes.',
      configNow: 'Configure Probe',
      nodeDetail: 'Node Details',
      onlineRunning: 'Online',
      nodeOffline: 'Offline',
      uptimePrefix: 'Uptime',
      platform: 'Platform',
      cpu: 'Processor',
      cpuUsage: 'CPU Usage',
      loadAvg: 'Load Avg',
      memUsage: 'Memory',
      diskUsage: 'Disk',
      liveSpeed: 'Live Speed',
      totalTraffic: 'Total Traffic',
      manageTitle: 'VPS Probe Sources',
      manageDesc: 'Supports Komari, ServerStatus (cppla / Rust), and Nezha v0/v1. Data is proxied by the backend without CORS limits.',
      addSourceBtn: '+ Add Source',
      noSources: 'No probe sources saved (showing demo data). Click "Add Source" above to connect your probe.',
      disabledTag: 'Disabled',
      demoSourceDesc: 'Built-in simulated telemetry nodes',
      edit: 'Edit',
      delete: 'Delete',
      deleteConfirmPrefix: 'Delete probe source "',
      deleteConfirmSuffix: '"?',
      sourceName: 'Source Name',
      sourceNamePlaceholder: 'e.g. Primary Komari Probe',
      sourceProvider: 'Provider',
      baseUrlLabel: 'Probe Endpoint (Base URL)',
      baseUrlPlaceholder: 'Komari/Nezha: https://status.example.com; ServerStatus: root URL or .../json/stats.json',
      apiTokenLabel: 'API Token / Key (Optional for public probes)',
      apiTokenPlaceholder: 'Komari private API Key or Nezha API Token',
      refreshIntervalLabel: 'Cache TTL (sec)',
      enabledLabel: 'Enabled',
      insecureTlsLabel: 'Skip TLS Verify',
      testConnectionBtn: 'Test & Auto-Detect',
      backToList: 'Back',
      saveConfigBtn: 'Save',
      loadSourcesFail: 'Failed to load probe sources',
      fillUrlWarn: 'Please enter the probe endpoint URL first',
      testSuccess: (label: string, count: number) => `Connected · Detected: ${label} · ${count} nodes found`,
      testConnectFail: 'Unable to reach probe endpoint',
      testRequestFail: 'Connection test failed',
      fillNameWarn: 'Please enter a source name',
      fillBaseUrlWarn: 'Please enter the probe endpoint URL',
      saveSuccess: 'Probe source saved',
      saveFail: 'Failed to save',
      deleteSuccess: 'Probe source deleted',
      deleteFail: 'Failed to delete',
    })

const loading = ref(false)
const respData = ref<ProbeNodesResponse | null>(null)
const selectedGroup = ref<string>('ALL')
const compactMode = ref(false)
const detailNode = ref<ProbeNodeItem | null>(null)
const detailModalShow = ref(false)

// 探针管理弹窗
const manageModalShow = ref(false)
const sourcesLoading = ref(false)
const sources = ref<ProbeSourceItem[]>([])
const editingSource = ref<ProbeSourceItem | null>(null)
const testing = ref(false)
const saving = ref(false)
const testFeedback = ref<{ ok: boolean; text: string } | null>(null)

let refreshTimer: ReturnType<typeof setInterval> | null = null

const providerOptions = computed(() => isZh.value
  ? [
      { label: '自动识别（推荐）', value: 'auto' },
      { label: 'Komari 探针', value: 'komari' },
      { label: 'ServerStatus（cppla / Rust）', value: 'serverstatus' },
      { label: '哪吒探针 Nezha v1', value: 'nezha_v1' },
      { label: '哪吒探针 Nezha v0', value: 'nezha_v0' },
      { label: '内置演示数据（Demo）', value: 'demo' },
    ]
  : [
      { label: 'Auto-Detect (Recommended)', value: 'auto' },
      { label: 'Komari Probe', value: 'komari' },
      { label: 'ServerStatus (cppla / Rust)', value: 'serverstatus' },
      { label: 'Nezha v1', value: 'nezha_v1' },
      { label: 'Nezha v0', value: 'nezha_v0' },
      { label: 'Built-in Demo Data', value: 'demo' },
    ])

const providerLabelMap = computed<Record<string, string>>(() => isZh.value
  ? {
      auto: '自动识别',
      komari: 'Komari',
      serverstatus: 'ServerStatus',
      nezha_v1: 'Nezha v1',
      nezha_v0: 'Nezha v0',
      demo: '演示模式',
    }
  : {
      auto: 'Auto',
      komari: 'Komari',
      serverstatus: 'ServerStatus',
      nezha_v1: 'Nezha v1',
      nezha_v0: 'Nezha v0',
      demo: 'Demo',
    })

function safeNum(value: unknown, fallback = 0): number {
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

function formatFixed(value: unknown, digits = 0, suffix = ''): string {
  if (value === null || value === undefined || value === '')
    return '--'
  const num = Number(value)
  return Number.isFinite(num) ? `${num.toFixed(digits)}${suffix}` : '--'
}

const groups = computed(() => {
  const set = new Set<string>()
  const list = Array.isArray(respData.value?.nodes) ? respData.value!.nodes : []
  for (const n of list) {
    if (n?.group)
      set.add(n.group)
  }
  return Array.from(set)
})

const filteredNodes = computed(() => {
  const list = Array.isArray(respData.value?.nodes) ? respData.value!.nodes : []
  if (selectedGroup.value === 'ALL')
    return list
  return list.filter(n => n?.group === selectedGroup.value)
})

function formatBytes(bytes: unknown): string {
  const safeBytes = safeNum(bytes, 0)
  if (safeBytes <= 0)
    return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = safeBytes
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${units[i]}`
}

function formatSpeed(bps: unknown): string {
  const safeBps = safeNum(bps, 0)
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

function formatUptime(sec: unknown): string {
  const safeSec = safeNum(sec, 0)
  if (safeSec <= 0)
    return '-'
  const d = Math.floor(safeSec / 86400)
  const h = Math.floor((safeSec % 86400) / 3600)
  const m = Math.floor((safeSec % 3600) / 60)
  if (isZh.value) {
    if (d > 0)
      return `${d}天 ${h}时`
    if (h > 0)
      return `${h}时 ${m}分`
    return `${m}分`
  }
  if (d > 0)
    return `${d}d ${h}h`
  if (h > 0)
    return `${h}h ${m}m`
  return `${m}m`
}

function regionToFlag(region: unknown): string {
  const raw = typeof region === 'string' ? region.trim() : ''
  if (!raw)
    return '🌐'
  if (/^[A-Za-z]{2}$/.test(raw)) {
    const code = raw.toUpperCase()
    return String.fromCodePoint(...[...code].map(c => 127397 + c.charCodeAt(0)))
  }
  return raw
}

function meterColor(pct: unknown): string {
  const val = safeNum(pct, 0)
  if (val >= 85)
    return 'var(--sp-danger)'
  if (val >= 65)
    return 'var(--sp-warn)'
  return 'var(--sp-ok)'
}

function meterScale(pct: unknown, online: boolean): string {
  const clamped = online ? Math.max(0, Math.min(100, safeNum(pct, 0))) / 100 : 0
  return `scaleX(${clamped.toFixed(4)})`
}

async function fetchNodes(force = false) {
  if (loading.value && !force)
    return
  loading.value = true
  try {
    const { data } = await getProbeNodes({ force, includeDemoIfEmpty: true })
    respData.value = data
    if (data?.summary)
      emit('summary-update', data.summary)
  }
  catch {
    // 静默等待下次刷新
  }
  finally {
    loading.value = false
  }
}

async function openManageModal() {
  manageModalShow.value = true
  editingSource.value = null
  testFeedback.value = null
  await loadSources()
}

async function loadSources() {
  sourcesLoading.value = true
  try {
    const { data } = await listProbeSources()
    sources.value = Array.isArray(data?.list) ? data.list : []
  }
  catch (e: any) {
    ms.error(e?.message || copy.value.loadSourcesFail)
  }
  finally {
    sourcesLoading.value = false
  }
}

function startAddSource() {
  testFeedback.value = null
  editingSource.value = {
    name: '',
    provider: 'auto',
    baseUrl: '',
    apiToken: '',
    enabled: true,
    refreshInterval: 15,
    insecureSkipVerify: false,
  }
}

function startEditSource(item: ProbeSourceItem) {
  testFeedback.value = null
  editingSource.value = { ...item }
}

async function handleTestSource() {
  if (!editingSource.value)
    return
  if (editingSource.value.provider !== 'demo' && !(editingSource.value.baseUrl || '').trim()) {
    ms.warning(copy.value.fillUrlWarn)
    return
  }
  testing.value = true
  testFeedback.value = null
  try {
    const { data } = await testProbeConnection(editingSource.value)
    if (data?.ok) {
      const label = providerLabelMap.value[data.detectedProvider] || data.detectedProvider || '-'
      testFeedback.value = {
        ok: true,
        text: copy.value.testSuccess(label, safeNum(data.nodeCount, 0)),
      }
      if (editingSource.value.provider === 'auto' && data.detectedProvider && data.detectedProvider !== 'auto') {
        editingSource.value.provider = data.detectedProvider as ProbeSourceItem['provider']
      }
    }
    else {
      testFeedback.value = {
        ok: false,
        text: data?.error || copy.value.testConnectFail,
      }
    }
  }
  catch (e: any) {
    testFeedback.value = { ok: false, text: e?.message || copy.value.testRequestFail }
  }
  finally {
    testing.value = false
  }
}

async function handleSaveSource() {
  if (!editingSource.value)
    return
  if (!(editingSource.value.name || '').trim()) {
    ms.warning(copy.value.fillNameWarn)
    return
  }
  if (editingSource.value.provider !== 'demo' && !(editingSource.value.baseUrl || '').trim()) {
    ms.warning(copy.value.fillBaseUrlWarn)
    return
  }
  saving.value = true
  try {
    await saveProbeSource(editingSource.value)
    ms.success(copy.value.saveSuccess)
    editingSource.value = null
    await loadSources()
    await fetchNodes(true)
  }
  catch (e: any) {
    ms.error(e?.message || copy.value.saveFail)
  }
  finally {
    saving.value = false
  }
}

async function handleDeleteSource(id?: number) {
  if (!id)
    return
  try {
    await deleteProbeSources([id])
    ms.success(copy.value.deleteSuccess)
    await loadSources()
    await fetchNodes(true)
  }
  catch (e: any) {
    ms.error(e?.message || copy.value.deleteFail)
  }
}

function openNodeDetail(node: ProbeNodeItem) {
  detailNode.value = node
  detailModalShow.value = true
}

onMounted(() => {
  fetchNodes(false)
  refreshTimer = setInterval(() => {
    if (document.visibilityState === 'visible')
      fetchNodes(false)
  }, 15000)
})

onBeforeUnmount(() => {
  if (refreshTimer) {
    clearInterval(refreshTimer)
    refreshTimer = null
  }
})
</script>

<template>
  <section id="probe-monitor-anchor" class="probe-widget sp-fade-up">
    <!-- 顶部栏 -->
    <div class="probe-header sp-glass-bar">
      <div class="probe-title-wrap">
        <div class="probe-title-row">
          <span class="probe-eyebrow-dot sp-dot sp-dot-up sp-dot-live" />
          <h2 class="probe-title sp-section-title">
            {{ copy.title }}
          </h2>
          <span v-if="respData?.isDemo" class="probe-badge-demo">
            {{ copy.demoBadge }}
          </span>
        </div>

        <div v-if="respData?.summary" class="probe-summary-metrics sp-mono">
          <span class="metric-chip">
            <span class="metric-val" style="color: var(--sp-ok)">{{ safeNum(respData.summary.onlineNodes, 0) }}</span>
            <span class="metric-sep">/</span>
            <span>{{ safeNum(respData.summary.totalNodes, 0) }}</span>
            <span class="metric-label">{{ copy.online }}</span>
          </span>
          <span class="metric-divider" />
          <span class="metric-chip">
            <span class="metric-arrow">↓</span>
            <span>{{ formatSpeed(respData.summary.totalNetIn) }}</span>
          </span>
          <span class="metric-chip">
            <span class="metric-arrow">↑</span>
            <span>{{ formatSpeed(respData.summary.totalNetOut) }}</span>
          </span>
          <span class="metric-divider hidden sm:inline-block" />
          <span class="metric-chip hidden sm:inline-flex">
            <span class="metric-label">{{ copy.avgCpu }}</span>
            <span>{{ formatFixed(respData.summary.avgCpu, 1, '%') }}</span>
          </span>
        </div>
      </div>

      <div class="probe-actions">
        <!-- 分组筛选 -->
        <div v-if="groups.length > 1" class="hidden md:flex items-center gap-1.5 mr-1">
          <button
            class="sp-pill probe-filter-pill"
            :class="{ 'is-active': selectedGroup === 'ALL' }"
            @click="selectedGroup = 'ALL'"
          >
            {{ copy.all }}
          </button>
          <button
            v-for="g in groups"
            :key="g"
            class="sp-pill probe-filter-pill"
            :class="{ 'is-active': selectedGroup === g }"
            @click="selectedGroup = g"
          >
            {{ g }}
          </button>
        </div>

        <NTooltip trigger="hover">
          <template #trigger>
            <button class="sp-pill probe-icon-btn" @click="compactMode = !compactMode">
              <svg v-if="compactMode" class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
              <svg v-else class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="4" rx="1" />
                <rect x="3" y="10" width="18" height="4" rx="1" />
                <rect x="3" y="16" width="18" height="4" rx="1" />
              </svg>
            </button>
          </template>
          {{ compactMode ? copy.switchCardView : copy.switchCompactView }}
        </NTooltip>

        <NTooltip trigger="hover">
          <template #trigger>
            <button class="sp-pill probe-icon-btn" :class="{ 'is-spinning': loading }" @click="fetchNodes(true)">
              <SvgIcon icon="tabler--refresh" class="w-3.5 h-3.5" />
            </button>
          </template>
          {{ copy.refreshNow }} ({{ respData?.updatedAt || '--:--:--' }})
        </NTooltip>

        <button v-if="props.allowEdit" class="sp-pill probe-config-btn" @click="openManageModal">
          <SvgIcon icon="ri:settings-4-line" class="w-3.5 h-3.5" />
          <span>{{ respData?.hasSources ? copy.probeSources : copy.connectProbe }}</span>
        </button>
      </div>
    </div>

    <!-- 错误提示条 -->
    <div v-if="respData?.errors && respData.errors.length > 0" class="probe-errors">
      <div v-for="err in respData.errors" :key="err.sourceId" class="probe-error-chip">
        <span class="sp-dot sp-dot-down" />
        <span>{{ err.sourceName }}: {{ err.error }}</span>
      </div>
    </div>

    <!-- 节点网格 -->
    <div v-if="filteredNodes.length > 0" class="probe-grid" :class="{ 'is-compact': compactMode }">
      <article
        v-for="node in filteredNodes"
        :key="`${node.sourceId}-${node.id}`"
        class="probe-card sp-glass-card sp-glass-card-interactive"
        :class="{ 'is-offline': !node.online }"
        @click="openNodeDetail(node)"
      >
        <!-- 卡片头部：国旗 + 名称 + 状态 + 实时网速 -->
        <div class="node-head">
          <div class="node-identity">
            <span class="node-flag" :title="node.region">{{ regionToFlag(node.region) }}</span>
            <div class="node-name-wrap">
              <div class="node-name-line">
                <span class="node-name" :title="node.name">{{ node.name }}</span>
                <span
                  class="sp-dot"
                  :class="node.online ? 'sp-dot-up sp-dot-live' : 'sp-dot-down'"
                  :title="node.online ? copy.online : copy.offline"
                />
              </div>
              <div class="node-sub sp-mono">
                <span>{{ node.os || node.provider }}</span>
                <span v-if="safeNum(node.cpuCores, 0) > 0">· {{ safeNum(node.cpuCores, 0) }}C</span>
                <span v-if="safeNum(node.uptime, 0) > 0">· {{ formatUptime(node.uptime) }}</span>
              </div>
            </div>
          </div>

          <div class="node-net sp-mono">
            <span class="net-down">↓ {{ formatSpeed(node.netInSpeed) }}</span>
            <span class="net-up">↑ {{ formatSpeed(node.netOutSpeed) }}</span>
          </div>
        </div>

        <!-- 三指标细条：CPU / RAM / DISK -->
        <div class="node-meters">
          <div class="meter-row">
            <span class="meter-label">CPU</span>
            <div class="sp-meter-track">
              <div
                class="sp-meter-fill probe-meter-fill"
                :style="{ transform: meterScale(node.cpuUsage, Boolean(node.online)), backgroundColor: meterColor(node.cpuUsage) }"
              />
            </div>
            <span class="meter-val sp-mono">{{ node.online ? formatFixed(node.cpuUsage, 0, '%') : '--' }}</span>
          </div>

          <div class="meter-row">
            <span class="meter-label">RAM</span>
            <div class="sp-meter-track">
              <div
                class="sp-meter-fill probe-meter-fill"
                :style="{ transform: meterScale(node.memPercent, Boolean(node.online)), backgroundColor: meterColor(node.memPercent) }"
              />
            </div>
            <span class="meter-val sp-mono">{{ node.online ? formatFixed(node.memPercent, 0, '%') : '--' }}</span>
          </div>

          <div v-if="!compactMode" class="meter-row">
            <span class="meter-label">DISK</span>
            <div class="sp-meter-track">
              <div
                class="sp-meter-fill probe-meter-fill"
                :style="{ transform: meterScale(node.diskPercent, Boolean(node.online)), backgroundColor: meterColor(node.diskPercent) }"
              />
            </div>
            <span class="meter-val sp-mono">{{ node.online ? formatFixed(node.diskPercent, 0, '%') : '--' }}</span>
          </div>
        </div>

        <!-- 底部元信息 -->
        <div v-if="!compactMode" class="node-foot sp-mono">
          <span>LOAD {{ formatFixed(node.load1, 2) }}</span>
          <span>{{ formatBytes(node.memUsed) }} / {{ formatBytes(node.memTotal) }}</span>
        </div>
      </article>
    </div>

    <!-- 空状态 -->
    <div v-else class="probe-empty sp-glass-card">
      <div class="probe-empty-text">
        {{ copy.emptyText }}
      </div>
      <NButton v-if="props.allowEdit" size="small" type="primary" secondary @click="openManageModal">
        {{ copy.configNow }}
      </NButton>
    </div>

    <!-- 节点详情弹窗 -->
    <NModal v-model:show="detailModalShow" preset="card" style="width: 520px; max-width: 94vw;" :title="detailNode ? `${regionToFlag(detailNode.region)} ${detailNode.name}` : copy.nodeDetail">
      <div v-if="detailNode" class="space-y-4">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div class="flex items-center gap-2">
            <NTag :type="detailNode.online ? 'success' : 'error'" size="small" round>
              {{ detailNode.online ? copy.onlineRunning : copy.nodeOffline }}
            </NTag>
            <NTag size="small" round>
              {{ providerLabelMap[detailNode.provider] || detailNode.provider }}
            </NTag>
            <NTag v-if="detailNode.group" size="small" round>
              {{ detailNode.group }}
            </NTag>
          </div>
          <span class="text-xs opacity-65 sp-mono">{{ copy.uptimePrefix }} {{ formatUptime(detailNode.uptime) }}</span>
        </div>

        <div class="grid grid-cols-2 gap-3 text-xs sp-mono">
          <div class="detail-kv">
            <span class="detail-k">{{ copy.platform }}</span>
            <span class="detail-v">{{ detailNode.os || '-' }} {{ detailNode.arch || '' }}</span>
          </div>
          <div class="detail-kv">
            <span class="detail-k">{{ copy.cpu }}</span>
            <span class="detail-v">{{ detailNode.cpuName || `${safeNum(detailNode.cpuCores, 0) || '-'} Cores` }}</span>
          </div>
          <div class="detail-kv">
            <span class="detail-k">{{ copy.cpuUsage }}</span>
            <span class="detail-v">{{ formatFixed(detailNode.cpuUsage, 1, '%') }}</span>
          </div>
          <div class="detail-kv">
            <span class="detail-k">{{ copy.loadAvg }}</span>
            <span class="detail-v">{{ formatFixed(detailNode.load1, 2) }} / {{ formatFixed(detailNode.load5, 2) }} / {{ formatFixed(detailNode.load15, 2) }}</span>
          </div>
          <div class="detail-kv">
            <span class="detail-k">{{ copy.memUsage }}</span>
            <span class="detail-v">{{ formatBytes(detailNode.memUsed) }} / {{ formatBytes(detailNode.memTotal) }} ({{ formatFixed(detailNode.memPercent, 1, '%') }})</span>
          </div>
          <div class="detail-kv">
            <span class="detail-k">{{ copy.diskUsage }}</span>
            <span class="detail-v">{{ formatBytes(detailNode.diskUsed) }} / {{ formatBytes(detailNode.diskTotal) }} ({{ formatFixed(detailNode.diskPercent, 1, '%') }})</span>
          </div>
          <div class="detail-kv">
            <span class="detail-k">{{ copy.liveSpeed }}</span>
            <span class="detail-v">↓ {{ formatSpeed(detailNode.netInSpeed) }} · ↑ {{ formatSpeed(detailNode.netOutSpeed) }}</span>
          </div>
          <div class="detail-kv">
            <span class="detail-k">{{ copy.totalTraffic }}</span>
            <span class="detail-v">↓ {{ formatBytes(detailNode.netTotalIn) }} · ↑ {{ formatBytes(detailNode.netTotalOut) }}</span>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 探针源配置弹窗 -->
    <NModal v-model:show="manageModalShow" preset="card" style="width: 640px; max-width: 95vw;" :title="copy.manageTitle">
      <div v-if="!editingSource" class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs opacity-70 m-0">
            {{ copy.manageDesc }}
          </p>
          <NButton size="small" type="primary" @click="startAddSource">
            {{ copy.addSourceBtn }}
          </NButton>
        </div>

        <div v-if="sources.length === 0" class="py-8 text-center text-sm opacity-65">
          {{ copy.noSources }}
        </div>

        <div v-else class="space-y-2.5 max-h-[380px] overflow-auto pr-1">
          <div v-for="item in sources" :key="item.id" class="source-row">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <span class="font-semibold text-sm truncate">{{ item.name }}</span>
                <NTag size="tiny" type="info" round>
                  {{ providerLabelMap[item.provider] || item.provider }}
                </NTag>
                <NTag v-if="!item.enabled" size="tiny" type="warning" round>
                  {{ copy.disabledTag }}
                </NTag>
              </div>
              <div class="text-xs opacity-60 truncate mt-0.5 sp-mono">
                {{ item.provider === 'demo' ? copy.demoSourceDesc : item.baseUrl }}
              </div>
            </div>
            <div class="flex items-center gap-2 flex-shrink-0">
              <NButton size="tiny" secondary @click="startEditSource(item)">
                {{ copy.edit }}
              </NButton>
              <NPopconfirm @positive-click="handleDeleteSource(item.id)">
                <template #trigger>
                  <NButton size="tiny" type="error" secondary>
                    {{ copy.delete }}
                  </NButton>
                </template>
                {{ copy.deleteConfirmPrefix }}{{ item.name }}{{ copy.deleteConfirmSuffix }}
              </NPopconfirm>
            </div>
          </div>
        </div>
      </div>

      <!-- 新增 / 编辑探针源表单 -->
      <div v-else>
        <NForm label-placement="top" size="small">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <NFormItem :label="copy.sourceName">
              <NInput v-model:value="editingSource.name" :placeholder="copy.sourceNamePlaceholder" />
            </NFormItem>
            <NFormItem :label="copy.sourceProvider">
              <NSelect v-model:value="editingSource.provider" :options="providerOptions" />
            </NFormItem>
          </div>

          <NFormItem v-if="editingSource.provider !== 'demo'" :label="copy.baseUrlLabel">
            <NInput
              v-model:value="editingSource.baseUrl"
              :placeholder="copy.baseUrlPlaceholder"
            />
          </NFormItem>

          <NFormItem v-if="editingSource.provider !== 'demo'" :label="copy.apiTokenLabel">
            <NInput
              v-model:value="editingSource.apiToken"
              type="password"
              show-password-on="click"
              :placeholder="copy.apiTokenPlaceholder"
            />
          </NFormItem>

          <div class="grid grid-cols-3 gap-3 items-center">
            <NFormItem :label="copy.refreshIntervalLabel">
              <NInputNumber v-model:value="editingSource.refreshInterval" :min="5" :max="300" class="w-full" />
            </NFormItem>
            <NFormItem :label="copy.enabledLabel">
              <NSwitch v-model:value="editingSource.enabled" />
            </NFormItem>
            <NFormItem :label="copy.insecureTlsLabel">
              <NSwitch v-model:value="editingSource.insecureSkipVerify" />
            </NFormItem>
          </div>

          <div v-if="testFeedback" class="mb-3 px-3 py-2 rounded-lg text-xs" :style="{ background: testFeedback.ok ? 'var(--sp-ok-soft)' : 'var(--sp-danger-soft)', color: testFeedback.ok ? 'var(--sp-ok)' : 'var(--sp-danger)' }">
            {{ testFeedback.text }}
          </div>

          <div class="flex items-center justify-between pt-2">
            <NButton size="small" :loading="testing" secondary @click="handleTestSource">
              {{ copy.testConnectionBtn }}
            </NButton>
            <div class="flex items-center gap-2">
              <NButton size="small" @click="editingSource = null">
                {{ copy.backToList }}
              </NButton>
              <NButton size="small" type="primary" :loading="saving" @click="handleSaveSource">
                {{ copy.saveConfigBtn }}
              </NButton>
            </div>
          </div>
        </NForm>
      </div>
    </NModal>
  </section>
</template>

<style scoped>
.probe-widget {
  width: 100%;
  margin-top: 24px;
  scroll-margin-top: 72px;
}

.probe-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
  padding: 10px 16px;
  border-radius: 18px;
}

.probe-title-wrap {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
}

.probe-title-row {
  display: flex;
  align-items: center;
  gap: 9px;
}

.probe-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.015em;
}

.probe-badge-demo {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--sp-accent);
  background: var(--sp-accent-soft);
  font-weight: 500;
}

.probe-summary-metrics {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--sp-text-secondary);
}

.metric-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.metric-sep {
  opacity: 0.45;
}

.metric-label {
  opacity: 0.65;
  margin-left: 2px;
}

.metric-arrow {
  color: var(--sp-accent);
  font-weight: 600;
}

.metric-divider {
  width: 1px;
  height: 11px;
  background: var(--sp-hairline, var(--sp-border));
}

.probe-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.probe-filter-pill {
  padding: 4px 11px;
  font-size: 12px;
}

.probe-icon-btn {
  padding: 6px 9px;
}

.probe-config-btn {
  padding: 5px 12px;
  font-size: 12px;
}

.is-spinning svg {
  animation: probe-spin 0.8s linear infinite;
}

@keyframes probe-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.probe-errors {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.probe-error-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 12px;
  border-radius: 10px;
  font-size: 12px;
  color: var(--sp-danger);
  background: var(--sp-danger-soft);
  border: 1px solid var(--sp-danger-soft);
  border-color: color-mix(in srgb, var(--sp-danger) 28%, transparent);
}

.probe-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(252px, 1fr));
  gap: 12px;
}

.probe-grid.is-compact {
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 10px;
}

.probe-card {
  padding: 13px 15px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.probe-card.is-offline {
  opacity: 0.66;
}

.node-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.node-identity {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  flex: 1;
}

.node-flag {
  font-size: 16px;
  line-height: 1;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: transform 220ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1));
}

.probe-card:hover .node-flag {
  transform: scale(1.06);
}

.node-name-wrap {
  min-width: 0;
  flex: 1;
}

.node-name-line {
  display: flex;
  align-items: center;
  gap: 6px;
}

.node-name {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--sp-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-sub {
  font-size: 10.5px;
  color: var(--sp-text-muted);
  margin-top: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-net {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  font-size: 10.5px;
  line-height: 1.45;
  flex-shrink: 0;
}

.net-down {
  color: var(--sp-text-primary);
}

.net-up {
  color: var(--sp-text-muted);
}

.node-meters {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.meter-row {
  display: grid;
  grid-template-columns: 30px 1fr 30px;
  align-items: center;
  gap: 8px;
}

.probe-meter-fill {
  width: 100%;
  transform-origin: left center;
  will-change: transform;
  transition:
    transform 520ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    background-color 280ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.meter-label {
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.05em;
  color: var(--sp-text-muted);
}

.meter-val {
  font-size: 10.5px;
  text-align: right;
  color: var(--sp-text-secondary);
}

.node-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px solid var(--sp-hairline, var(--sp-border));
  font-size: 10.5px;
  color: var(--sp-text-muted);
}

.probe-empty {
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.probe-empty-text {
  font-size: 13px;
  color: var(--sp-text-secondary);
}

.source-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  border-radius: 12px;
  background: var(--sp-inner-card-bg, var(--sp-surface-subtle));
  border: 1px solid var(--sp-hairline, var(--sp-border));
}

.detail-kv {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--sp-inner-card-bg, var(--sp-surface-subtle));
  border: 1px solid var(--sp-hairline, var(--sp-border));
}

.detail-k {
  font-size: 11px;
  opacity: 0.6;
}

.detail-v {
  font-size: 12px;
  font-weight: 500;
  word-break: break-all;
}
</style>

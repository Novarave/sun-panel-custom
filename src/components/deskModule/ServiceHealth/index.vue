<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  NButton, NForm, NFormItem, NInput, NInputNumber, NModal,
  NPopconfirm, NRadioButton, NRadioGroup, NSwitch, NTooltip, useMessage,
} from 'naive-ui'
import type { ServiceCheckResult, ServiceMonitorConfig, ServiceMonitorListResp, ServiceMonitorView } from '@/api/serviceMonitor'
import {
  checkServiceMonitorNow,
  deleteServiceMonitors,
  getServiceMonitorList,
  saveServiceMonitor,
} from '@/api/serviceMonitor'
import { SvgIcon } from '@/components/common'

const props = defineProps<{
  allowEdit?: boolean
}>()

const emit = defineEmits<{
  (e: 'summary-update', summary: ServiceMonitorListResp['summary']): void
  (e: 'items-update', list: ServiceMonitorView[]): void
}>()

const { locale } = useI18n({ useScope: 'global' })
const ms = useMessage()

const isZh = computed(() => String(locale.value || '').toLowerCase().startsWith('zh'))

const copy = computed(() => isZh.value
  ? {
      title: '服务与端口监测',
      noTargets: '未添加监测目标',
      downCount: (n: number) => `${n} 项服务异常`,
      degradedCount: (n: number) => `${n} 项响应波动`,
      expiringSslCount: (n: number) => `${n} 项证书临期`,
      allNormal: '全部服务正常',
      uptime: '可用率',
      avgLatency: '均延迟',
      checkAllTip: '立即全部拨测',
      addMonitor: '添加监测',
      offline: '离线',
      checking: '检测中',
      recheckNow: '立即测速',
      edit: '编辑',
      sslExpiresPrefix: 'SSL 证书到期日：',
      hbStatusPrefix: '状态：',
      hbUp: '正常',
      hbDegraded: '波动/预警',
      hbDown: '异常',
      emptyTitle: '随时掌握你的网站 HTTPS、443 端口、SSH 与内网服务连通性',
      emptyDesc: '自动后台轮询、记录可用率心跳条，并在 HTTPS/443 SSL 证书临期时自动预警。',
      addHttpBtn: '+ 监测网站 (HTTPS)',
      addTcpBtn: '+ 监测端口 (TCP 443)',
      editModalTitle: '编辑服务监测',
      addModalTitle: '新增服务 / 端口监测',
      serviceName: '服务名称',
      serviceNamePlaceholder: '例如：主站 443 端口 / 博客 HTTPS',
      checkProtocol: '检测协议',
      protoHttp: 'HTTP / HTTPS 网站',
      protoTcp: 'TCP 端口（如 443 / 22）',
      tcpTargetLabel: '主机 / 域名（支持 host:port）',
      httpTargetLabel: '网站 URL',
      tcpTargetPlaceholder: '例如：example.com 或 192.168.1.10:443',
      httpTargetPlaceholder: '例如：https://example.com',
      portLabel: '端口号',
      intervalLabel: '轮询间隔 (秒)',
      timeoutLabel: '超时时间 (秒)',
      expectedStatusLabel: '期望状态码',
      checkSslLabel: '检测 SSL 证书有效期',
      skipVerifyLabel: '忽略自签名证书',
      enabledLabel: '启用后台轮询',
      testUp: '✓ 连通正常',
      testDegraded: '⚠ 连通但存在预警',
      testDown: '✕ 检测异常',
      certExpiresInline: (expiresAt: string, days: number) => ` · 证书到期：${expiresAt} (剩 ${days} 天)`,
      testOnceBtn: '立即试测',
      deleteBtn: '删除',
      deleteConfirm: '确定删除该服务监测？',
      cancelBtn: '取消',
      saveBtn: '保存监测',
      toastCheckAllOk: '已完成全部服务拨测',
      toastCheckAllFail: '拨测失败',
      toastFillTarget: '请先填写检测目标地址',
      toastTestFail: '检测失败',
      toastFillNameAndTarget: '请填写名称和目标地址',
      toastSaveOk: '服务监测已保存，正在执行首轮检测',
      toastSaveFail: '保存失败',
      toastDeleteOk: '已删除该监测项',
      toastDeleteFail: '删除失败',
      toastRecheckFail: '复测失败',
    }
  : {
      title: 'Service & Port Monitor',
      noTargets: 'No Monitors',
      downCount: (n: number) => `${n} Down`,
      degradedCount: (n: number) => `${n} Degraded`,
      expiringSslCount: (n: number) => `${n} SSL Expiring`,
      allNormal: 'All Operational',
      uptime: 'Uptime',
      avgLatency: 'Avg Latency',
      checkAllTip: 'Check All Now',
      addMonitor: 'Add Monitor',
      offline: 'Offline',
      checking: 'Checking',
      recheckNow: 'Recheck Now',
      edit: 'Edit',
      sslExpiresPrefix: 'SSL Expires: ',
      hbStatusPrefix: 'Status: ',
      hbUp: 'Operational',
      hbDegraded: 'Degraded',
      hbDown: 'Down',
      emptyTitle: 'Monitor HTTPS sites, TCP 443, SSH, and internal service reachability',
      emptyDesc: 'Background polling with 24-slot uptime heartbeat bars and SSL certificate expiry warnings.',
      addHttpBtn: '+ Website (HTTPS)',
      addTcpBtn: '+ Port (TCP 443)',
      editModalTitle: 'Edit Service Monitor',
      addModalTitle: 'Add Service / Port Monitor',
      serviceName: 'Service Name',
      serviceNamePlaceholder: 'e.g. Main Site 443 / Blog HTTPS',
      checkProtocol: 'Protocol',
      protoHttp: 'HTTP / HTTPS Website',
      protoTcp: 'TCP Port (e.g. 443 / 22)',
      tcpTargetLabel: 'Host / Domain (supports host:port)',
      httpTargetLabel: 'Website URL',
      tcpTargetPlaceholder: 'e.g. example.com or 192.168.1.10:443',
      httpTargetPlaceholder: 'e.g. https://example.com',
      portLabel: 'Port',
      intervalLabel: 'Interval (sec)',
      timeoutLabel: 'Timeout (sec)',
      expectedStatusLabel: 'Expected Status',
      checkSslLabel: 'Check SSL Expiry',
      skipVerifyLabel: 'Skip Self-Signed TLS',
      enabledLabel: 'Enable Polling',
      testUp: '✓ Reachable',
      testDegraded: '⚠ Reachable with Warning',
      testDown: '✕ Check Failed',
      certExpiresInline: (expiresAt: string, days: number) => ` · SSL Expires: ${expiresAt} (${days}d left)`,
      testOnceBtn: 'Test Now',
      deleteBtn: 'Delete',
      deleteConfirm: 'Delete this service monitor?',
      cancelBtn: 'Cancel',
      saveBtn: 'Save Monitor',
      toastCheckAllOk: 'All service checks completed',
      toastCheckAllFail: 'Check failed',
      toastFillTarget: 'Please enter a target address first',
      toastTestFail: 'Test failed',
      toastFillNameAndTarget: 'Please enter both name and target address',
      toastSaveOk: 'Monitor saved, running initial check',
      toastSaveFail: 'Failed to save',
      toastDeleteOk: 'Monitor deleted',
      toastDeleteFail: 'Failed to delete',
      toastRecheckFail: 'Recheck failed',
    })

const loading = ref(false)
const checkingAll = ref(false)
const resp = ref<ServiceMonitorListResp | null>(null)

// 编辑弹窗状态
const editModalShow = ref(false)
const saving = ref(false)
const testing = ref(false)
const testResult = ref<ServiceCheckResult | null>(null)

const form = ref<ServiceMonitorConfig>(createDefaultForm())
let pollTimer: ReturnType<typeof setInterval> | null = null
let saveReloadTimer: ReturnType<typeof setTimeout> | null = null

function createDefaultForm(): ServiceMonitorConfig {
  return {
    name: '',
    checkType: 'http',
    target: '',
    port: 443,
    method: 'GET',
    expectedStatus: '2xx,3xx',
    timeoutSec: 5,
    intervalSec: 60,
    checkSsl: true,
    insecureSkipVerify: false,
    enabled: true,
    groupName: '',
  }
}

function safeNumber(value: unknown, fallback = 0): number {
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

function formatPercent(value: unknown, digits = 1): string {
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

const overallState = computed<'up' | 'degraded' | 'down' | 'empty'>(() => {
  const s = resp.value?.summary
  if (!s || safeNumber(s.total, 0) === 0)
    return 'empty'
  if (safeNumber(s.down, 0) > 0)
    return 'down'
  if (safeNumber(s.degraded, 0) > 0 || safeNumber(s.expiringSsl, 0) > 0)
    return 'degraded'
  return 'up'
})

const overallText = computed(() => {
  const s = resp.value?.summary
  if (!s || safeNumber(s.total, 0) === 0)
    return copy.value.noTargets
  const down = safeNumber(s.down, 0)
  const degraded = safeNumber(s.degraded, 0)
  const expiringSsl = safeNumber(s.expiringSsl, 0)
  if (down > 0)
    return copy.value.downCount(down)
  if (degraded > 0)
    return copy.value.degradedCount(degraded)
  if (expiringSsl > 0)
    return copy.value.expiringSslCount(expiringSsl)
  return copy.value.allNormal
})

async function loadList() {
  loading.value = true
  try {
    const { data } = await getServiceMonitorList()
    resp.value = data
    if (data?.summary)
      emit('summary-update', data.summary)
    if (Array.isArray(data?.list))
      emit('items-update', data.list)
  }
  catch {
    // ignore transient error
  }
  finally {
    loading.value = false
  }
}

async function handleCheckAll() {
  if (checkingAll.value)
    return
  checkingAll.value = true
  try {
    const { data } = await checkServiceMonitorNow({ checkAll: true })
    if (data && 'list' in data) {
      resp.value = data as ServiceMonitorListResp
      if (resp.value.summary)
        emit('summary-update', resp.value.summary)
      if (Array.isArray(resp.value.list))
        emit('items-update', resp.value.list)
    }
    else {
      await loadList()
    }
    ms.success(copy.value.toastCheckAllOk)
  }
  catch (e: any) {
    ms.error(e?.message || copy.value.toastCheckAllFail)
  }
  finally {
    checkingAll.value = false
  }
}

function openAddModal(presetType: 'http' | 'tcp' = 'http') {
  testResult.value = null
  form.value = createDefaultForm()
  form.value.checkType = presetType
  if (presetType === 'tcp')
    form.value.port = 443
  editModalShow.value = true
}

function openEditModal(item: ServiceMonitorView) {
  testResult.value = null
  form.value = {
    id: item.id,
    name: item.name,
    checkType: item.checkType,
    target: item.target,
    port: item.port || 443,
    method: item.method || 'GET',
    expectedStatus: item.expectedStatus || '2xx,3xx',
    timeoutSec: item.timeoutSec || 5,
    intervalSec: item.intervalSec || 60,
    checkSsl: item.checkSsl,
    insecureSkipVerify: item.insecureSkipVerify,
    enabled: item.enabled,
    groupName: item.groupName || '',
  }
  editModalShow.value = true
}

async function handleTestOnce() {
  if (!form.value.target.trim()) {
    ms.warning(copy.value.toastFillTarget)
    return
  }
  testing.value = true
  testResult.value = null
  try {
    const { data } = await checkServiceMonitorNow({
      checkType: form.value.checkType,
      target: form.value.target.trim(),
      port: form.value.checkType === 'tcp' ? form.value.port : 0,
      method: form.value.method,
      expectedStatus: form.value.expectedStatus,
      timeoutSec: form.value.timeoutSec,
      checkSsl: form.value.checkSsl,
      insecureSkipVerify: form.value.insecureSkipVerify,
    })
    testResult.value = data as ServiceCheckResult
  }
  catch (e: any) {
    ms.error(e?.message || copy.value.toastTestFail)
  }
  finally {
    testing.value = false
  }
}

async function handleSave() {
  if (!form.value.name.trim() || !form.value.target.trim()) {
    ms.warning(copy.value.toastFillNameAndTarget)
    return
  }
  saving.value = true
  try {
    await saveServiceMonitor({
      ...form.value,
      name: form.value.name.trim(),
      target: form.value.target.trim(),
      port: form.value.checkType === 'tcp' ? (form.value.port || 443) : 0,
    })
    ms.success(copy.value.toastSaveOk)
    editModalShow.value = false
    if (saveReloadTimer) {
      clearTimeout(saveReloadTimer)
      saveReloadTimer = null
    }
    saveReloadTimer = setTimeout(() => {
      saveReloadTimer = null
      loadList()
    }, 1200)
    await loadList()
  }
  catch (e: any) {
    ms.error(e?.message || copy.value.toastSaveFail)
  }
  finally {
    saving.value = false
  }
}

async function handleDelete(id: number) {
  try {
    await deleteServiceMonitors([id])
    ms.success(copy.value.toastDeleteOk)
    editModalShow.value = false
    await loadList()
  }
  catch (e: any) {
    ms.error(e?.message || copy.value.toastDeleteFail)
  }
}

async function handleSingleRecheck(item: ServiceMonitorView) {
  try {
    await checkServiceMonitorNow({ id: item.id })
    await loadList()
  }
  catch (e: any) {
    ms.error(e?.message || copy.value.toastRecheckFail)
  }
}

function protocolBadge(item: ServiceMonitorView): string {
  const target = item.target || ''
  if (item.checkType === 'tcp') {
    const hasPort = /:\d+$/.test(target)
    if (hasPort) {
      const m = target.match(/:(\d+)$/)
      return `TCP:${m?.[1] || ''}`
    }
    return `TCP:${item.port || 443}`
  }
  return target.toLowerCase().startsWith('https://') ? 'HTTPS' : 'HTTP'
}

function paddedHeartbeats(item: ServiceMonitorView) {
  const totalSlots = 24
  const actual = Array.isArray(item.heartbeats) ? item.heartbeats.slice(-totalSlots) : []
  const padCount = Math.max(0, totalSlots - actual.length)
  const pads = Array.from({ length: padCount }, () => null)
  return [...pads, ...actual]
}

onMounted(() => {
  loadList()
  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible')
      loadList()
  }, 30000)
})

onBeforeUnmount(() => {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  if (saveReloadTimer) {
    clearTimeout(saveReloadTimer)
    saveReloadTimer = null
  }
})
</script>

<template>
  <section id="service-health-anchor" class="health-widget sp-fade-up">
    <div class="health-header sp-glass-bar">
      <div class="health-title-wrap">
        <div class="health-title-row">
          <span
            class="sp-dot"
            :class="overallState === 'up' ? 'sp-dot-up sp-dot-live' : overallState === 'degraded' ? 'sp-dot-degraded' : overallState === 'down' ? 'sp-dot-down' : 'sp-dot-pending'"
          />
          <h2 class="health-title sp-section-title">
            {{ copy.title }}
          </h2>
          <span
            class="health-status-pill"
            :class="`is-${overallState}`"
          >
            {{ overallText }}
          </span>
        </div>

        <div v-if="resp?.summary && safeNumber(resp.summary.total, 0) > 0" class="health-summary-metrics sp-mono">
          <span>{{ copy.uptime }} <strong>{{ formatPercent(resp.summary.avgUptime, 1) }}</strong></span>
          <span class="h-sep" />
          <span>{{ copy.avgLatency }} <strong>{{ formatLatency(resp.summary.avgLatencyMs) }}</strong></span>
        </div>
      </div>

      <div class="health-actions">
        <NTooltip v-if="props.allowEdit && resp?.list && resp.list.length > 0" trigger="hover">
          <template #trigger>
            <button class="sp-pill h-icon-btn" :class="{ 'is-spinning': checkingAll || loading }" @click="handleCheckAll">
              <SvgIcon icon="tabler--refresh" class="w-3.5 h-3.5" />
            </button>
          </template>
          {{ copy.checkAllTip }}
        </NTooltip>

        <button v-if="props.allowEdit" class="sp-pill h-add-btn" @click="openAddModal('tcp')">
          <SvgIcon icon="typcn:plus" class="w-3.5 h-3.5" />
          <span>{{ copy.addMonitor }}</span>
        </button>
      </div>
    </div>

    <!-- 监测项卡片列表 -->
    <div v-if="resp?.list && resp.list.length > 0" class="health-grid">
      <article
        v-for="item in resp.list"
        :key="item.id"
        class="health-card sp-glass-card sp-glass-card-interactive"
        :class="{ 'is-disabled': !item.enabled }"
      >
        <div class="hc-top">
          <div class="hc-left">
            <span
              class="sp-dot"
              :class="item.status === 'up' ? 'sp-dot-up sp-dot-live' : item.status === 'degraded' ? 'sp-dot-degraded' : item.status === 'down' ? 'sp-dot-down' : 'sp-dot-pending'"
            />
            <span class="hc-name" :title="item.name">{{ item.name }}</span>
            <span class="hc-proto sp-mono">{{ protocolBadge(item) }}</span>
          </div>

          <div class="hc-right sp-mono">
            <span v-if="hasValidSsl(item.sslDaysLeft)" class="hc-ssl" :class="{ 'is-warn': safeNumber(item.sslDaysLeft, 0) <= 14 }" :title="`${copy.sslExpiresPrefix}${item.sslExpiresAt || '--'}${item.sslIssuer ? ` (${item.sslIssuer})` : ''}`">
              SSL {{ safeNumber(item.sslDaysLeft, 0) }}d
            </span>
            <span class="hc-latency" :class="`lat-${item.status}`">
              {{ item.status === 'down' ? copy.offline : item.status === 'pending' ? copy.checking : formatLatency(item.latencyMs) }}
            </span>
            <div v-if="props.allowEdit" class="hc-hover-ops">
              <button class="hc-op-btn" :title="copy.recheckNow" @click.stop="handleSingleRecheck(item)">
                <SvgIcon icon="tabler--refresh" class="w-3 h-3" />
              </button>
              <button class="hc-op-btn" :title="copy.edit" @click.stop="openEditModal(item)">
                <SvgIcon icon="ri:settings-4-line" class="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <!-- 最近 24 次 Uptime 心跳柱状条 -->
        <div class="hc-bars">
          <div v-for="(hb, idx) in paddedHeartbeats(item)" :key="idx" class="hc-bar-slot">
            <NTooltip v-if="hb" trigger="hover">
              <template #trigger>
                <span class="hc-bar" :class="`bar-${hb.status}`" />
              </template>
              <div class="text-xs sp-mono leading-5">
                <div>{{ hb.checkedAt }}</div>
                <div>{{ copy.hbStatusPrefix }}{{ hb.status === 'up' ? copy.hbUp : hb.status === 'degraded' ? copy.hbDegraded : copy.hbDown }} · {{ formatLatency(hb.latencyMs) }}</div>
                <div v-if="hb.message">
                  {{ hb.message }}
                </div>
              </div>
            </NTooltip>
            <span v-else class="hc-bar bar-empty" />
          </div>
        </div>

        <div class="hc-foot sp-mono">
          <span class="hc-target" :title="item.target">{{ item.target }}</span>
          <span class="hc-uptime">{{ (item.heartbeats?.length ?? 0) > 0 ? formatPercent(item.uptimePercent, 1) : '--' }}</span>
        </div>
      </article>
    </div>

    <!-- 优雅空引导态 -->
    <div v-else class="health-empty sp-glass-card">
      <div class="health-empty-body">
        <div class="health-empty-title">
          {{ copy.emptyTitle }}
        </div>
        <div class="health-empty-desc">
          {{ copy.emptyDesc }}
        </div>
      </div>
      <div v-if="props.allowEdit" class="flex items-center gap-2">
        <NButton size="small" type="primary" secondary @click="openAddModal('http')">
          {{ copy.addHttpBtn }}
        </NButton>
        <NButton size="small" secondary @click="openAddModal('tcp')">
          {{ copy.addTcpBtn }}
        </NButton>
      </div>
    </div>

    <!-- 新增/编辑服务监测弹窗 -->
    <NModal v-model:show="editModalShow" preset="card" style="width: 560px; max-width: 95vw;" :title="form.id ? copy.editModalTitle : copy.addModalTitle">
      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <NFormItem :label="copy.serviceName">
            <NInput v-model:value="form.name" :placeholder="copy.serviceNamePlaceholder" />
          </NFormItem>
          <NFormItem :label="copy.checkProtocol">
            <NRadioGroup v-model:value="form.checkType" size="small">
              <NRadioButton value="http">
                {{ copy.protoHttp }}
              </NRadioButton>
              <NRadioButton value="tcp">
                {{ copy.protoTcp }}
              </NRadioButton>
            </NRadioGroup>
          </NFormItem>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <NFormItem :label="form.checkType === 'tcp' ? copy.tcpTargetLabel : copy.httpTargetLabel" :class="form.checkType === 'tcp' ? 'sm:col-span-2' : 'sm:col-span-3'">
            <NInput
              v-model:value="form.target"
              :placeholder="form.checkType === 'tcp' ? copy.tcpTargetPlaceholder : copy.httpTargetPlaceholder"
            />
          </NFormItem>

          <NFormItem v-if="form.checkType === 'tcp'" :label="copy.portLabel">
            <NInputNumber v-model:value="form.port" :min="1" :max="65535" class="w-full" />
          </NFormItem>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <NFormItem :label="copy.intervalLabel">
            <NInputNumber v-model:value="form.intervalSec" :min="15" :max="3600" class="w-full" />
          </NFormItem>
          <NFormItem :label="copy.timeoutLabel">
            <NInputNumber v-model:value="form.timeoutSec" :min="1" :max="30" class="w-full" />
          </NFormItem>
          <NFormItem v-if="form.checkType === 'http'" :label="copy.expectedStatusLabel">
            <NInput v-model:value="form.expectedStatus" placeholder="2xx,3xx" />
          </NFormItem>
        </div>

        <div class="grid grid-cols-3 gap-3">
          <NFormItem :label="copy.checkSslLabel">
            <NSwitch v-model:value="form.checkSsl" />
          </NFormItem>
          <NFormItem :label="copy.skipVerifyLabel">
            <NSwitch v-model:value="form.insecureSkipVerify" />
          </NFormItem>
          <NFormItem :label="copy.enabledLabel">
            <NSwitch v-model:value="form.enabled" />
          </NFormItem>
        </div>

        <!-- 实时试测结果 -->
        <div
          v-if="testResult"
          class="mb-3 px-3 py-2.5 rounded-xl text-xs sp-mono"
          :style="{
            background: testResult.status === 'up' ? 'var(--sp-ok-soft)' : testResult.status === 'degraded' ? 'var(--sp-warn-soft)' : 'var(--sp-danger-soft)',
            color: testResult.status === 'up' ? 'var(--sp-ok)' : testResult.status === 'degraded' ? 'var(--sp-warn)' : 'var(--sp-danger)',
          }"
        >
          <div class="font-semibold">
            {{ testResult.status === 'up' ? copy.testUp : testResult.status === 'degraded' ? copy.testDegraded : copy.testDown }}
            · {{ formatLatency(testResult.latencyMs) }}
          </div>
          <div class="mt-0.5 opacity-90">
            {{ testResult.message }}
            <span v-if="hasValidSsl(testResult.sslDaysLeft)">{{ copy.certExpiresInline(testResult.sslExpiresAt || '--', safeNumber(testResult.sslDaysLeft, 0)) }}</span>
          </div>
        </div>

        <div class="flex items-center justify-between pt-2">
          <div class="flex items-center gap-2">
            <NButton size="small" secondary :loading="testing" @click="handleTestOnce">
              {{ copy.testOnceBtn }}
            </NButton>
            <NPopconfirm v-if="form.id" @positive-click="form.id && handleDelete(form.id)">
              <template #trigger>
                <NButton size="small" type="error" quaternary>
                  {{ copy.deleteBtn }}
                </NButton>
              </template>
              {{ copy.deleteConfirm }}
            </NPopconfirm>
          </div>
          <div class="flex items-center gap-2">
            <NButton size="small" @click="editModalShow = false">
              {{ copy.cancelBtn }}
            </NButton>
            <NButton size="small" type="primary" :loading="saving" @click="handleSave">
              {{ copy.saveBtn }}
            </NButton>
          </div>
        </div>
      </NForm>
    </NModal>
  </section>
</template>

<style scoped>
.health-widget {
  width: 100%;
  margin-top: 24px;
  scroll-margin-top: 72px;
}

.health-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
  padding: 10px 16px;
  border-radius: 18px;
}

.health-title-wrap {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
}

.health-title-row {
  display: flex;
  align-items: center;
  gap: 9px;
}

.health-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.015em;
}

.health-status-pill {
  font-size: 11px;
  padding: 2px 9px;
  border-radius: 999px;
  font-weight: 500;
}

.health-status-pill.is-up {
  color: var(--sp-ok);
  background: var(--sp-ok-soft);
}

.health-status-pill.is-degraded {
  color: var(--sp-warn);
  background: var(--sp-warn-soft);
}

.health-status-pill.is-down {
  color: var(--sp-danger);
  background: var(--sp-danger-soft);
}

.health-status-pill.is-empty {
  color: var(--sp-text-muted);
  background: var(--sp-surface-subtle);
}

.health-summary-metrics {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--sp-text-secondary);
}

.health-summary-metrics strong {
  color: var(--sp-text-primary);
  font-weight: 600;
}

.h-sep {
  width: 1px;
  height: 11px;
  background: var(--sp-hairline, var(--sp-border));
}

.health-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.h-icon-btn {
  padding: 6px 9px;
}

.h-add-btn {
  padding: 5px 12px;
  font-size: 12px;
}

.is-spinning svg {
  animation: health-spin 0.8s linear infinite;
}

@keyframes health-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.health-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(268px, 1fr));
  gap: 12px;
}

.health-card {
  padding: 13px 15px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.health-card.is-disabled {
  opacity: 0.55;
}

.hc-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.hc-left {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.hc-name {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--sp-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hc-proto {
  font-size: 9.5px;
  padding: 1.5px 6px;
  border-radius: 6px;
  color: var(--sp-text-secondary);
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, transparent);
  flex-shrink: 0;
}

.hc-right {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  flex-shrink: 0;
}

.hc-ssl {
  font-size: 10px;
  padding: 1.5px 6px;
  border-radius: 6px;
  color: var(--sp-text-secondary);
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, transparent);
}

.hc-ssl.is-warn {
  color: var(--sp-warn);
  background: var(--sp-warn-soft);
  border-color: transparent;
}

.hc-latency.lat-up {
  color: var(--sp-ok);
  font-weight: 600;
}

.hc-latency.lat-degraded {
  color: var(--sp-warn);
  font-weight: 600;
}

.hc-latency.lat-down {
  color: var(--sp-danger);
  font-weight: 600;
}

.hc-latency.lat-pending {
  color: var(--sp-text-muted);
}

.hc-hover-ops {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0.45;
  transition: opacity 180ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.health-card:hover .hc-hover-ops {
  opacity: 1;
}

.hc-op-btn {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--sp-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background-color 180ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    color 180ms ease,
    transform 150ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.hc-op-btn:hover {
  background: var(--sp-surface-subtle);
  color: var(--sp-text-primary);
}

.hc-op-btn:active {
  transform: scale(0.92);
}

/* Apple Control Center 心跳柱状条 */
.hc-bars {
  display: grid;
  grid-template-columns: repeat(24, 1fr);
  gap: 3px;
  height: 16px;
  align-items: end;
}

.hc-bar-slot {
  height: 100%;
  display: flex;
  align-items: flex-end;
}

.hc-bar {
  width: 100%;
  height: 100%;
  border-radius: 3px;
  transform-origin: bottom center;
  transition:
    transform 180ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1)),
    opacity 160ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
  cursor: pointer;
}

.hc-bar:hover {
  transform: scaleY(1.18);
  opacity: 1;
}

.hc-bar.bar-up {
  background: var(--sp-ok);
  opacity: 0.86;
}

.hc-bar.bar-degraded {
  background: var(--sp-warn);
  opacity: 0.92;
}

.hc-bar.bar-down {
  background: var(--sp-danger);
  opacity: 0.94;
}

.hc-bar.bar-empty {
  background: var(--sp-bar-track);
  height: 55%;
  cursor: default;
}

.hc-bar.bar-empty:hover {
  transform: none;
}

.hc-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 2px;
  font-size: 11px;
  color: var(--sp-text-muted);
}

.hc-target {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hc-uptime {
  flex-shrink: 0;
  color: var(--sp-text-secondary);
  font-weight: 500;
}

.health-empty {
  padding: 20px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
}

.health-empty-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--sp-text-primary);
}

.health-empty-desc {
  font-size: 12px;
  color: var(--sp-text-secondary);
  margin-top: 3px;
}
</style>

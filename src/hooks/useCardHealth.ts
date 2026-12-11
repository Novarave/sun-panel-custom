import { reactive, ref } from 'vue'
import type { CardCheckTarget, CardHealthStatus } from '@/api/serviceMonitor'
import { checkCardsHealth } from '@/api/serviceMonitor'

export interface CardHealthCheckConfig {
  enabled?: boolean
  checkType?: 'http' | 'tcp'
  target?: string
  port?: number
  checkSsl?: boolean
}

const healthMap = reactive<Record<string, CardHealthStatus>>({})
const loading = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null
let activeTargets: CardCheckTarget[] = []

export function getCardHealthKey(item: Panel.ItemInfo): string {
  return item.id ? `card-${item.id}` : `url-${item.url}`
}

export function extractCardHealthConfig(item?: Panel.ItemInfo | null): CardHealthCheckConfig | null {
  if (!item?.expandParam)
    return null
  let ep: any = item.expandParam
  if (typeof ep === 'string') {
    try {
      ep = JSON.parse(ep)
    }
    catch {
      return null
    }
  }
  const hc = ep?.healthCheck
  if (!hc || !hc.enabled)
    return null
  return {
    enabled: true,
    checkType: hc.checkType === 'tcp' ? 'tcp' : 'http',
    target: (hc.target || item.url || '').trim(),
    port: hc.port ? Number(hc.port) : undefined,
    checkSsl: hc.checkSsl !== false,
  }
}

export function useCardHealth() {
  async function syncTargetsFromGroups(groups: Panel.ItemGroupCardCacheData[], force = false) {
    const targets: CardCheckTarget[] = []
    for (const g of groups) {
      if (!g.items)
        continue
      for (const item of g.items) {
        const cfg = extractCardHealthConfig(item)
        if (cfg && cfg.target) {
          targets.push({
            key: getCardHealthKey(item),
            checkType: cfg.checkType || 'http',
            target: cfg.target,
            port: cfg.port,
            checkSsl: cfg.checkSsl !== false,
            timeoutSec: 4,
          })
        }
      }
    }
    activeTargets = targets
    if (targets.length === 0)
      return

    await runCheck(force)
    ensurePolling()
  }

  async function runCheck(force = false) {
    if (activeTargets.length === 0 || loading.value)
      return
    loading.value = true
    try {
      const { data } = await checkCardsHealth(activeTargets, force)
      if (data?.list) {
        for (const row of data.list) {
          healthMap[row.key] = row
        }
      }
    }
    catch {
      // 忽略瞬时网络错误，下次轮询自动恢复
    }
    finally {
      loading.value = false
    }
  }

  function ensurePolling() {
    if (pollTimer)
      return
    pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && activeTargets.length > 0) {
        runCheck(false)
      }
    }, 60000)
  }

  function getStatus(item?: Panel.ItemInfo | null): CardHealthStatus | undefined {
    if (!item)
      return undefined
    return healthMap[getCardHealthKey(item)]
  }

  return {
    healthMap,
    loading,
    syncTargetsFromGroups,
    refreshAll: () => runCheck(true),
    getStatus,
  }
}

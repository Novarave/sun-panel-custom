import { post } from '@/utils/request'

export interface HeartbeatPoint {
  status: 'up' | 'degraded' | 'down' | 'pending'
  latencyMs: number
  statusCode: number
  sslDaysLeft: number
  sslExpiresAt: string
  message: string
  checkedAt: string
}

export interface ServiceMonitorConfig {
  id?: number
  name: string
  checkType: 'http' | 'tcp'
  target: string
  port?: number
  method?: 'GET' | 'HEAD'
  expectedStatus?: string
  timeoutSec: number
  intervalSec: number
  checkSsl: boolean
  insecureSkipVerify?: boolean
  enabled: boolean
  groupName?: string
  itemIconId?: number
  sort?: number
}

export interface ServiceMonitorView extends ServiceMonitorConfig {
  id: number
  status: 'up' | 'degraded' | 'down' | 'pending'
  latencyMs: number
  statusCode: number
  sslDaysLeft: number
  sslExpiresAt: string
  sslIssuer: string
  lastMessage: string
  lastCheckedAt: string
  uptimePercent: number
  avgLatencyMs: number
  heartbeats: HeartbeatPoint[]
}

export interface ServiceMonitorListResp {
  summary: {
    total: number
    up: number
    degraded: number
    down: number
    avgUptime: number
    avgLatencyMs: number
    expiringSsl: number
  }
  list: ServiceMonitorView[]
}

export interface ServiceCheckResult {
  status: 'up' | 'degraded' | 'down'
  latencyMs: number
  statusCode: number
  sslDaysLeft: number
  sslExpiresAt: string
  sslIssuer?: string
  message: string
  checkedAt: string
}

export interface CardCheckTarget {
  key: string
  checkType: 'http' | 'tcp'
  target: string
  port?: number
  checkSsl: boolean
  timeoutSec?: number
}

export interface CardHealthStatus {
  key: string
  status: 'up' | 'degraded' | 'down'
  latencyMs: number
  statusCode: number
  sslDaysLeft: number
  sslExpiresAt: string
  message: string
  checkedAt: string
}

export function getServiceMonitorList() {
  return post<ServiceMonitorListResp>({
    url: '/serviceMonitor/list',
  })
}

export function saveServiceMonitor(data: ServiceMonitorConfig) {
  return post<ServiceMonitorConfig>({
    url: '/serviceMonitor/save',
    data,
  })
}

export function deleteServiceMonitors(ids: number[]) {
  return post({
    url: '/serviceMonitor/delete',
    data: { ids },
  })
}

export function checkServiceMonitorNow(data: Partial<ServiceMonitorConfig> & { id?: number; checkAll?: boolean }) {
  return post<ServiceCheckResult | ServiceMonitorListResp>({
    url: '/serviceMonitor/checkNow',
    data,
  })
}

export function checkCardsHealth(targets: CardCheckTarget[], force = false) {
  return post<{ list: CardHealthStatus[] }>({
    url: '/serviceMonitor/checkCards',
    data: { targets, force },
  })
}

import { post } from '@/utils/request'

export interface ProbeSourceItem {
  id?: number
  name: string
  provider: 'auto' | 'komari' | 'serverstatus' | 'nezha_v1' | 'nezha_v0' | 'demo'
  baseUrl: string
  apiToken?: string
  enabled: boolean
  refreshInterval: number
  insecureSkipVerify: boolean
  sort?: number
}

export interface ProbeNodeItem {
  id: string
  sourceId: number
  sourceName: string
  provider: string
  name: string
  region: string
  group: string
  tags: string[]
  os: string
  arch: string
  cpuName: string
  cpuCores: number
  online: boolean
  cpuUsage: number
  memUsed: number
  memTotal: number
  memPercent: number
  diskUsed: number
  diskTotal: number
  diskPercent: number
  swapUsed: number
  swapTotal: number
  netInSpeed: number
  netOutSpeed: number
  netTotalIn: number
  netTotalOut: number
  load1: number
  load5: number
  load15: number
  uptime: number
  temp: number
  tcpConns: number
  udpConns: number
  lastUpdated: string
  expiredAt?: string
}

export interface ProbeNodesResponse {
  hasSources: boolean
  isDemo: boolean
  summary: {
    totalNodes: number
    onlineNodes: number
    offlineNodes: number
    totalNetIn: number
    totalNetOut: number
    avgCpu: number
    avgMem: number
  }
  nodes: ProbeNodeItem[]
  errors?: { sourceId: number; sourceName: string; error: string }[]
  updatedAt: string
}

export interface ProbeTestResp {
  ok: boolean
  detectedProvider: string
  nodeCount: number
  error?: string
}

export function listProbeSources() {
  return post<Common.ListResponse<ProbeSourceItem[]>>({
    url: '/probe/source/list',
  })
}

export function saveProbeSource(data: ProbeSourceItem) {
  return post<ProbeSourceItem>({
    url: '/probe/source/save',
    data,
  })
}

export function deleteProbeSources(ids: number[]) {
  return post({
    url: '/probe/source/delete',
    data: { ids },
  })
}

export function testProbeConnection(data: Partial<ProbeSourceItem>) {
  return post<ProbeTestResp>({
    url: '/probe/source/test',
    data,
  })
}

export function getProbeNodes(params?: { sourceId?: number; force?: boolean; includeDemoIfEmpty?: boolean }) {
  return post<ProbeNodesResponse>({
    url: '/probe/nodes',
    data: params || { includeDemoIfEmpty: true },
  })
}

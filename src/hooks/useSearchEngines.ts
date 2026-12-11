import { computed, ref } from 'vue'
import baiduSvg from '@/assets/search_engine_svg/baidu.svg'
import bingSvg from '@/assets/search_engine_svg/bing.svg'
import googleSvg from '@/assets/search_engine_svg/google.svg'
import { VisitMode } from '@/enums/auth'
import i18n from '@/locales'
import { useAuthStore } from '@/store'
import { useModuleConfig } from '@/store/modules'

export const LOCAL_ENGINE_ID = 'local'
const STORAGE_KEY = 'sp_search_engine_pref_v1'
const CLOUD_MODULE_NAME = 'deskModuleSearchBox'

export interface SearchEngineItem {
  id: string
  title: string
  shortTitle?: string
  url: string
  iconSrc: string
  badge?: string
  shortcut?: string
  builtin?: boolean
}

export interface ShortcutMatchResult {
  engine: SearchEngineItem
  engineId: string
  stripped: string
}

interface LocalSearchPref {
  currentEngineId: string
  newWindowOpen: boolean
  includeLocalSuggestions: boolean
  customEngines: DeskModule.SearchBox.SearchEngine[]
}

interface CloudSearchConfig {
  currentEngineId?: string
  currentSearchEngine?: DeskModule.SearchBox.SearchEngine
  searchEngineList?: DeskModule.SearchBox.SearchEngine[]
  newWindowOpen?: boolean
  includeLocalSuggestions?: boolean
}

export const BUILTIN_SEARCH_ENGINES: SearchEngineItem[] = [
  {
    id: 'baidu',
    title: '百度',
    shortTitle: '百度',
    url: 'https://www.baidu.com/s?wd=%s',
    iconSrc: baiduSvg,
    badge: '度',
    shortcut: 'b',
    builtin: true,
  },
  {
    id: 'bing',
    title: 'Bing',
    shortTitle: 'Bing',
    url: 'https://www.bing.com/search?q=%s',
    iconSrc: bingSvg,
    badge: 'B',
    shortcut: 'bi',
    builtin: true,
  },
  {
    id: 'google',
    title: 'Google',
    shortTitle: 'Google',
    url: 'https://www.google.com/search?q=%s',
    iconSrc: googleSvg,
    badge: 'G',
    shortcut: 'g',
    builtin: true,
  },
  {
    id: 'github',
    title: 'GitHub',
    shortTitle: 'GitHub',
    url: 'https://github.com/search?q=%s',
    iconSrc: '',
    badge: 'GH',
    shortcut: 'gh',
    builtin: true,
  },
]

const COMMON_TLDS = new Set([
  'com', 'cn', 'net', 'org', 'io', 'dev', 'ai', 'app', 'co', 'cc', 'me', 'tv',
  'gg', 'xyz', 'top', 'info', 'edu', 'gov', 'uk', 'jp', 'de', 'fr', 'ru', 'hk',
  'tw', 'sg', 'kr', 'us', 'ca', 'au', 'eu', 'nl', 'se', 'ch', 'in', 'br', 'cloud',
  'site', 'online', 'tech', 'store', 'wiki', 'so', 'sh', 'im', 'to', 'fm', 'ly',
  'be', 'pro', 'vip', 'ltd', 'work', 'club', 'live', 'news', 'blog', 'page',
  'link', 'pub', 'run', 'fun', 'icu', 'wang', 'xin', 'ink', 'art', 'design',
  'space', 'world', 'today', 'life', 'one', 'zone', 'plus', 'cool', 'chat', 'bot',
  'local', 'lan', 'internal', 'home', 'arpa',
])

const CODE_FILE_EXTENSIONS = new Set([
  'js', 'ts', 'jsx', 'tsx', 'vue', 'py', 'go', 'rs', 'java', 'cpp', 'hpp',
  'css', 'scss', 'less', 'html', 'json', 'yaml', 'yml', 'toml', 'md', 'txt',
  'sql', 'php', 'rb', 'kt', 'swift', 'dart', 'env', 'log', 'lock', 'xml',
])

function detectDefaultEngineId(): string {
  try {
    const localeRaw = (i18n.global.locale as unknown as string)
      || (typeof navigator !== 'undefined' ? navigator.language : 'zh-CN')
      || 'zh-CN'
    return /^zh/i.test(String(localeRaw)) ? 'baidu' : 'google'
  }
  catch {
    return 'baidu'
  }
}

function makeBadgeFromTitle(title: string): string {
  const clean = (title || '').trim()
  if (!clean)
    return 'W'
  if (/^[\u4E00-\u9FA5]/.test(clean))
    return clean.slice(0, 1)
  return clean.slice(0, 2).toUpperCase()
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim()
  if (!trimmed)
    return false
  try {
    const candidate = trimmed.replace(/%s/g, 'query')
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
      return false
    if (!parsed.hostname)
      return false
    if (parsed.port) {
      const portNum = Number(parsed.port)
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535)
        return false
    }
    return true
  }
  catch {
    return false
  }
}

export function isSafeIconSrc(raw: string): boolean {
  const trimmed = (raw || '').trim()
  if (!trimmed)
    return true
  // 允许站内相对路径（排除协议相对 //evil.com）
  if (trimmed.startsWith('/') && !trimmed.startsWith('//'))
    return true
  // 允许 data:image/ 内联图片
  if (/^data:image\/[a-zA-Z0-9.+-]+(?:;[^,]*)?,/i.test(trimmed))
    return true
  return isSafeHttpUrl(trimmed)
}

function isValidPortStr(portStr?: string): boolean {
  if (!portStr)
    return true
  if (!/^\d{1,5}$/.test(portStr))
    return false
  const num = Number(portStr)
  return num >= 1 && num <= 65535
}

function validateFinalHttpUrl(candidate: string): string | null {
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
      return null
    if (!parsed.hostname)
      return null
    if (parsed.port && !isValidPortStr(parsed.port))
      return null
    return parsed.href
  }
  catch {
    return null
  }
}

const URL_PLACEHOLDER_TOKEN = '__sp_search_placeholder__'

export function normalizeEngineUrlKey(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim()
  if (!trimmed)
    return ''

  const hasPlaceholder = /%s/i.test(trimmed)
  const prepared = trimmed.replace(/%s/gi, URL_PLACEHOLDER_TOKEN)

  try {
    const withProto = /^https?:\/\//i.test(prepared) ? prepared : `https://${prepared}`
    const parsed = new URL(withProto)
    const host = parsed.host.toLowerCase().replace(/^www\./, '')
    const pathname = parsed.pathname.toLowerCase().replace(/\/+$/, '')
    let search = parsed.search.toLowerCase()
    let hash = parsed.hash.toLowerCase()

    // 统一无 %s 的尾参写法（如 ?wd=、?q= 或 hash 尾参 #/search?q=）
    if (!hasPlaceholder) {
      if (search && search.endsWith('='))
        search = `${search}${URL_PLACEHOLDER_TOKEN}`
      else if (!search && hash && hash.endsWith('='))
        hash = `${hash}${URL_PLACEHOLDER_TOKEN}`
    }

    return `${host}${pathname}${search}${hash}`.split(URL_PLACEHOLDER_TOKEN).join('%s')
  }
  catch {
    let fallback = trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/%s/g, URL_PLACEHOLDER_TOKEN)

    const qIdx = fallback.indexOf('?')
    if (qIdx >= 0) {
      const base = fallback.slice(0, qIdx).replace(/\/+$/, '')
      let query = fallback.slice(qIdx)
      if (!hasPlaceholder && query.endsWith('='))
        query = `${query}${URL_PLACEHOLDER_TOKEN}`
      fallback = `${base}${query}`
    }
    else {
      fallback = fallback.replace(/\/+$/, '')
    }

    return fallback.split(URL_PLACEHOLDER_TOKEN).join('%s')
  }
}

function extractNormalizedHostname(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim()
  if (!trimmed)
    return ''
  try {
    const prepared = trimmed.replace(/%s/gi, 'query')
    const withProto = /^https?:\/\//i.test(prepared) ? prepared : `https://${prepared}`
    const parsed = new URL(withProto)
    return parsed.hostname.toLowerCase().replace(/^www\./, '')
  }
  catch {
    return ''
  }
}

function normalizeEngineTitle(title: string): string {
  return (title || '').trim().replace(/\s+/g, '').toLowerCase()
}

const BUILTIN_URL_KEY_MAP = new Map<string, SearchEngineItem>()
const BUILTIN_TITLE_HOST_MAP = new Map<string, SearchEngineItem>()

for (const builtin of BUILTIN_SEARCH_ENGINES) {
  const urlKey = normalizeEngineUrlKey(builtin.url)
  if (urlKey)
    BUILTIN_URL_KEY_MAP.set(urlKey, builtin)
  const titleKey = normalizeEngineTitle(builtin.title)
  const hostKey = extractNormalizedHostname(builtin.url)
  if (titleKey && hostKey)
    BUILTIN_TITLE_HOST_MAP.set(`${titleKey}@${hostKey}`, builtin)
}

function findMatchedBuiltinEngine(item: {
  id?: string
  key?: string
  title?: string
  url?: string
}): SearchEngineItem | undefined {
  const rawId = (item.id || item.key || '').trim()
  if (rawId) {
    const byId = BUILTIN_SEARCH_ENGINES.find(e => e.id === rawId)
    if (byId)
      return byId
  }

  const urlKey = normalizeEngineUrlKey(item.url || '')
  if (urlKey) {
    const byUrl = BUILTIN_URL_KEY_MAP.get(urlKey)
    if (byUrl)
      return byUrl
  }

  const titleKey = normalizeEngineTitle(item.title || '')
  const hostKey = extractNormalizedHostname(item.url || '')
  if (titleKey && hostKey) {
    const byTitleHost = BUILTIN_TITLE_HOST_MAP.get(`${titleKey}@${hostKey}`)
    if (byTitleHost)
      return byTitleHost
  }

  return undefined
}

interface SanitizedCustomEnginesResult {
  engines: DeskModule.SearchBox.SearchEngine[]
  idRedirectMap: Map<string, string>
}

function sanitizeCustomEngineListWithMap(list: unknown): SanitizedCustomEnginesResult {
  const idRedirectMap = new Map<string, string>()
  if (!Array.isArray(list))
    return { engines: [], idRedirectMap }

  const builtinIds = new Set(BUILTIN_SEARCH_ENGINES.map(e => e.id))
  const seenKeys = new Set<string>()
  const seenUrlKeyToId = new Map<string, string>()
  const result: DeskModule.SearchBox.SearchEngine[] = []

  for (let i = 0; i < list.length; i++) {
    const raw = list[i] as Partial<DeskModule.SearchBox.SearchEngine> | null | undefined
    if (!raw || typeof raw !== 'object')
      continue
    const title = typeof raw.title === 'string' ? raw.title.trim() : ''
    const url = typeof raw.url === 'string' ? raw.url.trim() : ''
    if (!title || !url || !isSafeHttpUrl(url))
      continue

    const keyRaw = (typeof raw.key === 'string' && raw.key.trim()) ? raw.key.trim() : `custom_${i}_${title}`
    if (keyRaw === LOCAL_ENGINE_ID)
      continue

    // 1. 若与内置引擎 ID / 规范化 URL / (规范化标题 + 规范化主机名) 重复，跳过并记录映射至内置引擎 ID
    const matchedBuiltin = findMatchedBuiltinEngine({ key: keyRaw, title, url })
    if (matchedBuiltin) {
      if (keyRaw !== matchedBuiltin.id)
        idRedirectMap.set(keyRaw, matchedBuiltin.id)
      continue
    }

    if (builtinIds.has(keyRaw) || seenKeys.has(keyRaw))
      continue

    // 2. 自定义引擎内部按规范化 URL 去重，优先保留先出现的一项，并将重复项 ID 映射至已保留项
    const normalizedUrlKey = normalizeEngineUrlKey(url)
    if (normalizedUrlKey && seenUrlKeyToId.has(normalizedUrlKey)) {
      const existingId = seenUrlKeyToId.get(normalizedUrlKey)!
      if (keyRaw !== existingId)
        idRedirectMap.set(keyRaw, existingId)
      continue
    }

    seenKeys.add(keyRaw)
    if (normalizedUrlKey)
      seenUrlKeyToId.set(normalizedUrlKey, keyRaw)

    const iconRaw = typeof raw.iconSrc === 'string' ? raw.iconSrc.trim() : ''
    result.push({
      key: keyRaw,
      title,
      url,
      iconSrc: isSafeIconSrc(iconRaw) ? iconRaw : '',
    })
  }
  return { engines: result, idRedirectMap }
}

function readLocalPref(): { hasSaved: boolean; pref: LocalSearchPref } {
  const fallback: LocalSearchPref = {
    currentEngineId: detectDefaultEngineId(),
    newWindowOpen: true,
    includeLocalSuggestions: false,
    customEngines: [],
  }

  try {
    if (typeof window === 'undefined')
      return { hasSaved: false, pref: fallback }
    const storage = window.localStorage
    if (!storage)
      return { hasSaved: false, pref: fallback }

    const raw = storage.getItem(STORAGE_KEY)
    if (!raw)
      return { hasSaved: false, pref: fallback }
    const parsed = JSON.parse(raw) as Partial<LocalSearchPref>
    if (!parsed || typeof parsed !== 'object')
      return { hasSaved: false, pref: fallback }

    const { engines: customEngines, idRedirectMap } = sanitizeCustomEngineListWithMap(parsed.customEngines)
    const includeLocalSuggestions = typeof parsed.includeLocalSuggestions === 'boolean'
      ? parsed.includeLocalSuggestions
      : false
    let savedId = (typeof parsed.currentEngineId === 'string' && parsed.currentEngineId.trim())
      ? parsed.currentEngineId.trim()
      : fallback.currentEngineId
    // 若本地缓存指向了被去重的重复自定义引擎 ID，自动映射为对应的内置或保留引擎 ID
    if (idRedirectMap.has(savedId))
      savedId = idRedirectMap.get(savedId)!
    // 未显式开启本地联想时，禁止历史缓存落入 'local' 模式，自动重置为默认互联网引擎
    if (!includeLocalSuggestions && savedId === LOCAL_ENGINE_ID)
      savedId = detectDefaultEngineId()
    // 校验 savedId 是否存在于内置或清洗后的自定义引擎中，避免失效 ID 导致选中状态丢失
    const validWebIds = new Set([
      ...BUILTIN_SEARCH_ENGINES.map(e => e.id),
      ...customEngines.map(e => e.key),
    ])
    const isSavedValid = (savedId === LOCAL_ENGINE_ID && includeLocalSuggestions) || validWebIds.has(savedId)
    if (!isSavedValid)
      savedId = detectDefaultEngineId()
    const newWindowOpen = typeof parsed.newWindowOpen === 'boolean'
      ? parsed.newWindowOpen
      : true

    return {
      hasSaved: true,
      pref: {
        currentEngineId: savedId,
        newWindowOpen,
        includeLocalSuggestions,
        customEngines,
      },
    }
  }
  catch {
    return { hasSaved: false, pref: fallback }
  }
}

function writeLocalPref(pref: LocalSearchPref) {
  try {
    if (typeof window === 'undefined')
      return
    const storage = window.localStorage
    if (!storage)
      return
    storage.setItem(STORAGE_KEY, JSON.stringify(pref))
  }
  catch {
    // 忽略隐私模式、受限 iframe 或配额异常
  }
}

// 模块级共享响应式单例状态，确保 HeroSearch / CommandSearch / SearchBoxSetting 实时同步
const { hasSaved: initialHasSavedPref, pref: initialPref } = readLocalPref()
let hasLocalSavedPref = initialHasSavedPref
let cloudLoaded = false
let cloudLoadPromise: Promise<void> | null = null

const currentEngineIdRef = ref<string>(initialPref.currentEngineId)
const newWindowOpenRef = ref<boolean>(initialPref.newWindowOpen)
const includeLocalSuggestionsRef = ref<boolean>(initialPref.includeLocalSuggestions)
const customEnginesRef = ref<DeskModule.SearchBox.SearchEngine[]>(initialPref.customEngines)
const lastWebEngineIdRef = ref<string>(
  initialPref.currentEngineId === LOCAL_ENGINE_ID
    ? detectDefaultEngineId()
    : initialPref.currentEngineId,
)

const allWebEngines = computed<SearchEngineItem[]>(() => {
  const seenIds = new Set<string>(BUILTIN_SEARCH_ENGINES.map(e => e.id))
  const seenUrlKeys = new Set<string>(
    BUILTIN_SEARCH_ENGINES
      .map(e => normalizeEngineUrlKey(e.url))
      .filter(Boolean),
  )
  const customItems: SearchEngineItem[] = []

  for (const item of customEnginesRef.value) {
    if (!item || !item.key || seenIds.has(item.key))
      continue
    if (findMatchedBuiltinEngine(item))
      continue
    const normalizedUrlKey = normalizeEngineUrlKey(item.url)
    if (normalizedUrlKey && seenUrlKeys.has(normalizedUrlKey))
      continue

    seenIds.add(item.key)
    if (normalizedUrlKey)
      seenUrlKeys.add(normalizedUrlKey)

    customItems.push({
      id: item.key,
      title: item.title,
      shortTitle: item.title,
      url: item.url,
      iconSrc: item.iconSrc || '',
      badge: makeBadgeFromTitle(item.title),
      builtin: false,
    })
  }

  return [...BUILTIN_SEARCH_ENGINES, ...customItems]
})

function findWebEngineById(id: string): SearchEngineItem | undefined {
  return allWebEngines.value.find(e => e.id === id)
}

function resolveMappedWebEngineId(
  rawId: string | undefined,
  idRedirectMap: Map<string, string>,
  rawEngine?: Partial<DeskModule.SearchBox.SearchEngine>,
): string | null {
  const trimmedId = (rawId || '').trim()
  if (trimmedId) {
    const redirected = idRedirectMap.get(trimmedId)
    if (redirected && findWebEngineById(redirected))
      return redirected
    if (findWebEngineById(trimmedId))
      return trimmedId
  }

  if (rawEngine && typeof rawEngine === 'object') {
    const matchedBuiltin = findMatchedBuiltinEngine(rawEngine)
    if (matchedBuiltin)
      return matchedBuiltin.id

    const engineUrlKey = normalizeEngineUrlKey(rawEngine.url || '')
    if (engineUrlKey) {
      const matchedWeb = allWebEngines.value.find(e => normalizeEngineUrlKey(e.url) === engineUrlKey)
      if (matchedWeb)
        return matchedWeb.id
    }
  }

  return null
}

const isLocalOnlyMode = computed<boolean>(
  () => includeLocalSuggestionsRef.value && currentEngineIdRef.value === LOCAL_ENGINE_ID,
)

const currentEngine = computed<SearchEngineItem>(() => {
  if (currentEngineIdRef.value !== LOCAL_ENGINE_ID) {
    const matched = findWebEngineById(currentEngineIdRef.value)
    if (matched)
      return matched
  }
  const last = findWebEngineById(lastWebEngineIdRef.value)
  if (last)
    return last
  const fallbackId = detectDefaultEngineId()
  return findWebEngineById(fallbackId) || BUILTIN_SEARCH_ENGINES[0]
})

const currentEngineId = computed<string>(() => currentEngineIdRef.value)
const newWindowOpen = computed<boolean>(() => newWindowOpenRef.value)
const includeLocalSuggestions = computed<boolean>(() => includeLocalSuggestionsRef.value)
const customEngines = computed<DeskModule.SearchBox.SearchEngine[]>(() => customEnginesRef.value)

function persistLocal() {
  hasLocalSavedPref = true
  writeLocalPref({
    currentEngineId: currentEngineIdRef.value,
    newWindowOpen: newWindowOpenRef.value,
    includeLocalSuggestions: includeLocalSuggestionsRef.value,
    customEngines: customEnginesRef.value,
  })
}

async function persistCloudIfLoggedIn(throwOnError = false): Promise<boolean> {
  try {
    const authStore = useAuthStore()
    if (authStore.visitMode !== VisitMode.VISIT_MODE_LOGIN)
      return true
    const moduleConfig = useModuleConfig()
    const activeWeb = currentEngine.value
    const payload: CloudSearchConfig = {
      currentEngineId: currentEngineIdRef.value,
      currentSearchEngine: {
        key: activeWeb.id,
        title: activeWeb.title,
        url: activeWeb.url,
        iconSrc: activeWeb.iconSrc,
      },
      searchEngineList: customEnginesRef.value,
      newWindowOpen: newWindowOpenRef.value,
      includeLocalSuggestions: includeLocalSuggestionsRef.value,
    }
    const res = await moduleConfig.saveToCloud(CLOUD_MODULE_NAME, payload)
    if (res && typeof res.code === 'number' && res.code !== 0)
      throw res
    return true
  }
  catch (error) {
    if (throwOnError)
      throw error
    return false
  }
}

const LOCAL_NET_TLDS = new Set(['local', 'lan', 'internal', 'home', 'arpa'])

export function resolveDirectUrl(raw: string): string | null {
  const trimmed = (raw || '').trim()
  if (!trimmed || /\s/.test(trimmed))
    return null

  // 显式 http(s) 协议校验（含端口范围与 new URL 校验）
  if (/^https?:\/\//i.test(trimmed)) {
    const explicitPortMatch = trimmed.match(/^https?:\/\/[^/?#]+:(\d+)(?:$|[/?#])/i)
    if (explicitPortMatch && !isValidPortStr(explicitPortMatch[1]))
      return null
    return validateFinalHttpUrl(trimmed)
  }

  // 豁免带端口的 localhost / IPv4 / 裸域名（如 nas.lan:5000、sub.example.co.uk:8080），拒绝其它 scheme（javascript: / data: / mailto: 等）
  const isHostWithPort = /^(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,24}):\d{1,5}(?:$|[/?#])/i.test(trimmed)
  if (!isHostWithPort && /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed))
    return null

  // localhost(:port)(/path)
  const localhostMatch = trimmed.match(/^localhost(?::(\d{1,5}))?(?:[/?#][^\s]*)?$/i)
  if (localhostMatch) {
    if (!isValidPortStr(localhostMatch[1]))
      return null
    return validateFinalHttpUrl(`http://${trimmed}`)
  }

  // IPv4(:port)(/path)
  const ipv4Match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?(?:[/?#][^\s]*)?$/)
  if (ipv4Match) {
    const octets = [ipv4Match[1], ipv4Match[2], ipv4Match[3], ipv4Match[4]].map(Number)
    if (!octets.every(n => n >= 0 && n <= 255) || !isValidPortStr(ipv4Match[5]))
      return null
    return validateFinalHttpUrl(`http://${trimmed}`)
  }

  // 裸域名，如 github.com / docs.docker.com/engine / nas.lan:5000 / sub.example.co.uk:8080
  const domainMatch = trimmed.match(/^((?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+([a-zA-Z]{2,24}))(?::(\d{1,5}))?([/?#][^\s]*)?$/)
  if (!domainMatch)
    return null

  const tld = domainMatch[2].toLowerCase()
  const portStr = domainMatch[3]
  if (!isValidPortStr(portStr))
    return null

  const hasPortOrPath = Boolean(portStr || domainMatch[4])

  // 避免把类似 vue.js / main.py / index.vue 这类代码搜索词误判为网址
  if (!hasPortOrPath && CODE_FILE_EXTENSIONS.has(tld))
    return null

  if (COMMON_TLDS.has(tld) || hasPortOrPath) {
    const scheme = (LOCAL_NET_TLDS.has(tld) && portStr !== '443') ? 'http' : 'https'
    return validateFinalHttpUrl(`${scheme}://${trimmed}`)
  }

  return null
}

export function buildSearchUrl(templateUrl: string, query: string): string {
  const encoded = encodeURIComponent(query)
  if (templateUrl.includes('%s'))
    return templateUrl.replace(/%s/g, encoded)
  return `${templateUrl}${encoded}`
}

export function openUrlByPreference(url: string, openInNewTab?: boolean): boolean {
  if (!isSafeHttpUrl(url))
    return false
  const useNewTab = openInNewTab ?? newWindowOpenRef.value
  if (useNewTab) {
    window.open(url, '_blank', 'noopener,noreferrer')
    return true
  }
  if (window.self !== window.top && window.parent) {
    try {
      window.parent.location.href = url
    }
    catch {
      window.location.href = url
    }
  }
  else {
    window.location.href = url
  }
  return true
}

export function openDirectUrl(url: string, openInNewTab?: boolean): boolean {
  if (!url || !isSafeHttpUrl(url))
    return false
  return openUrlByPreference(url, openInNewTab)
}

export function openWebSearch(query: string, engine?: SearchEngineItem): boolean {
  const trimmed = (query || '').trim()
  if (!trimmed)
    return false

  // 未显式指定搜索引擎时，自动检测是否可直接访问该网址
  if (!engine) {
    const direct = resolveDirectUrl(trimmed)
    if (direct)
      return openUrlByPreference(direct)
  }

  const target = engine || currentEngine.value
  const searchUrl = buildSearchUrl(target.url, trimmed)
  return openUrlByPreference(searchUrl)
}

export function matchShortcutPrefix(raw: string): ShortcutMatchResult | null {
  if (!raw)
    return null
  const match = raw.match(/^([a-zA-Z]{1,6})\s(.*)$/)
  if (!match)
    return null
  const prefix = match[1].toLowerCase()
  const stripped = match[2]

  const matched = allWebEngines.value.find(e => e.shortcut && e.shortcut.toLowerCase() === prefix)
  if (!matched)
    return null

  return {
    engine: matched,
    engineId: matched.id,
    stripped,
  }
}

export function selectEngine(id: string) {
  const allowLocal = id === LOCAL_ENGINE_ID && includeLocalSuggestionsRef.value
  const valid = allowLocal || Boolean(findWebEngineById(id))
  const nextId = valid ? id : detectDefaultEngineId()
  currentEngineIdRef.value = nextId
  if (nextId !== LOCAL_ENGINE_ID)
    lastWebEngineIdRef.value = nextId
  persistLocal()
  persistCloudIfLoggedIn(false)
}

export function cycleEngine(reverse = false): { id: string; title: string; isLocal: boolean } {
  const sequence = includeLocalSuggestionsRef.value
    ? [...allWebEngines.value.map(e => e.id), LOCAL_ENGINE_ID]
    : allWebEngines.value.map(e => e.id)
  const currentIdx = sequence.indexOf(currentEngineIdRef.value)
  const len = sequence.length
  const nextIdx = currentIdx === -1
    ? 0
    : reverse
      ? (currentIdx - 1 + len) % len
      : (currentIdx + 1) % len
  const nextId = sequence[nextIdx]
  selectEngine(nextId)
  if (nextId === LOCAL_ENGINE_ID)
    return { id: LOCAL_ENGINE_ID, title: '站内筛选', isLocal: true }
  const eng = findWebEngineById(nextId) || currentEngine.value
  return { id: eng.id, title: eng.shortTitle || eng.title, isLocal: false }
}

export function setNewWindowOpen(val: boolean) {
  newWindowOpenRef.value = Boolean(val)
  persistLocal()
  persistCloudIfLoggedIn(false)
}

export function setIncludeLocalSuggestions(val: boolean) {
  const next = Boolean(val)
  includeLocalSuggestionsRef.value = next
  if (!next && currentEngineIdRef.value === LOCAL_ENGINE_ID) {
    const fallbackId = findWebEngineById(lastWebEngineIdRef.value)?.id || detectDefaultEngineId()
    currentEngineIdRef.value = fallbackId
    lastWebEngineIdRef.value = fallbackId
  }
  persistLocal()
  persistCloudIfLoggedIn(false)
}

export async function saveCustomEngines(list: DeskModule.SearchBox.SearchEngine[]): Promise<boolean> {
  const prevCustom = customEnginesRef.value.map(item => ({ ...item }))
  const prevEngineId = currentEngineIdRef.value
  const prevLastWebId = lastWebEngineIdRef.value

  const { engines: sanitized, idRedirectMap } = sanitizeCustomEngineListWithMap(list)
  customEnginesRef.value = sanitized

  // 若当前选中的自定义引擎被去重或删除，自动映射为对应内置/保留引擎或平滑回退到默认互联网引擎
  if (currentEngineIdRef.value !== LOCAL_ENGINE_ID) {
    const resolvedId = resolveMappedWebEngineId(currentEngineIdRef.value, idRedirectMap) || detectDefaultEngineId()
    currentEngineIdRef.value = resolvedId
    lastWebEngineIdRef.value = resolvedId
  }
  else {
    const resolvedLast = resolveMappedWebEngineId(lastWebEngineIdRef.value, idRedirectMap)
    if (resolvedLast)
      lastWebEngineIdRef.value = resolvedLast
  }

  try {
    await persistCloudIfLoggedIn(true)
    persistLocal()
    return true
  }
  catch (error) {
    // 云端保存失败时回滚本地状态并抛出，避免假成功
    customEnginesRef.value = prevCustom
    currentEngineIdRef.value = prevEngineId
    lastWebEngineIdRef.value = prevLastWebId
    throw error
  }
}

export async function loadCloudSearchConfig(force = false): Promise<void> {
  if (cloudLoaded && !force)
    return
  if (cloudLoadPromise && !force)
    return cloudLoadPromise

  cloudLoadPromise = (async () => {
    try {
      const moduleConfig = useModuleConfig()
      const res = await moduleConfig.getValueByNameFromCloud<CloudSearchConfig>(CLOUD_MODULE_NAME)
      if (!res || res.code !== 0)
        return

      // 仅在服务端明确返回 code === 0 时标记已加载，失败允许后续重试
      cloudLoaded = true
      if (!res.data)
        return

      const cloud = res.data
      const { engines: cloudCustom, idRedirectMap } = sanitizeCustomEngineListWithMap(cloud.searchEngineList)

      // 始终同步云端自定义引擎（访客也可使用站长配置的自定义引擎）
      if (Array.isArray(cloud.searchEngineList))
        customEnginesRef.value = cloudCustom

      // 若用户尚未在本地主动切换/保存过偏好，则继承云端的首选引擎、打开方式与本地联想开关
      if (!hasLocalSavedPref) {
        if (typeof cloud.newWindowOpen === 'boolean')
          newWindowOpenRef.value = cloud.newWindowOpen
        if (typeof cloud.includeLocalSuggestions === 'boolean')
          includeLocalSuggestionsRef.value = cloud.includeLocalSuggestions

        const rawCloudEngineId = (cloud.currentEngineId || cloud.currentSearchEngine?.key || '').trim()
        if (rawCloudEngineId === LOCAL_ENGINE_ID) {
          if (includeLocalSuggestionsRef.value) {
            currentEngineIdRef.value = LOCAL_ENGINE_ID
          }
          else {
            const fallbackId = detectDefaultEngineId()
            currentEngineIdRef.value = fallbackId
            lastWebEngineIdRef.value = fallbackId
          }
        }
        else {
          const resolvedCloudId = resolveMappedWebEngineId(
            rawCloudEngineId,
            idRedirectMap,
            cloud.currentSearchEngine,
          )
          if (resolvedCloudId) {
            currentEngineIdRef.value = resolvedCloudId
            lastWebEngineIdRef.value = resolvedCloudId
          }
        }
      }
      else if (!includeLocalSuggestionsRef.value && currentEngineIdRef.value === LOCAL_ENGINE_ID) {
        const fallbackId = resolveMappedWebEngineId(lastWebEngineIdRef.value, idRedirectMap) || detectDefaultEngineId()
        currentEngineIdRef.value = fallbackId
        lastWebEngineIdRef.value = fallbackId
      }
      else if (currentEngineIdRef.value !== LOCAL_ENGINE_ID) {
        const resolvedId = resolveMappedWebEngineId(currentEngineIdRef.value, idRedirectMap) || detectDefaultEngineId()
        currentEngineIdRef.value = resolvedId
        lastWebEngineIdRef.value = resolvedId
      }
      else {
        const resolvedLast = resolveMappedWebEngineId(lastWebEngineIdRef.value, idRedirectMap)
        if (resolvedLast)
          lastWebEngineIdRef.value = resolvedLast
      }

      // 保持本地缓存与最新自定义引擎同步
      writeLocalPref({
        currentEngineId: currentEngineIdRef.value,
        newWindowOpen: newWindowOpenRef.value,
        includeLocalSuggestions: includeLocalSuggestionsRef.value,
        customEngines: customEnginesRef.value,
      })
    }
    catch {
      // 网络或访客权限异常时静默使用本地配置，不置 cloudLoaded 以便下次重试
    }
    finally {
      cloudLoadPromise = null
    }
  })()

  return cloudLoadPromise
}

export { includeLocalSuggestions }

export function useSearchEngines() {
  return {
    LOCAL_ENGINE_ID,
    BUILTIN_SEARCH_ENGINES,
    allWebEngines,
    currentEngine,
    currentEngineId,
    isLocalOnlyMode,
    newWindowOpen,
    includeLocalSuggestions,
    customEngines,
    selectEngine,
    cycleEngine,
    setNewWindowOpen,
    setIncludeLocalSuggestions,
    saveCustomEngines,
    loadCloudSearchConfig,
    openWebSearch,
    openDirectUrl,
    resolveDirectUrl,
    buildSearchUrl,
    matchShortcutPrefix,
    normalizeEngineUrlKey,
    isSafeHttpUrl,
    isSafeIconSrc,
  }
}

<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import { NBackTop, NTooltip, useDialog, useMessage } from 'naive-ui'
import type { CSSProperties } from 'vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AppStarter, EditItem, ItemCards } from './components'
import { getItemUrl } from './components/ItemCards/common'
import { AccountSwitcher, BentoCockpit, Clock, CommandSearch, FloatingDock, HeroSearch, ProbeMonitor, ServiceHealth, SystemMonitor } from '@/components/deskModule'
import { BookmarkImporter, Loading, SvgIcon, ThemeQuickPicker } from '@/components/common'
import { deletes, getListByGroupId } from '@/api/panel/itemIcon'
import { getList as getGroupList } from '@/api/panel/itemIconGroup'
import type { ProbeNodesResponse } from '@/api/probe'
import type { ServiceMonitorListResp, ServiceMonitorView } from '@/api/serviceMonitor'
import { apiRespErrMsg, setTitle, updateLocalUserInfo } from '@/utils/cmn'
import { useTriggerUpdateItemData } from '@/hooks/useTriggerUpdateItemData'
import { useCardHealth } from '@/hooks/useCardHealth'
import { useFreeIconDrag } from '@/hooks/useFreeIconDrag'
import { useGroupTrayLayout } from '@/hooks/useGroupTrayLayout'
import { getSiteStting } from '@/api/openness'
import { defaultSetting } from '@/store/modules/app/helper'
import { getBackdropPresetMeta } from '@/utils/themes'

import { useAccountManagerStore, useAppStore, useAuthStore, usePanelState } from '@/store'
import { PanelCardType, PanelPanelConfigStyleEnum, PanelStateNetworkModeEnum } from '@/enums'
import { VisitMode } from '@/enums/auth'
import { t } from '@/locales'

interface ItemGroup extends Panel.ItemGroupCardCacheData {}

interface DisplayedBackdrop {
  key: string
  style: CSSProperties
}

interface BackdropDescriptor extends DisplayedBackdrop {
  preloadUrl: string
}

const DRAG_GROUP_CONFIG = { name: 'panel-icons', pull: true, put: true }

const { locale } = useI18n({ useScope: 'global' })
const isEn = computed(() => String(locale.value || '').toLowerCase().startsWith('en'))

const uiText = computed(() => isEn.value
  ? {
      jumpTelemetry: 'Jump to VPS & Service Monitor',
      refreshHealth: 'Refresh card health status',
      importBookmarks: 'Import',
      importBookmarksTip: 'Import bookmarks from Chrome / Edge HTML',
      spotlightSearch: 'Command Search (⌘K)',
      appearance: 'Appearance & Wallpapers',
      appCenter: 'App Center & Settings',
      telemetryFallback: 'Service & VPS Monitor',
      serviceLabel: 'Services',
    }
  : {
      jumpTelemetry: '直达 VPS 探针与服务监控',
      refreshHealth: '刷新卡片健康状态',
      importBookmarks: '导入书签',
      importBookmarksTip: '从 Chrome / Edge HTML 导入书签',
      spotlightSearch: '全局命令搜索 (⌘K)',
      appearance: '主题与工作台外观',
      appCenter: '应用中心与系统设置',
      telemetryFallback: '服务与 VPS 探针监控',
      serviceLabel: '服务',
    })

const ms = useMessage()
const dialog = useDialog()
const panelState = usePanelState()
const appStore = useAppStore()
const authStore = useAuthStore()
const accountManagerStore = useAccountManagerStore()
const triggerUpdateItemDatas = useTriggerUpdateItemData()
const cardHealth = useCardHealth()

const scrollContainerRef = ref<HTMLElement | undefined>(undefined)
const navPillsWrapRef = ref<HTMLElement | null>(null)
const isNavScrolled = ref(false)
const navThumbReady = ref(false)
const navThumbStyle = ref<CSSProperties>({
  opacity: '0',
  transform: 'translate3d(0px, 0, 0)',
  width: '0px',
})

const editItemInfoShow = ref<boolean>(false)
const editItemInfoData = ref<Panel.ItemInfo | null>(null)
const itemCardsLoading = ref(false)

const currentAddItenIconGroupId = ref<number | undefined>()
const settingModalShow = ref(false)
const commandSearchShow = ref(false)
const commandSearchInitialKeyword = ref('')
const bookmarkImportShow = ref(false)
const themePickerShow = ref(false)

const activeGroupFilter = ref<number | 'ALL'>('ALL')
const inlineSearchKeyword = ref('')

const items = ref<ItemGroup[]>([])
const filterItems = ref<ItemGroup[]>([])

const probeSummary = ref<ProbeNodesResponse['summary'] | null>(null)
const serviceSummary = ref<ServiceMonitorListResp['summary'] | null>(null)
const serviceItems = ref<ServiceMonitorView[]>([])

let hasRunFooterJS = false

function handleOpenCommandSearch(initialKw = '') {
  commandSearchInitialKeyword.value = initialKw
  commandSearchShow.value = true
}

watch(commandSearchShow, (open) => {
  if (!open)
    commandSearchInitialKeyword.value = ''
})

const activeBackdropMeta = computed(() => {
  return getBackdropPresetMeta(panelState.panelConfig.backdropPreset || 'bondhus-lake')
})

const isPhotoBackdrop = computed(() => {
  return activeBackdropMeta.value.kind === 'photo' || activeBackdropMeta.value.kind === 'custom'
})

const targetBackdropDescriptor = computed<BackdropDescriptor>((): BackdropDescriptor => {
  const meta = activeBackdropMeta.value
  if (meta.kind === 'custom' && panelState.panelConfig.backgroundImageSrc) {
    const src = panelState.panelConfig.backgroundImageSrc
    return {
      key: `custom:${src}`,
      preloadUrl: src,
      style: {
        backgroundImage: `url("${src.replace(/"/g, '\\"')}")`,
        backgroundRepeat: 'no-repeat',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      },
    }
  }
  if (meta.kind === 'photo' && meta.imageSrc) {
    const src = meta.imageSrc
    return {
      key: `photo:${meta.id}:${src}`,
      preloadUrl: src,
      style: {
        backgroundImage: `url("${src.replace(/"/g, '\\"')}")`,
        backgroundRepeat: 'no-repeat',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      },
    }
  }
  return {
    key: `gradient:${meta.id}`,
    preloadUrl: '',
    style: {
      background: meta.css || '',
    },
  }
})

const displayedBackdrop = ref<DisplayedBackdrop>({
  key: targetBackdropDescriptor.value.key,
  style: targetBackdropDescriptor.value.style,
})

let backdropLoadToken = 0

watch(targetBackdropDescriptor, (next) => {
  const token = ++backdropLoadToken
  if (!next.preloadUrl || typeof Image === 'undefined') {
    displayedBackdrop.value = { key: next.key, style: next.style }
    return
  }

  const img = new Image()
  const commit = () => {
    img.onload = null
    img.onerror = null
    if (token !== backdropLoadToken)
      return
    displayedBackdrop.value = { key: next.key, style: next.style }
  }
  img.onload = commit
  img.onerror = commit
  img.src = next.preloadUrl
  if (img.complete)
    commit()
}, { immediate: true })

const coverFilterStyle = computed(() => {
  if (!isPhotoBackdrop.value)
    return {}
  const blur = panelState.panelConfig.backgroundBlur ?? 0
  return {
    filter: blur > 0 ? `blur(${blur}px)` : 'none',
  }
})

const photoMaskAlpha = computed(() => {
  const meta = activeBackdropMeta.value
  if (panelState.panelConfig.backgroundMaskNumber !== undefined)
    return panelState.panelConfig.backgroundMaskNumber
  return meta.defaultMask ?? 0.08
})

const glassBlurStyle = computed(() => ({}))

const cardDensity = computed(() => panelState.panelConfig.cardDensity || 'icon')
const useGroupGlassTray = computed(() => panelState.panelConfig.groupTrayGlass !== false)
const useSmartSideBySide = computed(() => panelState.panelConfig.smartSideBySide !== false && activeGroupFilter.value === 'ALL')
const showBentoCockpit = computed(() => {
  return panelState.panelConfig.bentoCockpitShow !== false
    && activeGroupFilter.value === 'ALL'
    && !inlineSearchKeyword.value.trim()
    && (panelState.panelConfig.probeWidgetShow !== false || panelState.panelConfig.serviceHealthWidgetShow !== false)
})

function resolveGroupCardStyle(_group: ItemGroup): PanelPanelConfigStyleEnum {
  if (cardDensity.value === 'icon')
    return PanelPanelConfigStyleEnum.icon
  return PanelPanelConfigStyleEnum.info
}

const infoGridClass = computed(() => {
  if (cardDensity.value === 'comfortable')
    return 'icon-info-box is-comfortable'
  if (cardDensity.value === 'dense')
    return 'icon-info-box is-dense'
  return 'icon-info-box is-compact'
})

const visibleGroups = computed<ItemGroup[]>(() => {
  const baseList = filterItems.value || []
  if (activeGroupFilter.value === 'ALL')
    return baseList
  return baseList.filter(g => g.id === activeGroupFilter.value)
})

function assignBalancedRowSpans(list: ItemGroup[], spans: string[], startIndex: number) {
  let i = startIndex
  while (i < list.length) {
    const cntA = list[i]?.items?.length || 0
    // 若当前分组为行尾孤立分组或条目数超过 14，则整行撑满 24 列，消灭残缺空白洞
    if (i === list.length - 1 || cntA > 14) {
      spans[i] = 'is-col-24'
      i += 1
      continue
    }
    const cntB = list[i + 1]?.items?.length || 0
    if (cntB > 14) {
      spans[i] = 'is-col-24'
      i += 1
      continue
    }
    if (cntA <= 10 && cntB > 10) {
      spans[i] = 'is-col-10'
      spans[i + 1] = 'is-col-14'
    }
    else if (cntA > 10 && cntB <= 10) {
      spans[i] = 'is-col-14'
      spans[i + 1] = 'is-col-10'
    }
    else {
      spans[i] = 'is-col-12'
      spans[i + 1] = 'is-col-12'
    }
    i += 2
  }
}

const bentoPlan = computed(() => {
  const list = visibleGroups.value
  const spans: string[] = list.map(() => 'is-col-24')
  let cockpitAfterIndex = -99
  let cockpitSpan = 'is-col-8'

  if (!useSmartSideBySide.value) {
    if (showBentoCockpit.value) {
      cockpitAfterIndex = -1
      cockpitSpan = 'is-col-24'
    }
    return { spans, cockpitAfterIndex, cockpitSpan }
  }

  const c0 = list[0]?.items?.length || 0
  const c1 = list[1]?.items?.length || 0

  if (showBentoCockpit.value && list.length >= 2 && c0 <= 14 && c1 <= 14) {
    if (c0 <= 10 && c1 > 10) {
      spans[0] = 'is-col-7'
      spans[1] = 'is-col-9'
      cockpitSpan = 'is-col-8'
    }
    else if (c1 <= 10 && c0 > 10) {
      spans[0] = 'is-col-9'
      spans[1] = 'is-col-7'
      cockpitSpan = 'is-col-8'
    }
    else {
      spans[0] = 'is-col-8'
      spans[1] = 'is-col-8'
      cockpitSpan = 'is-col-8'
    }
    cockpitAfterIndex = 1
    assignBalancedRowSpans(list, spans, 2)
    return { spans, cockpitAfterIndex, cockpitSpan }
  }

  if (showBentoCockpit.value && list.length >= 1 && c0 <= 14) {
    spans[0] = 'is-col-15'
    cockpitAfterIndex = 0
    cockpitSpan = 'is-col-9'
    assignBalancedRowSpans(list, spans, 1)
    return { spans, cockpitAfterIndex, cockpitSpan }
  }

  assignBalancedRowSpans(list, spans, 0)
  if (showBentoCockpit.value) {
    cockpitAfterIndex = -1
    cockpitSpan = 'is-col-24'
  }
  return { spans, cockpitAfterIndex, cockpitSpan }
})

const bentoSpanMap = computed<Record<number, string>>(() => {
  const map: Record<number, string> = {}
  const list = visibleGroups.value
  const spans = bentoPlan.value.spans
  for (let i = 0; i < list.length; i++) {
    const gid = list[i]?.id
    if (typeof gid === 'number' && gid > 0)
      map[gid] = spans[i] || 'is-col-24'
  }
  return map
})

// 桥接托盘拖拽/缩放忙碌态，打破图标拖拽与托盘布局之间的声明循环依赖
const trayBusyRef = ref(false)

const canFreeDrag = computed(() =>
  authStore.visitMode === VisitMode.VISIT_MODE_LOGIN
  && Boolean(authStore.token)
  && !inlineSearchKeyword.value.trim()
  && !itemCardsLoading.value
  && !trayBusyRef.value,
)

const {
  isDragging,
  activeDropGroupId,
  pressingItemId,
  dragChosenItemId,
  effectiveBentoPlan,
  handleCardPointerDown,
  handleCardClickCapture,
  handleCardContextMenuCapture,
  handleNavPillPointerEnter,
  handleNavPillPointerLeave,
  onDragChoose,
  onDragUnchoose,
  onDragStart,
  onDragMove,
  onDragEnd,
} = useFreeIconDrag({
  items,
  filterItems,
  canFreeDrag,
  bentoPlan: bentoSpanMap,
  activeGroupFilter,
  onApplyFilter: applyFilter,
  onReload: getList,
  onCacheSync: (nextItems) => {
    if (appStore.siteSetting.isDisableItemCardCache === false)
      panelState.setItemGroupCacheData(nextItems)
  },
  onNotify: (type, msg) => {
    if (type === 'success')
      ms.success(msg)
    else if (type === 'error')
      ms.error(msg)
    else
      ms.info(msg)
  },
  getMessages: () => ({
    moved: t('panelHome.iconMoved'),
    saved: t('panelHome.sortSaved'),
    failed: t('common.saveFail'),
  }),
})

const canEditTray = computed(() =>
  authStore.visitMode === VisitMode.VISIT_MODE_LOGIN
  && Boolean(authStore.token)
  && !inlineSearchKeyword.value.trim()
  && !itemCardsLoading.value
  && !isDragging.value,
)

const canReorderTray = computed(() =>
  canEditTray.value
  && activeGroupFilter.value === 'ALL'
  && visibleGroups.value.length > 1,
)

const {
  isTrayDragging,
  draggingTrayGroupId,
  dropTargetTrayGroupId,
  isTrayResizing,
  resizingTrayGroupId,
  resizeHudText,
  hasCustomTraySize,
  getTrayCustomStyle,
  handleTrayHeaderPointerDown,
  handleTrayResizePointerDown,
  resetTraySize,
} = useGroupTrayLayout({
  items,
  canEditTray,
  canReorderTray,
  onApplyFilter: applyFilter,
  onReload: getList,
  onCacheSync: (nextItems) => {
    if (appStore.siteSetting.isDisableItemCardCache === false)
      panelState.setItemGroupCacheData(nextItems)
  },
  onNotify: (type, msg) => {
    if (type === 'success')
      ms.success(msg)
    else if (type === 'error')
      ms.error(msg)
    else
      ms.info(msg)
  },
  getMessages: () => ({
    reordered: t('panelHome.trayReordered'),
    resizeSaved: t('panelHome.traySizeSaved'),
    resizeReset: t('panelHome.traySizeReset'),
    saveFailed: t('panelHome.traySaveFailed'),
  }),
})

function getCustomTrayColSpan(groupId?: number): number | undefined {
  const style = getTrayCustomStyle(groupId) as Record<string, unknown>
  const raw = style['--tray-col-span']
  if (raw === undefined || raw === null || raw === '')
    return undefined
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : undefined
}

function hasCustomTrayColSpan(groupId?: number): boolean {
  return getCustomTrayColSpan(groupId) !== undefined
}

function isWideIconWall(itemGroup: ItemGroup, index: number): boolean {
  const customSpan = getCustomTrayColSpan(itemGroup.id)
  if (customSpan !== undefined)
    return customSpan >= 20
  return resolveGroupSpan(itemGroup, index) === 'is-col-24'
}

watch([isTrayDragging, isTrayResizing], ([dragging, resizing]) => {
  trayBusyRef.value = dragging || resizing
}, { immediate: true })

// rAF-throttled pointer sheen with cached bounding rects
let trayRectCache = new WeakMap<HTMLElement, DOMRect>()
let sheenRafId: number | null = null
let pendingSheenTarget: HTMLElement | null = null
let pendingSheenX = 0
let pendingSheenY = 0

// Freeze BentoCockpit placement while dragging icons or dragging/resizing trays so layout never jumps mid-interaction
const frozenCockpit = ref<{ cockpitAfterIndex: number; cockpitSpan: string } | null>(null)
let cockpitUnfreezeTimer: ReturnType<typeof setTimeout> | null = null

const isLayoutInteracting = computed(() =>
  isDragging.value || isTrayDragging.value || isTrayResizing.value,
)

watch(isLayoutInteracting, (interacting) => {
  if (cockpitUnfreezeTimer !== null) {
    clearTimeout(cockpitUnfreezeTimer)
    cockpitUnfreezeTimer = null
  }
  if (interacting) {
    if (!frozenCockpit.value) {
      frozenCockpit.value = {
        cockpitAfterIndex: bentoPlan.value.cockpitAfterIndex,
        cockpitSpan: bentoPlan.value.cockpitSpan,
      }
    }
  }
  else {
    trayRectCache = new WeakMap<HTMLElement, DOMRect>()
    cockpitUnfreezeTimer = setTimeout(() => {
      frozenCockpit.value = null
      cockpitUnfreezeTimer = null
    }, 180)
  }
})

const effectiveCockpitAfterIndex = computed(() =>
  frozenCockpit.value ? frozenCockpit.value.cockpitAfterIndex : bentoPlan.value.cockpitAfterIndex,
)

const effectiveCockpitSpan = computed(() =>
  frozenCockpit.value ? frozenCockpit.value.cockpitSpan : bentoPlan.value.cockpitSpan,
)

function resolveGroupSpan(itemGroup: ItemGroup, index: number): string {
  if (typeof itemGroup.id === 'number' && effectiveBentoPlan.value[itemGroup.id])
    return effectiveBentoPlan.value[itemGroup.id]
  return bentoPlan.value.spans[index] || 'is-col-24'
}

const allCardItems = computed<Panel.ItemInfo[]>(() => {
  return (items.value || []).flatMap(g => g.items || [])
})

const dockOnlineSummary = computed(() => {
  const parts: string[] = []
  if (probeSummary.value && (probeSummary.value.totalNodes ?? 0) > 0)
    parts.push(`VPS ${probeSummary.value.onlineNodes ?? 0}/${probeSummary.value.totalNodes ?? 0}`)
  if (serviceSummary.value && (serviceSummary.value.total ?? 0) > 0)
    parts.push(`${uiText.value.serviceLabel} ${serviceSummary.value.up ?? 0}/${serviceSummary.value.total ?? 0}`)
  return parts.join(' · ') || uiText.value.telemetryFallback
})

const totalCardCount = computed(() => {
  return (items.value || []).reduce((sum, g) => sum + (g.items?.length || 0), 0)
})

function onTrayPointerEnter(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement | null
  if (el)
    trayRectCache.set(el, el.getBoundingClientRect())
}

function onTrayPointerMove(e: PointerEvent) {
  if (isDragging.value || isTrayDragging.value || isTrayResizing.value)
    return
  const el = e.currentTarget as HTMLElement | null
  if (!el)
    return
  const rect = trayRectCache.get(el) || el.getBoundingClientRect()
  trayRectCache.set(el, rect)
  pendingSheenTarget = el
  pendingSheenX = Math.round(e.clientX - rect.left)
  pendingSheenY = Math.round(e.clientY - rect.top)
  if (sheenRafId === null) {
    sheenRafId = requestAnimationFrame(() => {
      sheenRafId = null
      if (!pendingSheenTarget)
        return
      pendingSheenTarget.style.setProperty('--sp-mx', `${pendingSheenX}px`)
      pendingSheenTarget.style.setProperty('--sp-my', `${pendingSheenY}px`)
      pendingSheenTarget.style.setProperty('--sp-sheen', '1')
    })
  }
}

function onTrayPointerLeave(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement | null
  if (el) {
    trayRectCache.delete(el)
    el.style.setProperty('--sp-sheen', '0')
    if (pendingSheenTarget === el)
      pendingSheenTarget = null
  }
}

// Sliding pill indicator for Sticky Group Nav Island
let navResizeObserver: ResizeObserver | null = null

function updateNavThumb() {
  const wrap = navPillsWrapRef.value
  if (!wrap)
    return
  const activeBtn = wrap.querySelector<HTMLElement>('.nav-pill.is-active')
  if (!activeBtn || activeBtn.offsetWidth <= 0) {
    navThumbReady.value = false
    navThumbStyle.value = { opacity: '0', transform: 'translate3d(0px, 0, 0)', width: '0px' }
    return
  }
  navThumbReady.value = true
  navThumbStyle.value = {
    opacity: '1',
    transform: `translate3d(${activeBtn.offsetLeft}px, 0, 0)`,
    width: `${activeBtn.offsetWidth}px`,
  }
}

watch(
  [activeGroupFilter, () => items.value.length, totalCardCount, locale],
  () => {
    nextTick(() => {
      updateNavThumb()
    })
  },
  { flush: 'post' },
)

watch(navPillsWrapRef, (el, prevEl) => {
  if (prevEl && navResizeObserver)
    navResizeObserver.unobserve(prevEl)
  if (el) {
    if (typeof ResizeObserver !== 'undefined') {
      if (!navResizeObserver) {
        navResizeObserver = new ResizeObserver(() => {
          updateNavThumb()
        })
      }
      navResizeObserver.observe(el)
    }
    nextTick(() => {
      updateNavThumb()
    })
  }
})

function handleMainScroll() {
  const el = scrollContainerRef.value
  isNavScrolled.value = Boolean(el && el.scrollTop > 24)
  trayRectCache = new WeakMap<HTMLElement, DOMRect>()
}

async function getGlobalConfig() {
  try {
    const { data } = await getSiteStting<GlobalSetting.SiteSetting>()
    const dcfg = defaultSetting().siteSetting
    if (data.title === '')
      data.title = dcfg.title
    if (data.loginBackgroundUrl === '')
      data.loginBackgroundUrl = dcfg.loginBackgroundUrl

    appStore.setSiteSetting(data)
  }
  catch (error) {
    apiRespErrMsg(error)
  }
}

let listRequestSeq = 0

async function getList() {
  const seq = ++listRequestSeq
  const hasExistingItems = items.value.length > 0
  if (!hasExistingItems)
    itemCardsLoading.value = true

  const cachedGroups = (panelState.itemGroupCardCacheData || []).map(g => ({
    ...g,
    items: Array.isArray(g.items) ? g.items : [],
  }))

  if (!hasExistingItems && appStore.siteSetting.isDisableItemCardCache === false && cachedGroups.length > 0) {
    items.value = cachedGroups
    filterItems.value = cachedGroups
    nextTick(() => {
      if (seq === listRequestSeq)
        itemCardsLoading.value = false
    })
  }

  // 备份各分组已有卡片，单组网络异常时回填，防止坏数据覆盖本地有效缓存
  const prevItemsByGroupId = new Map<number, Panel.ItemInfo[]>()
  for (const g of cachedGroups) {
    if (typeof g.id === 'number')
      prevItemsByGroupId.set(g.id, g.items || [])
  }
  for (const g of items.value) {
    if (typeof g.id === 'number' && Array.isArray(g.items) && g.items.length > 0)
      prevItemsByGroupId.set(g.id, g.items)
  }

  try {
    const { data } = await getGroupList<Common.ListResponse<ItemGroup[]>>()
    if (seq !== listRequestSeq)
      return

    const nextGroups: ItemGroup[] = (data?.list || []).map(g => ({
      ...g,
      items: Array.isArray(g.items) ? g.items : [],
    }))

    // 并发拉取所有分组的应用图标到局部 nextGroups，拉齐后再原子提交，彻底消除 Dock 闪灭与角标闪 0
    let anyGroupFailed = false
    const settled = await Promise.allSettled(
      nextGroups.map(async (group) => {
        if (!group.id)
          return
        const res = await getListByGroupId<Common.ListResponse<Panel.ItemInfo[]>>(group.id)
        if (res?.code === 0) {
          group.items = res.data?.list || []
        }
        else {
          throw res
        }
      }),
    )

    if (seq !== listRequestSeq)
      return

    settled.forEach((result, idx) => {
      if (result.status === 'rejected') {
        anyGroupFailed = true
        const group = nextGroups[idx]
        if (group?.id && prevItemsByGroupId.has(group.id))
          group.items = prevItemsByGroupId.get(group.id) || []
        apiRespErrMsg(result.reason)
      }
    })

    if (
      activeGroupFilter.value !== 'ALL'
      && !nextGroups.some(g => g.id === activeGroupFilter.value)
    ) {
      activeGroupFilter.value = 'ALL'
    }

    items.value = nextGroups
    applyFilter()
    cardHealth.syncTargetsFromGroups(items.value, false)

    if (appStore.siteSetting.isDisableItemCardCache === false) {
      if (!anyGroupFailed)
        panelState.setItemGroupCacheData(items.value)
    }
    else if (panelState.itemGroupCardCacheData.length !== 0) {
      panelState.setItemGroupCacheData([])
    }
  }
  catch (error) {
    if (seq === listRequestSeq)
      apiRespErrMsg(error)
  }
  finally {
    if (seq === listRequestSeq) {
      itemCardsLoading.value = false
      nextTick(() => {
        updateNavThumb()
      })
    }
  }
}

function applyFilter() {
  const kw = inlineSearchKeyword.value.trim().toLowerCase()
  if (!kw) {
    filterItems.value = items.value
    return
  }
  const filtered: ItemGroup[] = []
  for (let i = 0; i < items.value.length; i++) {
    const group = items.value[i]
    const groupMatched = group.title?.toLowerCase().includes(kw)
    const matched = groupMatched
      ? (group.items || [])
      : (group.items || []).filter((item: Panel.ItemInfo) => {
          return (
            item.title?.toLowerCase().includes(kw)
            || item.url?.toLowerCase().includes(kw)
            || item.lanUrl?.toLowerCase().includes(kw)
            || item.description?.toLowerCase().includes(kw)
          )
        })
    if (matched.length > 0) {
      filtered.push({
        ...group,
        items: matched,
        hoverStatus: false,
        sortStatus: false,
      })
    }
  }
  filterItems.value = filtered
}

watch(inlineSearchKeyword, () => {
  applyFilter()
})

function handleEditSuccess() {
  getList()
}

function handleChangeNetwork(mode: PanelStateNetworkModeEnum) {
  panelState.setNetworkMode(mode)
  if (mode === PanelStateNetworkModeEnum.lan)
    ms.success(t('panelHome.changeToLanModelSuccess'))
  else
    ms.success(t('panelHome.changeToWanModelSuccess'))
}

function deleteItem(itemInfo: Panel.ItemInfo) {
  dialog.warning({
    title: t('common.warning'),
    content: t('common.deleteConfirmByName', { name: itemInfo.title }),
    positiveText: t('common.confirm'),
    negativeText: t('common.cancel'),
    onPositiveClick: () => {
      deletes([itemInfo.id as number]).then(({ code, msg }) => {
        if (code === 0) {
          ms.success(t('common.deleteSuccess'))
          getList()
        }
        else {
          ms.error(`${t('common.deleteFail')}:${msg}`)
        }
      }).catch((error) => {
        apiRespErrMsg(error)
      })
    },
  })
}

async function handleOpenFromCommandSearch(item: Panel.ItemInfo) {
  const url = await getItemUrl(item, panelState.panelConfig.netModeChangeAutoMaxPingMs)
  if (!url)
    return
  const trimmed = url.trim()
  if (/^(?:javascript|data|vbscript):/i.test(trimmed))
    return
  if (item.openMethod === 1)
    window.location.href = trimmed
  else
    window.open(trimmed, '_blank', 'noopener,noreferrer')
}

function runFooterJSCode() {
  if (hasRunFooterJS)
    return
  const footerElements = document.querySelectorAll('.custom-footer')
  footerElements.forEach((footer) => {
    const scriptElements = footer.querySelectorAll('script')
    scriptElements.forEach((script) => {
      const newScript = document.createElement('script')
      if (script.src) {
        newScript.src = script.src
        newScript.type = script.type
      }
      else {
        newScript.textContent = script.textContent
      }
      document.body.appendChild(newScript)
      if (script.parentNode)
        script.parentNode.removeChild(script)
    })
  })
  hasRunFooterJS = true
}

function handleSetHoverStatus(groupIndex: number, hoverStatus: boolean) {
  const target = visibleGroups.value[groupIndex]
  if (target)
    target.hoverStatus = hoverStatus
}

function handleSetSortStatus(groupIndex: number, sortStatus: boolean) {
  const target = visibleGroups.value[groupIndex]
  if (!target)
    return
  target.sortStatus = sortStatus
}

function toggleEditPanel(item: Panel.ItemInfo | null, groupId?: number) {
  editItemInfoData.value = item || null
  currentAddItenIconGroupId.value = groupId
  editItemInfoShow.value = true
}

function scrollToSection(anchorId: string) {
  const el = document.getElementById(anchorId)
  if (el)
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

onMounted(async () => {
  itemCardsLoading.value = true
  await getGlobalConfig()
  await updateLocalUserInfo()
  getList()

  if (panelState.panelConfig.logoText)
    setTitle(panelState.panelConfig.logoText)

  await panelState.updatePanelConfigByCloud()

  if (panelState.panelConfig.logoText)
    setTitle(panelState.panelConfig.logoText)

  triggerUpdateItemDatas.onTriggered(getList)
  runFooterJSCode()
})

onBeforeUnmount(() => {
  if (sheenRafId !== null) {
    cancelAnimationFrame(sheenRafId)
    sheenRafId = null
  }
  if (cockpitUnfreezeTimer !== null) {
    clearTimeout(cockpitUnfreezeTimer)
    cockpitUnfreezeTimer = null
  }
  if (navResizeObserver) {
    navResizeObserver.disconnect()
    navResizeObserver = null
  }
})
</script>

<template>
  <div class="w-full h-full sun-main sp-root" :style="glassBlurStyle">
    <!-- 氛围背景层：底层主题画布 + 双层 4K 壁纸丝滑淡入淡出 -->
    <div class="cover-base" />
    <Transition name="sp-bg-crossfade">
      <div
        :key="displayedBackdrop.key"
        class="cover wallpaper"
        :style="[displayedBackdrop.style, coverFilterStyle]"
      />
    </Transition>
    <div
      class="mask"
      :style="{
        opacity: isPhotoBackdrop ? 1 : 0,
        backgroundColor: `rgba(8,14,22,${photoMaskAlpha})`,
      }"
    />
    <div class="vignette-mask" />
    <div class="sp-grain-overlay" />

    <!-- 主内容滚动容器 -->
    <div
      ref="scrollContainerRef"
      class="scroll-container sp-scroll absolute inset-0 overflow-auto z-[2]"
      @scroll.passive="handleMainScroll"
    >
      <div
        class="home-inner mx-auto px-4 sm:px-6"
        :style="{
          '--home-pad-top': `calc(${panelState.panelConfig.marginTop ?? 2}% + 26px)`,
          'paddingTop': 'var(--home-pad-top)',
          'paddingBottom': `calc(${panelState.panelConfig.marginBottom ?? 5}% + ${panelState.panelConfig.bottomDockShow !== false ? 92 : 48}px)`,
          'maxWidth': (panelState.panelConfig.maxWidth ?? 1280) + (panelState.panelConfig.maxWidthUnit || 'px'),
        }"
      >
        <!-- Hero 顶区：Apple StandBy 细体时钟 + 全能互联网/站内搜索胶囊 -->
        <header
          v-if="panelState.panelConfig.clockShow || panelState.panelConfig.logoShow || panelState.panelConfig.searchBoxShow !== false"
          class="hero-zone sp-fade-up"
          :style="{ '--sp-stagger': 0 }"
        >
          <div class="hero-identity">
            <div v-if="panelState.panelConfig.clockShow" class="hero-clock">
              <Clock
                :hide-second="!panelState.panelConfig.clockShowSecond"
                :brand-name="panelState.panelConfig.logoShow ? panelState.panelConfig.logoText : undefined"
              />
            </div>
            <div v-else-if="panelState.panelConfig.logoShow" class="hero-brand-only sp-section-title">
              {{ panelState.panelConfig.logoText }}
            </div>
          </div>

          <!-- Apple 液态毛玻璃搜索胶囊（默认纯搜互联网 + 左侧一键切换搜索引擎 + 可选本地应用联想 + ⌘K 无缝传词） -->
          <div v-if="panelState.panelConfig.searchBoxShow !== false" class="hero-search-wrap">
            <HeroSearch
              v-model="inlineSearchKeyword"
              :groups="items"
              @open-item="handleOpenFromCommandSearch"
              @open-command="handleOpenCommandSearch"
            />
          </div>
        </header>

        <!-- visionOS 居中悬浮分组岛（滑动毛玻璃指示胶囊 + 拖拽跨组自动展开） -->
        <nav
          v-if="panelState.panelConfig.groupNavBarShow !== false && items.length > 0"
          class="group-nav-sticky sp-fade-up"
          :style="{ '--sp-stagger': 1 }"
        >
          <div class="group-nav-bar sp-glass-bar" :class="{ 'is-scrolled': isNavScrolled }">
            <div ref="navPillsWrapRef" class="group-nav-pills sp-scroll" :class="{ 'has-thumb': navThumbReady }">
              <span class="nav-active-thumb" :style="navThumbStyle" aria-hidden="true" />
              <button
                class="sp-pill nav-pill"
                :class="{ 'is-active': activeGroupFilter === 'ALL' }"
                @click="activeGroupFilter = 'ALL'"
                @pointerenter="handleNavPillPointerEnter('ALL')"
                @pointerleave="handleNavPillPointerLeave()"
              >
                <span>{{ $t('panelHome.allEntries') }}</span>
                <span class="nav-count sp-mono">{{ totalCardCount }}</span>
              </button>

              <button
                v-for="g in items"
                :key="g.id"
                class="sp-pill nav-pill"
                :class="{ 'is-active': activeGroupFilter === g.id }"
                @click="activeGroupFilter = g.id ?? 'ALL'"
                @pointerenter="g.id && handleNavPillPointerEnter(g.id)"
                @pointerleave="handleNavPillPointerLeave()"
              >
                <span>{{ g.title }}</span>
                <span class="nav-count sp-mono">{{ g.items?.length || 0 }}</span>
              </button>
            </div>

            <!-- 右侧无缝融合的实时集群状态快捷跳转 -->
            <button
              v-if="probeSummary && (probeSummary.totalNodes ?? 0) > 0"
              type="button"
              class="nav-live-chip sp-mono"
              :title="uiText.jumpTelemetry"
              @click="scrollToSection('service-health-anchor')"
            >
              <span
                class="sp-dot"
                :class="(serviceSummary && (serviceSummary.down ?? 0) > 0) ? 'sp-dot-down' : ((probeSummary.onlineNodes ?? 0) === (probeSummary.totalNodes ?? 0) ? 'sp-dot-up' : 'sp-dot-degraded')"
              />
              <span>{{ probeSummary.onlineNodes ?? 0 }}/{{ probeSummary.totalNodes ?? 0 }}</span>
            </button>

            <div v-if="authStore.visitMode === VisitMode.VISIT_MODE_LOGIN" class="group-nav-tools">
              <NTooltip trigger="hover">
                <template #trigger>
                  <button class="nav-tool-btn" @click="cardHealth.refreshAll()">
                    <SvgIcon icon="tabler--refresh" class="w-3.5 h-3.5" :class="{ 'animate-spin': cardHealth.loading.value }" />
                  </button>
                </template>
                {{ uiText.refreshHealth }}
              </NTooltip>

              <NTooltip trigger="hover">
                <template #trigger>
                  <button class="nav-tool-btn" @click="bookmarkImportShow = true">
                    <SvgIcon icon="icon-park-outline:import-and-export" class="w-3.5 h-3.5" />
                    <span class="hidden sm:inline text-xs">{{ uiText.importBookmarks }}</span>
                  </button>
                </template>
                {{ uiText.importBookmarksTip }}
              </NTooltip>
            </div>
          </div>
        </nav>

        <!-- 主体工作台内容区 -->
        <main id="item-card-box" :style="{ marginLeft: `${panelState.panelConfig.marginX ?? 0}px`, marginRight: `${panelState.panelConfig.marginX ?? 0}px` }">
          <!-- 1. 24列精密 Apple Bento 导航工作台 -->
          <div v-show="itemCardsLoading" class="mt-16">
            <Loading />
          </div>

          <div class="groups-bento-grid">
            <BentoCockpit
              v-if="effectiveCockpitAfterIndex === -1"
              class="bento-cockpit-cell sp-fade-up"
              :class="effectiveCockpitSpan"
              :style="{ '--sp-stagger': 2 }"
              :probe-summary="probeSummary"
              :service-summary="serviceSummary"
              :service-items="serviceItems"
              @jump="scrollToSection"
            />

            <template v-for="(itemGroup, itemGroupIndex) in visibleGroups" :key="itemGroup.id || itemGroupIndex">
              <section
                :id="`item-group-${itemGroup.onlyName || itemGroup.id}`"
                :data-tray-group-id="itemGroup.id"
                class="item-list sp-fade-up"
                :style="[{ '--sp-stagger': Math.min(itemGroupIndex + 2, 8) }, getTrayCustomStyle(itemGroup.id)]"
                :class="[
                  `item-group-${itemGroup.onlyName || itemGroup.id} item-group-index-${itemGroupIndex}`,
                  useGroupGlassTray ? 'sp-glass-tray group-tray-box' : 'group-plain-box',
                  resolveGroupSpan(itemGroup, itemGroupIndex),
                  hasCustomTrayColSpan(itemGroup.id) ? 'has-custom-span' : '',
                  itemGroup.sortStatus ? 'sort-active-box' : '',
                  isDragging && activeDropGroupId === itemGroup.id ? 'is-drop-target' : '',
                  draggingTrayGroupId === itemGroup.id ? 'is-tray-dragging' : '',
                  dropTargetTrayGroupId === itemGroup.id ? 'is-tray-drop-target' : '',
                  resizingTrayGroupId === itemGroup.id ? 'is-tray-resizing' : '',
                ]"
                @mouseenter="handleSetHoverStatus(itemGroupIndex, true)"
                @mouseleave="(e) => { handleSetHoverStatus(itemGroupIndex, false); onTrayPointerLeave(e as unknown as PointerEvent) }"
                @pointerenter="onTrayPointerEnter"
                @pointermove="onTrayPointerMove"
              >
                <!-- 分组标题行 -->
                <div
                  class="group-header"
                  :class="{ 'is-tray-draggable': canReorderTray }"
                  @pointerdown="(e) => itemGroup.id && handleTrayHeaderPointerDown(itemGroup.id, e)"
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <span
                      v-if="canReorderTray"
                      class="tray-drag-grip"
                      :title="t('panelHome.trayDragHint')"
                      aria-hidden="true"
                    >
                      <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
                        <circle cx="2.5" cy="2.5" r="1.2" />
                        <circle cx="7.5" cy="2.5" r="1.2" />
                        <circle cx="2.5" cy="7" r="1.2" />
                        <circle cx="7.5" cy="7" r="1.2" />
                        <circle cx="2.5" cy="11.5" r="1.2" />
                        <circle cx="7.5" cy="11.5" r="1.2" />
                      </svg>
                    </span>
                    <h2 class="group-title sp-section-title truncate">
                      {{ itemGroup.title }}
                    </h2>
                    <span class="group-count-badge sp-mono">{{ itemGroup.items?.length || 0 }}</span>
                  </div>

                  <div
                    v-if="authStore.visitMode === VisitMode.VISIT_MODE_LOGIN"
                    class="group-buttons"
                    :class="itemGroup.hoverStatus || itemGroup.sortStatus || resizingTrayGroupId === itemGroup.id ? 'opacity-100' : 'opacity-40 sm:opacity-0'"
                  >
                    <button
                      v-if="canEditTray && hasCustomTraySize(itemGroup.id)"
                      type="button"
                      class="group-op-pill tray-reset-size-btn"
                      :title="t('panelHome.trayResizeHint')"
                      @pointerdown.stop
                      @click.stop="itemGroup.id && resetTraySize(itemGroup.id)"
                    >
                      <svg class="w-3 h-3 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M3.2 6.8A5.2 5.2 0 1 1 4.4 11.4" />
                        <path d="M3 3.4v3.6h3.6" />
                      </svg>
                      <span>{{ $t('panelHome.trayResetSize') }}</span>
                    </button>
                    <button
                      type="button"
                      class="group-op-pill"
                      :title="t('common.add')"
                      @pointerdown.stop
                      @click="toggleEditPanel(null, itemGroup.id)"
                    >
                      <SvgIcon class="w-3.5 h-3.5" icon="typcn:plus" />
                      <span>{{ $t('common.add') }}</span>
                    </button>
                    <button
                      v-if="!inlineSearchKeyword.trim()"
                      type="button"
                      class="group-op-pill"
                      :class="{ 'is-active': itemGroup.sortStatus }"
                      :title="itemGroup.sortStatus ? t('panelHome.finishSort') : t('panelHome.quickSort')"
                      @pointerdown.stop
                      @click="handleSetSortStatus(itemGroupIndex, !itemGroup.sortStatus)"
                    >
                      <SvgIcon class="w-3.5 h-3.5" icon="ri:drag-drop-line" />
                      <span>{{ itemGroup.sortStatus ? $t('panelHome.finishSort') : $t('panelHome.quickSort') }}</span>
                    </button>
                  </div>
                </div>

                <!-- 快速整理提示条（拖拽落手自动保存，单击卡片可直接编辑） -->
                <div v-if="itemGroup.sortStatus" class="sort-mode-bar">
                  <span class="sort-mode-tip">{{ $t('panelHome.dragFreeHint') }}</span>
                </div>

                <!-- 详情/微卡/极密胶囊网格 -->
                <div
                  v-if="itemGroup.items && resolveGroupCardStyle(itemGroup) === PanelPanelConfigStyleEnum.info"
                  class="group-drop-wrap"
                >
                  <VueDraggable
                    v-model="itemGroup.items"
                    :group="DRAG_GROUP_CONFIG"
                    :disabled="!canFreeDrag"
                    :delay="itemGroup.sortStatus ? 0 : 240"
                    :delay-on-touch-only="false"
                    :touch-start-threshold="6"
                    :force-fallback="true"
                    :fallback-on-body="true"
                    :fallback-tolerance="3"
                    :animation="220"
                    easing="cubic-bezier(0.22, 1, 0.36, 1)"
                    draggable=".icon-drag-item"
                    :empty-insert-threshold="40"
                    :swap-threshold="0.65"
                    :invert-swap="true"
                    :scroll="true"
                    :force-auto-scroll-fallback="true"
                    :scroll-sensitivity="84"
                    :scroll-speed="14"
                    :bubble-scroll="true"
                    ghost-class="sp-drag-ghost"
                    chosen-class="sp-drag-chosen"
                    drag-class="sp-drag-active"
                    fallback-class="sp-drag-fallback"
                    :data-group-id="itemGroup.id"
                    :class="[infoGridClass, { 'is-empty-dropzone': itemGroup.items.length === 0 }]"
                    :on-move="onDragMove"
                    @choose="onDragChoose"
                    @unchoose="onDragUnchoose"
                    @start="onDragStart"
                    @end="onDragEnd"
                  >
                    <div
                      v-for="(item, index) in itemGroup.items"
                      :id="item.onlyName ? `item-card-name-${item.onlyName}` : ''"
                      :key="item.id || index"
                      :data-item-id="item.id"
                      class="icon-drag-item"
                      :class="[
                        item.onlyName ? `item-card-name-${item.onlyName}` : '',
                        {
                          'is-press-holding': pressingItemId === item.id,
                          'is-drag-chosen-item': dragChosenItemId === item.id,
                        },
                      ]"
                      @pointerdown="(e) => item.id && handleCardPointerDown(item.id, e)"
                      @click.capture="handleCardClickCapture"
                      @contextmenu.capture="handleCardContextMenuCapture"
                    >
                      <ItemCards
                        :sort-status="itemGroup.sortStatus || false"
                        :class="itemGroup.sortStatus ? 'cursor-move' : (item.url !== '' || item.lanUrl !== '' ? 'cursor-pointer' : '')"
                        :card-info="item"
                        :icon-text-color="itemGroup.cardStyle?.textColor"
                        :icon-text-info-hide-description="cardDensity === 'dense' || panelState.panelConfig.iconTextInfoHideDescription || itemGroup.cardStyle?.textInfoHideDescription || false"
                        :icon-text-icon-hide-title="itemGroup.cardStyle?.textIconHideTitle || false"
                        :card-style="PanelPanelConfigStyleEnum.info"
                        :card-type="PanelCardType.Normal"
                        @delete="() => deleteItem(item)"
                        @edit="() => toggleEditPanel(item)"
                      />
                    </div>
                  </VueDraggable>

                  <!-- 空分组拖拽落点提示（pointer-events: none 不阻塞 SortableJS 放置） -->
                  <div
                    v-if="isDragging && itemGroup.items.length === 0"
                    class="empty-drop-overlay"
                    :class="{ 'is-active': activeDropGroupId === itemGroup.id }"
                  >
                    <SvgIcon icon="ri:drag-drop-line" class="w-4 h-4" />
                    <span>{{ $t('panelHome.dropHereHint') }}</span>
                  </div>
                  <div
                    v-else-if="!isDragging && itemGroup.items.length === 0 && authStore.visitMode === VisitMode.VISIT_MODE_LOGIN"
                    class="empty-add-overlay"
                  >
                    <button class="add-card-placeholder sp-glass-card sp-glass-card-interactive" @click="toggleEditPanel(null, itemGroup.id)">
                      <SvgIcon icon="typcn:plus" class="w-4 h-4" />
                      <span>{{ $t('common.add') }}</span>
                    </button>
                  </div>
                </div>

                <!-- 高密图标墙宫格 -->
                <div
                  v-if="itemGroup.items && resolveGroupCardStyle(itemGroup) === PanelPanelConfigStyleEnum.icon"
                  class="group-drop-wrap"
                >
                  <VueDraggable
                    v-model="itemGroup.items"
                    :group="DRAG_GROUP_CONFIG"
                    :disabled="!canFreeDrag"
                    :delay="itemGroup.sortStatus ? 0 : 240"
                    :delay-on-touch-only="false"
                    :touch-start-threshold="6"
                    :force-fallback="true"
                    :fallback-on-body="true"
                    :fallback-tolerance="3"
                    :animation="220"
                    easing="cubic-bezier(0.22, 1, 0.36, 1)"
                    draggable=".icon-drag-item"
                    :empty-insert-threshold="40"
                    :swap-threshold="0.65"
                    :invert-swap="true"
                    :scroll="true"
                    :force-auto-scroll-fallback="true"
                    :scroll-sensitivity="84"
                    :scroll-speed="14"
                    :bubble-scroll="true"
                    ghost-class="sp-drag-ghost"
                    chosen-class="sp-drag-chosen"
                    drag-class="sp-drag-active"
                    fallback-class="sp-drag-fallback"
                    :data-group-id="itemGroup.id"
                    class="icon-small-box"
                    :class="[
                      isWideIconWall(itemGroup, itemGroupIndex) ? 'is-wide' : 'is-bento',
                      { 'is-empty-dropzone is-icon-empty': itemGroup.items.length === 0 },
                    ]"
                    :on-move="onDragMove"
                    @choose="onDragChoose"
                    @unchoose="onDragUnchoose"
                    @start="onDragStart"
                    @end="onDragEnd"
                  >
                    <div
                      v-for="(item, index) in itemGroup.items"
                      :id="item.onlyName ? `item-card-name-${item.onlyName}` : ''"
                      :key="item.id || index"
                      :data-item-id="item.id"
                      class="icon-drag-item"
                      :class="[
                        item.onlyName ? `item-card-name-${item.onlyName}` : '',
                        {
                          'is-press-holding': pressingItemId === item.id,
                          'is-drag-chosen-item': dragChosenItemId === item.id,
                        },
                      ]"
                      @pointerdown="(e) => item.id && handleCardPointerDown(item.id, e)"
                      @click.capture="handleCardClickCapture"
                      @contextmenu.capture="handleCardContextMenuCapture"
                    >
                      <ItemCards
                        :sort-status="itemGroup.sortStatus || false"
                        :class="itemGroup.sortStatus ? 'cursor-move' : (item.url !== '' || item.lanUrl !== '' ? 'cursor-pointer' : '')"
                        :card-info="item"
                        :icon-text-color="itemGroup.cardStyle?.textColor"
                        :icon-text-info-hide-description="itemGroup.cardStyle?.textInfoHideDescription || false"
                        :icon-text-icon-hide-title="itemGroup.cardStyle?.textIconHideTitle || false"
                        :card-style="PanelPanelConfigStyleEnum.small"
                        :card-type="PanelCardType.Normal"
                        @delete="() => deleteItem(item)"
                        @edit="() => toggleEditPanel(item)"
                      />
                    </div>
                  </VueDraggable>

                  <!-- 空分组拖拽落点提示（图标模式同样支持空组拖入） -->
                  <div
                    v-if="isDragging && itemGroup.items.length === 0"
                    class="empty-drop-overlay"
                    :class="{ 'is-active': activeDropGroupId === itemGroup.id }"
                  >
                    <SvgIcon icon="ri:drag-drop-line" class="w-4 h-4" />
                    <span>{{ $t('panelHome.dropHereHint') }}</span>
                  </div>
                  <div
                    v-else-if="!isDragging && itemGroup.items.length === 0 && authStore.visitMode === VisitMode.VISIT_MODE_LOGIN"
                    class="empty-add-overlay"
                  >
                    <button class="add-card-placeholder sp-glass-card sp-glass-card-interactive" @click="toggleEditPanel(null, itemGroup.id)">
                      <SvgIcon icon="typcn:plus" class="w-4 h-4" />
                      <span>{{ $t('common.add') }}</span>
                    </button>
                  </div>
                </div>

                <!-- 托盘边缘/右下角自由缩放手柄与实时尺寸胶囊 -->
                <template v-if="canEditTray && itemGroup.id">
                  <div
                    class="tray-resize-handle is-right"
                    data-resize-axis="x"
                    :title="t('panelHome.trayResizeHint')"
                    @pointerdown.stop="(e) => handleTrayResizePointerDown(itemGroup.id!, 'x', e)"
                    @dblclick.stop="resetTraySize(itemGroup.id!)"
                  />
                  <div
                    class="tray-resize-handle is-bottom"
                    data-resize-axis="y"
                    :title="t('panelHome.trayResizeHint')"
                    @pointerdown.stop="(e) => handleTrayResizePointerDown(itemGroup.id!, 'y', e)"
                    @dblclick.stop="resetTraySize(itemGroup.id!)"
                  />
                  <div
                    class="tray-resize-handle is-corner"
                    data-resize-axis="xy"
                    :title="t('panelHome.trayResizeHint')"
                    @pointerdown.stop="(e) => handleTrayResizePointerDown(itemGroup.id!, 'xy', e)"
                    @dblclick.stop="resetTraySize(itemGroup.id!)"
                  >
                    <span class="tray-resize-arc" aria-hidden="true" />
                  </div>
                  <div
                    v-if="resizingTrayGroupId === itemGroup.id && resizeHudText"
                    class="tray-resize-hud sp-mono"
                    aria-live="polite"
                  >
                    {{ resizeHudText }}
                  </div>
                </template>
              </section>

              <BentoCockpit
                v-if="effectiveCockpitAfterIndex === itemGroupIndex"
                class="bento-cockpit-cell sp-fade-up"
                :class="effectiveCockpitSpan"
                :style="{ '--sp-stagger': Math.min(itemGroupIndex + 3, 8) }"
                :probe-summary="probeSummary"
                :service-summary="serviceSummary"
                :service-items="serviceItems"
                @jump="scrollToSection"
              />
            </template>
          </div>

          <!-- 2. 服务与端口健康监测小组件 -->
          <ServiceHealth
            v-if="panelState.panelConfig.serviceHealthWidgetShow !== false"
            :allow-edit="authStore.visitMode === VisitMode.VISIT_MODE_LOGIN"
            @summary-update="(s) => { serviceSummary = s }"
            @items-update="(list) => { serviceItems = list }"
          />

          <!-- 3. VPS 探针监控小组件 -->
          <ProbeMonitor
            v-if="panelState.panelConfig.probeWidgetShow !== false"
            :allow-edit="authStore.visitMode === VisitMode.VISIT_MODE_LOGIN"
            @summary-update="(s) => { probeSummary = s }"
          />

          <!-- 4. 原生宿主机系统状态监控 -->
          <div
            v-if="panelState.panelConfig.systemMonitorShow
              && ((panelState.panelConfig.systemMonitorPublicVisitModeShow && authStore.visitMode === VisitMode.VISIT_MODE_PUBLIC)
                || authStore.visitMode === VisitMode.VISIT_MODE_LOGIN)"
            class="flex mx-auto"
          >
            <SystemMonitor
              :allow-edit="authStore.visitMode === VisitMode.VISIT_MODE_LOGIN"
              :show-title="panelState.panelConfig.systemMonitorShowTitle"
            />
          </div>
        </main>

        <div class="mt-10 footer custom-footer opacity-70" v-html="panelState.panelConfig.footerHtml" />
      </div>
    </div>

    <!-- 拖拽中的 Apple 灵动提示胶囊 -->
    <Transition name="sp-drag-banner">
      <div v-if="isDragging || isTrayDragging" class="drag-status-pill sp-glass-bar" aria-live="polite">
        <span class="drag-status-dot" />
        <span>{{ isTrayDragging ? $t('panelHome.trayDragHint') : $t('panelHome.dragFreeHint') }}</span>
      </div>
    </Transition>

    <!-- 右上角悬浮液态毛玻璃控制胶囊（右侧设置面板展开时优雅避让） -->
    <div class="fixed-dock sp-glass-bar" :class="{ 'is-dimmed': themePickerShow }">
      <!-- 快速搜索 -->
      <NTooltip trigger="hover">
        <template #trigger>
          <button class="dock-btn" @click="handleOpenCommandSearch('')">
            <SvgIcon class="dock-icon" icon="iconamoon:search-fill" />
          </button>
        </template>
        {{ uiText.spotlightSearch }}
      </NTooltip>

      <!-- 一键主题与外观抽屉 -->
      <NTooltip trigger="hover">
        <template #trigger>
          <button class="dock-btn" @click="themePickerShow = true">
            <SvgIcon class="dock-icon" icon="ion:color-palette-outline" />
          </button>
        </template>
        {{ uiText.appearance }}
      </NTooltip>

      <!-- 内外网切换 -->
      <NTooltip
        v-if="panelState.networkMode === PanelStateNetworkModeEnum.lan && panelState.panelConfig.netModeChangeButtonShow"
        trigger="hover"
      >
        <template #trigger>
          <button class="dock-btn" @click="handleChangeNetwork(PanelStateNetworkModeEnum.wan)">
            <SvgIcon class="dock-icon" icon="material-symbols:lan-outline-rounded" />
          </button>
        </template>
        {{ t('panelHome.changeToWanModel') }}
      </NTooltip>

      <NTooltip
        v-if="panelState.networkMode === PanelStateNetworkModeEnum.wan && panelState.panelConfig.netModeChangeButtonShow"
        trigger="hover"
      >
        <template #trigger>
          <button class="dock-btn" @click="handleChangeNetwork(PanelStateNetworkModeEnum.lan)">
            <SvgIcon class="dock-icon" icon="mdi:wan" />
          </button>
        </template>
        {{ t('panelHome.changeToLanModel') }}
      </NTooltip>

      <!-- 多账号切换 -->
      <template v-if="accountManagerStore.accounts.length > 1 && authStore.visitMode === VisitMode.VISIT_MODE_LOGIN">
        <AccountSwitcher>
          <button class="dock-btn">
            <SvgIcon class="dock-icon" icon="ph--user-switch-bold" />
          </button>
        </AccountSwitcher>
      </template>

      <!-- 应用启动器 -->
      <NTooltip v-if="authStore.visitMode === VisitMode.VISIT_MODE_LOGIN" trigger="hover">
        <template #trigger>
          <button class="dock-btn" @click="settingModalShow = !settingModalShow">
            <SvgIcon class="dock-icon" icon="majesticons-applications" />
          </button>
        </template>
        {{ uiText.appCenter }}
      </NTooltip>

      <NTooltip v-if="authStore.visitMode === VisitMode.VISIT_MODE_PUBLIC" trigger="hover">
        <template #trigger>
          <button class="dock-btn" @click="$router.push('/login')">
            <SvgIcon class="dock-icon" icon="material-symbols:account-circle" />
          </button>
        </template>
        {{ $t('panelHome.goToLogin') }}
      </NTooltip>

      <AppStarter v-model:visible="settingModalShow" />
    </div>

    <!-- 底部 macOS 悬浮液态毛玻璃 Dock 栏 -->
    <FloatingDock
      v-if="panelState.panelConfig.bottomDockShow !== false"
      :all-items="allCardItems"
      :online-summary="dockOnlineSummary"
      @launch="handleOpenFromCommandSearch"
      @open-search="handleOpenCommandSearch('')"
      @open-theme="themePickerShow = true"
      @jump-telemetry="scrollToSection('service-health-anchor')"
    />

    <NBackTop
      :listen-to="() => scrollContainerRef"
      :right="18"
      :bottom="18"
      style="background-color: transparent; border: none; box-shadow: none;"
    >
      <div class="back-top-glass sp-glass-bar">
        <SvgIcon class="w-4 h-4" icon="icon-park-outline:to-top" />
      </div>
    </NBackTop>

    <!-- 弹窗与悬浮检查器 -->
    <EditItem
      v-model:visible="editItemInfoShow"
      :item-info="editItemInfoData"
      :item-group-id="currentAddItenIconGroupId"
      @done="handleEditSuccess"
    />

    <CommandSearch
      v-model:visible="commandSearchShow"
      :groups="items"
      :initial-keyword="commandSearchInitialKeyword"
      @open-item="handleOpenFromCommandSearch"
    />

    <BookmarkImporter
      v-model:visible="bookmarkImportShow"
      @done="getList"
    />

    <ThemeQuickPicker v-model:visible="themePickerShow" />
  </div>
</template>

<style>
body,
html {
  overflow: hidden;
  background-color: var(--sp-bg-canvas, #0e1722);
}

/* 白瓷浅色主题专属覆写（放在非 scoped 块中，避免 Vue SFC :global() 编译截断子选择器） */
html[data-sp-theme='ivory-paper'] .sun-main .group-nav-bar.is-scrolled {
  box-shadow: var(--sp-highlight-top), 0 12px 30px rgba(15, 23, 42, 0.12);
}

html[data-sp-theme='ivory-paper'] .sun-main .nav-active-thumb {
  border-color: transparent;
  box-shadow: 0 4px 12px -4px rgba(15, 23, 42, 0.24);
}

html[data-sp-theme='ivory-paper'] .sun-main .nav-pill.is-active {
  color: #ffffff;
}

html[data-sp-theme='ivory-paper'] .sun-main .nav-pill.is-active .nav-count {
  color: rgba(255, 255, 255, 0.78);
}

html[data-sp-theme='ivory-paper'] .sun-main .drag-status-pill {
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.14);
}

html[data-sp-theme='ivory-paper'] .sun-main .item-list.is-tray-dragging {
  box-shadow: 0 0 0 1.5px var(--sp-accent-soft), 0 18px 40px rgba(15, 23, 42, 0.14);
}

html[data-sp-theme='ivory-paper'] .sun-main .item-list.is-tray-resizing {
  box-shadow: 0 0 0 1.5px var(--sp-accent-soft), 0 12px 28px rgba(15, 23, 42, 0.12);
}

html[data-sp-theme='ivory-paper'] .sun-main .tray-resize-arc {
  border-color: rgba(15, 23, 42, 0.28);
}

html[data-sp-theme='ivory-paper'] .sun-main .tray-resize-handle.is-corner:hover .tray-resize-arc,
html[data-sp-theme='ivory-paper'] .sun-main .item-list.is-tray-resizing .tray-resize-arc {
  border-color: var(--sp-accent);
}

html[data-sp-theme='ivory-paper'] .sun-main .tray-resize-hud {
  color: #0f172a;
  background: rgba(255, 255, 255, 0.92);
  border-color: var(--sp-accent);
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.12), 0 0 0 1px var(--sp-accent-soft);
}

/* 托盘拖拽与缩放全局交互锁定：禁止误选文本、锁定拖拽光标并抑制子卡片悬停跳动 */
body.sp-is-tray-dragging,
body.sp-is-tray-resizing {
  user-select: none !important;
  -webkit-user-select: none !important;
}

body.sp-is-tray-dragging {
  cursor: grabbing !important;
}

body.sp-is-tray-dragging .icon-drag-item:hover,
body.sp-is-tray-resizing .icon-drag-item:hover,
body.sp-is-tray-dragging .item-card:hover,
body.sp-is-tray-resizing .item-card:hover,
body.sp-is-tray-dragging .item-card-info:hover,
body.sp-is-tray-resizing .item-card-info:hover,
body.sp-is-tray-dragging .item-card-small:hover .item-card-small-icon,
body.sp-is-tray-resizing .item-card-small:hover .item-card-small-icon,
body.sp-is-tray-dragging .sp-glass-card-interactive:hover,
body.sp-is-tray-resizing .sp-glass-card-interactive:hover,
body.sp-is-tray-dragging .app-icon:hover .icon-frame,
body.sp-is-tray-resizing .app-icon:hover .icon-frame,
body.sp-is-tray-dragging .app-icon:hover .docker-icon-frame,
body.sp-is-tray-resizing .app-icon:hover .docker-icon-frame {
  transform: none !important;
}

body.sp-is-tray-dragging .sp-glass-card-interactive:hover::after,
body.sp-is-tray-resizing .sp-glass-card-interactive:hover::after {
  opacity: 0 !important;
}
</style>

<style scoped>
.sun-main {
  user-select: none;
  position: relative;
}

.cover-base {
  position: fixed;
  inset: 0;
  background: var(--sp-backdrop-fallback, var(--sp-bg-canvas, #0e1722));
  z-index: 0;
}

.cover {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: scale(1.018);
  transition: filter 260ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
  will-change: opacity, transform;
  z-index: 0;
}

.sp-bg-crossfade-enter-active,
.sp-bg-crossfade-leave-active {
  transition:
    opacity 560ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    transform 680ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.sp-bg-crossfade-enter-from {
  opacity: 0;
  transform: scale(1.036);
}

.sp-bg-crossfade-leave-to {
  opacity: 0;
  transform: scale(1.012);
}

.mask {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  transition:
    opacity 460ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    background-color 300ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
}

.vignette-mask {
  position: fixed;
  inset: 0;
  z-index: 1;
  background: var(--sp-vignette);
  pointer-events: none;
}

/* Hero Zone (Minimalist Apple StandBy & Universal Search Rhythm) */
.hero-zone {
  position: relative;
  z-index: 36;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  margin-bottom: 14px;
}

.hero-identity {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.hero-brand-only {
  font-size: clamp(1.85rem, 3.5vw, 2.75rem);
  font-weight: 600;
  letter-spacing: -0.035em;
}

.hero-search-wrap {
  position: relative;
  z-index: 38;
  width: 100%;
  max-width: 620px;
}

/* Apple visionOS Centered Floating Tab Island */
.group-nav-sticky {
  position: sticky;
  top: 12px;
  z-index: 30;
  display: flex;
  justify-content: center;
  margin-bottom: 14px;
  pointer-events: none;
}

.group-nav-bar {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
  max-width: 100%;
  padding: 5px 6px;
  border-radius: 999px;
  transition:
    box-shadow 260ms var(--sp-ease-decel, ease),
    border-color 220ms var(--sp-ease-apple, ease),
    transform 260ms var(--sp-ease-decel, ease);
}

.group-nav-bar.is-scrolled {
  box-shadow: var(--sp-highlight-top), 0 16px 38px rgba(4, 10, 22, 0.32);
  border-color: var(--sp-border-hover);
}

.group-nav-pills {
  position: relative;
  display: flex;
  align-items: center;
  gap: 3px;
  overflow-x: auto;
  scrollbar-width: none;
}

.group-nav-pills::-webkit-scrollbar {
  display: none;
}

.nav-active-thumb {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  border-radius: 999px;
  background: var(--sp-surface-pill-active);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42), 0 4px 12px -4px rgba(4, 12, 24, 0.26);
  pointer-events: none;
  z-index: 0;
  transition:
    transform 300ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1)),
    width 280ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    opacity 140ms var(--sp-ease-apple, ease);
}

.nav-pill {
  position: relative;
  z-index: 1;
  padding: 5px 13px;
  font-size: 12.5px;
  font-weight: 500;
  letter-spacing: -0.01em;
  border-color: transparent;
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  transition:
    color 180ms var(--sp-ease-apple, ease),
    background-color 180ms var(--sp-ease-apple, ease),
    transform 160ms var(--sp-ease-apple, ease);
}

.nav-pill:hover:not(.is-active) {
  background: var(--sp-surface-subtle);
  border-color: transparent;
}

.nav-pill:active {
  transform: scale(0.96);
}

/* 首屏滑块尚未测量完成前直接回退为实体高亮，杜绝空白闪烁 */
.group-nav-pills:not(.has-thumb) .nav-pill.is-active {
  background: var(--sp-surface-pill-active);
  border-color: rgba(255, 255, 255, 0.22);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42), 0 4px 12px -4px rgba(4, 12, 24, 0.26);
}

.group-nav-pills.has-thumb .nav-pill.is-active {
  background: transparent;
  border-color: transparent;
  box-shadow: none;
}

.nav-pill.is-active {
  color: var(--sp-text-primary);
}

.nav-count {
  font-size: 10.5px;
  opacity: 0.68;
  font-weight: 500;
}

.nav-live-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 11px;
  margin-left: 2px;
  border: none;
  border-left: 1px solid var(--sp-hairline, var(--sp-border));
  border-radius: 0 999px 999px 0;
  background: transparent;
  color: var(--sp-text-secondary);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
  transition: color 180ms var(--sp-ease-apple, ease), background-color 180ms var(--sp-ease-apple, ease);
}

.nav-live-chip:hover {
  color: var(--sp-text-primary);
  background: var(--sp-surface-subtle);
}

.group-nav-tools {
  display: flex;
  align-items: center;
  gap: 5px;
  padding-left: 7px;
  border-left: 1px solid var(--sp-hairline, var(--sp-border));
  flex-shrink: 0;
}

.nav-tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: var(--sp-surface-subtle);
  color: var(--sp-text-secondary);
  cursor: pointer;
  transition:
    color 180ms var(--sp-ease-apple, ease),
    background-color 180ms var(--sp-ease-apple, ease),
    border-color 180ms var(--sp-ease-apple, ease),
    transform 160ms var(--sp-ease-apple, ease);
}

.nav-tool-btn:hover {
  color: var(--sp-text-primary);
  background: var(--sp-surface-hover);
  border-color: var(--sp-border-hover);
}

.nav-tool-btn:active {
  transform: scale(0.95);
}

/* 24-Column Precision Apple Bento Grid */
.groups-bento-grid {
  display: grid;
  grid-template-columns: repeat(24, minmax(0, 1fr));
  gap: 16px;
  margin-top: 12px;
}

.item-list {
  position: relative;
  min-width: 0;
}

.item-list.is-col-24,
.bento-cockpit-cell.is-col-24 {
  grid-column: span 24 / span 24;
}

.item-list.is-col-15 {
  grid-column: span 15 / span 15;
}

.item-list.is-col-14 {
  grid-column: span 14 / span 14;
}

.item-list.is-col-12 {
  grid-column: span 12 / span 12;
}

.item-list.is-col-10 {
  grid-column: span 10 / span 10;
}

.item-list.is-col-9,
.bento-cockpit-cell.is-col-9 {
  grid-column: span 9 / span 9;
}

.item-list.is-col-8,
.bento-cockpit-cell.is-col-8 {
  grid-column: span 8 / span 8;
}

.item-list.is-col-7 {
  grid-column: span 7 / span 7;
}

/* 自定义列宽必须位于 .item-list.is-col-* 之后以覆盖默认 Bento 跨度 */
.item-list.has-custom-span {
  grid-column: span var(--tray-col-span, 12) / span var(--tray-col-span, 12);
}

.group-tray-box {
  padding: 15px 18px 16px;
  transition:
    border-color 220ms var(--sp-ease-apple, ease),
    box-shadow 260ms var(--sp-ease-decel, ease),
    transform 220ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1));
}

.group-plain-box {
  padding: 8px 10px;
  border-radius: 20px;
  border: 1px solid transparent;
  transition:
    border-color 220ms var(--sp-ease-apple, ease),
    background-color 220ms var(--sp-ease-apple, ease),
    box-shadow 240ms var(--sp-ease-decel, ease),
    transform 220ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1));
}

.group-plain-box.is-drop-target {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
  box-shadow: 0 0 0 1.5px var(--sp-accent-soft);
}

.item-list.is-tray-dragging {
  z-index: 12;
  opacity: 0.92;
  transform: translateY(-3px) scale(1.008);
  border-color: var(--sp-accent);
  box-shadow: 0 0 0 1.5px var(--sp-accent-soft), 0 22px 48px rgba(4, 10, 22, 0.34);
  cursor: grabbing;
}

.item-list.is-tray-drop-target {
  border: 1.5px dashed var(--sp-accent);
  box-shadow: 0 0 0 2px var(--sp-accent-soft), inset 0 0 24px var(--sp-accent-soft);
}

.item-list.is-tray-resizing {
  z-index: 10;
  border-color: var(--sp-accent);
  box-shadow: 0 0 0 1.5px var(--sp-accent-soft), 0 16px 36px rgba(4, 10, 22, 0.26);
  transition: none !important;
  user-select: none;
}

.group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 11px;
  padding: 0 3px;
}

.group-header.is-tray-draggable {
  cursor: grab;
}

.group-header.is-tray-draggable:active,
.item-list.is-tray-dragging .group-header {
  cursor: grabbing;
}

.tray-drag-grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 18px;
  margin-left: -3px;
  border-radius: 4px;
  color: var(--sp-text-muted);
  opacity: 0.28;
  flex-shrink: 0;
  touch-action: none;
  transition:
    opacity 180ms var(--sp-ease-apple, ease),
    color 180ms var(--sp-ease-apple, ease),
    transform 180ms var(--sp-ease-apple, ease);
}

.item-list:hover .tray-drag-grip {
  opacity: 0.62;
}

.group-header.is-tray-draggable:hover .tray-drag-grip,
.item-list.is-tray-dragging .tray-drag-grip {
  opacity: 1;
  color: var(--sp-accent);
}

.group-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.015em;
}

.group-count-badge {
  font-size: 10.5px;
  font-weight: 500;
  padding: 1px 7px;
  border-radius: 999px;
  color: var(--sp-text-muted);
  background: var(--sp-surface-subtle);
  flex-shrink: 0;
}

.group-buttons {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  transition: opacity 200ms var(--sp-ease-apple, ease);
}

.group-op-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  color: var(--sp-text-secondary);
  background: var(--sp-surface-pill);
  border: 1px solid var(--sp-hairline, var(--sp-border));
  cursor: pointer;
  transition:
    color 180ms var(--sp-ease-apple, ease),
    background-color 180ms var(--sp-ease-apple, ease),
    border-color 180ms var(--sp-ease-apple, ease),
    transform 160ms var(--sp-ease-apple, ease);
}

.group-op-pill:hover {
  color: var(--sp-text-primary);
  border-color: var(--sp-border-hover);
}

.group-op-pill:active {
  transform: scale(0.95);
}

.group-op-pill.is-active {
  color: var(--sp-text-primary);
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
}

.tray-reset-size-btn {
  color: var(--sp-accent);
  border-color: var(--sp-accent-soft);
}

.tray-reset-size-btn:hover {
  color: var(--sp-text-primary);
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
}

/* 托盘边缘/右下角隐形缩放手柄与实时尺寸胶囊 HUD */
.item-list > .tray-resize-handle {
  position: absolute;
  z-index: 6;
  touch-action: none;
  user-select: none;
}

.item-list > .tray-resize-handle.is-right {
  top: 16px;
  right: 0;
  bottom: 22px;
  width: 9px;
  cursor: ew-resize;
}

.item-list > .tray-resize-handle.is-right::after {
  content: '';
  position: absolute;
  top: 50%;
  right: 2px;
  width: 2.5px;
  height: 28px;
  border-radius: 999px;
  background: var(--sp-accent);
  opacity: 0;
  transform: translateY(-50%) scaleY(0.75);
  transition:
    opacity 180ms var(--sp-ease-apple, ease),
    transform 180ms var(--sp-ease-apple, ease);
}

.item-list > .tray-resize-handle.is-right:hover::after,
.item-list.is-tray-resizing > .tray-resize-handle.is-right::after {
  opacity: 0.88;
  transform: translateY(-50%) scaleY(1);
}

.item-list > .tray-resize-handle.is-bottom {
  left: 16px;
  right: 22px;
  bottom: 0;
  height: 9px;
  cursor: ns-resize;
}

.item-list > .tray-resize-handle.is-bottom::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 2px;
  width: 28px;
  height: 2.5px;
  border-radius: 999px;
  background: var(--sp-accent);
  opacity: 0;
  transform: translateX(-50%) scaleX(0.75);
  transition:
    opacity 180ms var(--sp-ease-apple, ease),
    transform 180ms var(--sp-ease-apple, ease);
}

.item-list > .tray-resize-handle.is-bottom:hover::after,
.item-list.is-tray-resizing > .tray-resize-handle.is-bottom::after {
  opacity: 0.88;
  transform: translateX(-50%) scaleX(1);
}

.item-list > .tray-resize-handle.is-corner {
  right: 0;
  bottom: 0;
  width: 22px;
  height: 22px;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  padding: 5px;
  cursor: nwse-resize;
}

.tray-resize-arc {
  display: block;
  width: 12px;
  height: 12px;
  border-right: 2px solid rgba(255, 255, 255, 0.36);
  border-bottom: 2px solid rgba(255, 255, 255, 0.36);
  border-bottom-right-radius: 7px;
  opacity: 0;
  transition:
    opacity 200ms var(--sp-ease-apple, ease),
    border-color 180ms var(--sp-ease-apple, ease),
    transform 180ms var(--sp-ease-apple, ease);
}

.item-list:hover .tray-resize-arc {
  opacity: 0.56;
}

.tray-resize-handle.is-corner:hover .tray-resize-arc,
.item-list.is-tray-resizing .tray-resize-arc {
  opacity: 1;
  border-color: var(--sp-accent);
  transform: scale(1.08);
}

.item-list > .tray-resize-hud {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 8;
  pointer-events: none;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: #ffffff;
  background: rgba(12, 20, 34, 0.78);
  border: 1px solid var(--sp-accent);
  box-shadow: 0 6px 18px rgba(4, 10, 22, 0.32), 0 0 10px var(--sp-accent-soft);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.sort-active-box {
  border: 1px dashed var(--sp-accent);
  padding: 14px;
  border-radius: 22px;
  background: var(--sp-surface-subtle);
}

.sort-mode-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
  padding: 6px 12px;
  border-radius: 12px;
  background: var(--sp-accent-soft);
  border: 1px solid var(--sp-hairline, var(--sp-border));
}

.sort-mode-tip {
  font-size: 11.5px;
  color: var(--sp-text-secondary);
}

.group-drop-wrap {
  position: relative;
}

.icon-drag-item {
  position: relative;
  min-width: 0;
  border-radius: 16px;
  -webkit-touch-callout: none;
  user-select: none;
}

.icon-info-box {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
  gap: 10px;
}

.icon-info-box.is-dense {
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 8px;
}

.icon-info-box.is-comfortable {
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}

.icon-small-box {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(var(--sp-icon-cell-min, 76px), 100%), 1fr));
  gap: 10px 6px;
}

.icon-small-box.is-bento {
  grid-template-columns: repeat(auto-fill, minmax(min(var(--sp-icon-cell-min-bento, 70px), 100%), 1fr));
  gap: 10px 4px;
}

.icon-small-box.is-wide {
  grid-template-columns: repeat(auto-fill, minmax(min(var(--sp-icon-cell-min, 78px), 100%), 1fr));
  gap: 10px 6px;
}

.is-empty-dropzone {
  min-height: 62px;
}

.is-empty-dropzone.is-icon-empty {
  min-height: 76px;
}

.empty-drop-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 16px;
  border: 1.5px dashed var(--sp-border-hover);
  background: var(--sp-surface-subtle);
  color: var(--sp-text-secondary);
  font-size: 12.5px;
  font-weight: 500;
  pointer-events: none;
  transition:
    border-color 200ms var(--sp-ease-apple, ease),
    background-color 200ms var(--sp-ease-apple, ease),
    color 200ms var(--sp-ease-apple, ease);
}

.empty-drop-overlay.is-active {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
  color: var(--sp-text-primary);
}

.empty-add-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
}

@media (max-width: 1180px) {
  .item-list.is-col-7,
  .item-list.is-col-8,
  .item-list.is-col-9,
  .item-list.is-col-10,
  .item-list.is-col-12,
  .item-list.is-col-14 {
    grid-column: span 12 / span 12;
  }

  .item-list.is-col-15,
  .bento-cockpit-cell.is-col-8,
  .bento-cockpit-cell.is-col-9 {
    grid-column: span 24 / span 24;
  }

  /* 保留中屏下的自定义列宽（由 hook 限制在 24 列内），避免被上方 .is-col-* 规则吞没 */
  .item-list.has-custom-span {
    grid-column: span var(--tray-col-span, 12) / span var(--tray-col-span, 12);
  }
}

@media (max-width: 768px) {
  .item-list.is-col-7,
  .item-list.is-col-8,
  .item-list.is-col-9,
  .item-list.is-col-10,
  .item-list.is-col-12,
  .item-list.is-col-14,
  .item-list.is-col-15,
  .bento-cockpit-cell.is-col-8,
  .bento-cockpit-cell.is-col-9 {
    grid-column: span 24 / span 24;
  }

  .item-list {
    min-height: auto !important;
  }

  .item-list.has-custom-span {
    grid-column: span 24 / span 24 !important;
    min-height: auto !important;
  }

  .item-list > .tray-resize-handle,
  .item-list > .tray-resize-hud {
    display: none !important;
  }

  .tray-drag-grip {
    touch-action: pan-y;
  }
}

.add-card-placeholder {
  width: 100%;
  min-height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--sp-text-secondary);
  cursor: pointer;
}

/* Floating Apple Drag Status Pill */
.drag-status-pill {
  position: fixed;
  bottom: 92px;
  left: 50%;
  transform: translate3d(-50%, 0, 0);
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 15px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  color: var(--sp-text-primary);
  pointer-events: none;
  box-shadow: 0 14px 36px rgba(4, 10, 22, 0.34);
}

.drag-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--sp-accent);
  box-shadow: 0 0 10px var(--sp-accent-glow, var(--sp-accent));
}

.sp-drag-banner-enter-active {
  transition:
    opacity 220ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    transform 260ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1));
}

.sp-drag-banner-leave-active {
  transition:
    opacity 150ms var(--sp-ease-exit, cubic-bezier(0.4, 0, 1, 1)),
    transform 160ms var(--sp-ease-exit, cubic-bezier(0.4, 0, 1, 1));
}

.sp-drag-banner-enter-from,
.sp-drag-banner-leave-to {
  opacity: 0;
  transform: translate3d(-50%, 10px, 0) scale(0.94);
}

/* Sleek Apple Floating Control Pill */
.fixed-dock {
  position: fixed;
  top: 14px;
  right: 16px;
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border-radius: 999px;
  transition:
    opacity 220ms var(--sp-ease-apple, ease),
    transform 260ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.fixed-dock.is-dimmed {
  opacity: 0;
  transform: translate3d(10px, 0, 0) scale(0.92);
  pointer-events: none;
}

.dock-btn {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  border: none;
  outline: none;
  background: transparent;
  color: var(--sp-text-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background-color 180ms var(--sp-ease-apple, ease),
    transform 220ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1));
}

.dock-btn:focus-visible {
  box-shadow: 0 0 0 2px var(--sp-accent);
}

.dock-btn:hover {
  background: var(--sp-surface-hover);
  transform: scale(1.06);
}

.dock-btn:active {
  transform: scale(0.92);
}

.dock-icon {
  width: 17px;
  height: 17px;
}

.back-top-glass {
  width: 40px;
  height: 40px;
  border-radius: 999px;
  color: var(--sp-text-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 200ms var(--sp-ease-spring, ease);
}

.back-top-glass:hover {
  transform: translateY(-2px);
}

.back-top-glass:active {
  transform: scale(0.92);
}

@media (max-width: 640px) {
  .home-inner {
    padding-top: max(68px, calc(var(--home-pad-top, 26px) + 34px)) !important;
  }

  .hero-zone {
    gap: 12px;
    margin-bottom: 12px;
  }

  .group-nav-sticky {
    top: 10px;
    margin-bottom: 12px;
  }

  .icon-info-box {
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 11px;
  }

  .icon-small-box,
  .icon-small-box.is-bento,
  .icon-small-box.is-wide {
    grid-template-columns: repeat(auto-fill, minmax(min(var(--sp-icon-cell-min-bento, 66px), 100%), 1fr));
    gap: 8px 4px;
  }

  .fixed-dock {
    top: 10px;
    right: 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cover,
  .mask,
  .sp-bg-crossfade-enter-active,
  .sp-bg-crossfade-leave-active,
  .nav-active-thumb,
  .nav-pill,
  .group-nav-bar,
  .group-tray-box,
  .group-plain-box,
  .tray-drag-grip,
  .tray-resize-arc,
  .fixed-dock,
  .dock-btn,
  .back-top-glass,
  .sp-drag-banner-enter-active,
  .sp-drag-banner-leave-active {
    transition-duration: 0.01ms !important;
  }

  .dock-btn:hover,
  .dock-btn:active,
  .back-top-glass:hover,
  .back-top-glass:active,
  .nav-pill:active,
  .group-op-pill:active,
  .nav-tool-btn:active,
  .item-list.is-tray-dragging,
  .tray-resize-handle.is-corner:hover .tray-resize-arc,
  .item-list.is-tray-resizing .tray-resize-arc {
    transform: none !important;
  }
}
</style>

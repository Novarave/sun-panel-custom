import type { CSSProperties, ComputedRef, Ref } from 'vue'
import { onBeforeUnmount, readonly, ref } from 'vue'
import { saveSort as saveGroupSort } from '@/api/panel/itemIconGroup'
import { set as setUserConfig } from '@/api/panel/userConfig'
import { usePanelState } from '@/store'

export type TrayResizeAxis = 'x' | 'y' | 'xy'

export interface UseGroupTrayLayoutOptions<TGroup extends Panel.ItemGroupCardCacheData> {
  items: Ref<TGroup[]>
  canEditTray: ComputedRef<boolean>
  canReorderTray: ComputedRef<boolean>
  onApplyFilter: () => void
  onReload: () => Promise<void> | void
  onCacheSync: (nextItems: TGroup[]) => void
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void
  getMessages: () => {
    reordered: string
    resizeSaved: string
    resizeReset: string
    saveFailed: string
  }
}

export interface UseGroupTrayLayoutReturn {
  isTrayDragging: Readonly<Ref<boolean>>
  draggingTrayGroupId: Readonly<Ref<number | null>>
  dropTargetTrayGroupId: Readonly<Ref<number | null>>
  isTrayResizing: Readonly<Ref<boolean>>
  resizingTrayGroupId: Readonly<Ref<number | null>>
  resizeHudText: Readonly<Ref<string>>
  hasCustomTraySize: (groupId?: number) => boolean
  getTrayCustomStyle: (groupId?: number) => CSSProperties
  handleTrayHeaderPointerDown: (groupId: number, e: PointerEvent) => void
  handleTrayResizePointerDown: (groupId: number, axis: TrayResizeAxis, e: PointerEvent) => void
  resetTraySize: (groupId: number) => void
  resetAllTraySizes: () => void
}

interface BodyStyleSnapshot {
  cursor: string
  userSelect: string
  webkitUserSelect: string
}

interface TrayDragSession<TGroup extends Panel.ItemGroupCardCacheData> {
  groupId: number
  pointerId: number
  startX: number
  startY: number
  latestX: number
  latestY: number
  lastEvaluatedX: number
  lastEvaluatedY: number
  pointerDirty: boolean
  activated: boolean
  originItemsSnapshot: TGroup[]
  originSortMap: Map<number, number | undefined>
  originOrderIds: number[]
  lastSwapTargetId: number | null
  lastSwapAt: number
  lastSwapX: number
  lastSwapY: number
  lastSwapDirX: number
  lastSwapDirY: number
}

interface TrayResizeSession {
  groupId: number
  axis: TrayResizeAxis
  pointerId: number
  startX: number
  startY: number
  latestX: number
  latestY: number
  startWidth: number
  startHeight: number
  startColSpan: number
  startSnappedHeight: number
  gap: number
  colUnit: number
  baseSize: Panel.GroupTraySizeConfig
  activated: boolean
}

const DRAG_START_THRESHOLD_PX = 6
const RESIZE_START_THRESHOLD_PX = 4
const SWAP_COOLDOWN_MS = 180
const SWAP_REVERSE_UNLOCK_PX = 32
const DROP_TARGET_PULSE_MS = 240
const MIN_COL_SPAN = 6
const MAX_COL_SPAN = 24
const MIN_TRAY_HEIGHT = 120
const MAX_TRAY_HEIGHT = 960
const HEIGHT_STEP_PX = 4
const DEFAULT_GRID_GAP = 16
const CLOUD_SAVE_DEBOUNCE_MS = 350
const BODY_DRAGGING_CLASS = 'sp-is-tray-dragging'
const BODY_RESIZING_CLASS = 'sp-is-tray-resizing'
const ICON_DRAGGING_BODY_CLASS = 'sp-is-dragging'
const HEADER_IGNORE_SELECTOR = 'button, .n-button, a, input, textarea, select, [contenteditable="true"], [data-no-tray-drag], .group-buttons, .tray-resize-handle'

function isValidGroupId(groupId?: number): groupId is number {
  return typeof groupId === 'number' && Number.isFinite(groupId) && groupId > 0
}

function clampColSpan(value?: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return undefined
  return Math.min(MAX_COL_SPAN, Math.max(MIN_COL_SPAN, Math.round(value)))
}

function clampMinHeight(value?: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return undefined
  return Math.min(MAX_TRAY_HEIGHT, Math.max(MIN_TRAY_HEIGHT, Math.round(value)))
}

function snapMinHeight(value: number): number {
  return Math.min(
    MAX_TRAY_HEIGHT,
    Math.max(MIN_TRAY_HEIGHT, Math.round(value / HEIGHT_STEP_PX) * HEIGHT_STEP_PX),
  )
}

function normalizeTraySize(raw?: Panel.GroupTraySizeConfig | null): Panel.GroupTraySizeConfig | null {
  if (!raw || typeof raw !== 'object')
    return null
  const colSpan = clampColSpan(raw.colSpan)
  const minHeight = clampMinHeight(raw.minHeight)
  if (colSpan === undefined && minHeight === undefined)
    return null
  const result: Panel.GroupTraySizeConfig = {}
  if (colSpan !== undefined)
    result.colSpan = colSpan
  if (minHeight !== undefined)
    result.minHeight = minHeight
  return result
}

function parseTrayGroupId(el: Element | null): number {
  if (!el)
    return 0
  const raw = (el as HTMLElement).dataset?.trayGroupId ?? el.getAttribute('data-tray-group-id')
  const parsed = Number(raw)
  return (Number.isFinite(parsed) && parsed > 0) ? parsed : 0
}

function formatResizeHud(axis: TrayResizeAxis, colSpan?: number, minHeight?: number): string {
  if (axis === 'xy') {
    const parts: string[] = []
    if (colSpan !== undefined)
      parts.push(`${colSpan}/24`)
    if (minHeight !== undefined)
      parts.push(`${minHeight}px`)
    return parts.join(' · ')
  }
  if (axis === 'x')
    return colSpan !== undefined ? `${colSpan}/24` : ''
  return minHeight !== undefined ? `${minHeight}px` : ''
}

function getResizeCursor(axis: TrayResizeAxis): string {
  if (axis === 'x')
    return 'ew-resize'
  if (axis === 'y')
    return 'ns-resize'
  return 'nwse-resize'
}

function isPrimaryPointer(e: PointerEvent): boolean {
  if (!e.isPrimary)
    return false
  if (e.pointerType !== 'touch' && e.button !== 0)
    return false
  return true
}

function isIconDraggingActive(): boolean {
  return typeof document !== 'undefined' && document.body.classList.contains(ICON_DRAGGING_BODY_CLASS)
}

export function useGroupTrayLayout<TGroup extends Panel.ItemGroupCardCacheData>(
  options: UseGroupTrayLayoutOptions<TGroup>,
): UseGroupTrayLayoutReturn {
  const panelState = usePanelState()

  const isTrayDragging = ref(false)
  const draggingTrayGroupId = ref<number | null>(null)
  const dropTargetTrayGroupId = ref<number | null>(null)

  const isTrayResizing = ref(false)
  const resizingTrayGroupId = ref<number | null>(null)
  const resizeHudText = ref('')
  const liveResizeSize = ref<Panel.GroupTraySizeConfig | null>(null)

  let dragSession: TrayDragSession<TGroup> | null = null
  let dragRafId: number | null = null
  let dragListenersBound = false
  let dropTargetPulseTimer: ReturnType<typeof setTimeout> | null = null

  let resizeSession: TrayResizeSession | null = null
  let resizeRafId: number | null = null
  let resizeListenersBound = false

  let savedBodyStyle: BodyStyleSnapshot | null = null
  let cloudSaveTimer: ReturnType<typeof setTimeout> | null = null
  let sortPersistQueue: Promise<void> = Promise.resolve()
  let sortPersistSeq = 0
  let pendingSortCount = 0
  let hadSortFailure = false
  let isUnmounted = false

  function lockBodyInteractionStyle(cursor: string) {
    if (typeof document === 'undefined')
      return
    if (savedBodyStyle === null) {
      savedBodyStyle = {
        cursor: document.body.style.cursor,
        userSelect: document.body.style.userSelect,
        webkitUserSelect: document.body.style.getPropertyValue('-webkit-user-select'),
      }
    }
    document.body.style.cursor = cursor
    document.body.style.userSelect = 'none'
    document.body.style.setProperty('-webkit-user-select', 'none')
  }

  function restoreBodyInteractionStyle() {
    if (typeof document === 'undefined' || savedBodyStyle === null)
      return
    document.body.style.cursor = savedBodyStyle.cursor
    document.body.style.userSelect = savedBodyStyle.userSelect
    if (savedBodyStyle.webkitUserSelect)
      document.body.style.setProperty('-webkit-user-select', savedBodyStyle.webkitUserSelect)
    else
      document.body.style.removeProperty('-webkit-user-select')
    savedBodyStyle = null
  }

  function clearDropTargetPulse() {
    if (dropTargetPulseTimer !== null) {
      clearTimeout(dropTargetPulseTimer)
      dropTargetPulseTimer = null
    }
  }

  function pulseDropTarget(groupId: number) {
    clearDropTargetPulse()
    dropTargetTrayGroupId.value = groupId
    dropTargetPulseTimer = setTimeout(() => {
      dropTargetPulseTimer = null
      if (!isUnmounted)
        dropTargetTrayGroupId.value = null
    }, DROP_TARGET_PULSE_MS)
  }

  function clearDropTargetFeedback() {
    clearDropTargetPulse()
    dropTargetTrayGroupId.value = null
  }

  function getSavedTraySize(groupId: number): Panel.GroupTraySizeConfig | null {
    const map = panelState.panelConfig.groupTraySizes
    if (!map || typeof map !== 'object')
      return null
    return normalizeTraySize(map[String(groupId)])
  }

  function hasCustomTraySize(groupId?: number): boolean {
    if (!isValidGroupId(groupId))
      return false
    if (isTrayResizing.value && resizingTrayGroupId.value === groupId && liveResizeSize.value)
      return normalizeTraySize(liveResizeSize.value) !== null
    return getSavedTraySize(groupId) !== null
  }

  function getTrayCustomStyle(groupId?: number): CSSProperties {
    if (!isValidGroupId(groupId))
      return {}

    const raw = (isTrayResizing.value && resizingTrayGroupId.value === groupId && liveResizeSize.value)
      ? liveResizeSize.value
      : panelState.panelConfig.groupTraySizes?.[String(groupId)]

    const normalized = normalizeTraySize(raw)
    if (!normalized)
      return {}

    const style: Record<string, string> = {}
    if (normalized.colSpan !== undefined)
      style['--tray-col-span'] = String(normalized.colSpan)
    if (normalized.minHeight !== undefined)
      style.minHeight = `${normalized.minHeight}px`

    return style as CSSProperties
  }

  function clearCloudSaveTimer() {
    if (cloudSaveTimer !== null) {
      clearTimeout(cloudSaveTimer)
      cloudSaveTimer = null
    }
  }

  function scheduleCloudSave() {
    clearCloudSaveTimer()
    cloudSaveTimer = setTimeout(() => {
      cloudSaveTimer = null
      if (isUnmounted)
        return
      setUserConfig({ panel: panelState.panelConfig })
        .then((res) => {
          if (res && res.code !== 0 && !isUnmounted)
            options.onNotify('error', options.getMessages().saveFailed)
        })
        .catch(() => {
          if (!isUnmounted)
            options.onNotify('error', options.getMessages().saveFailed)
        })
    }, CLOUD_SAVE_DEBOUNCE_MS)
  }

  function flushDeferredSortReloadIfNeeded() {
    if (!isUnmounted && hadSortFailure && pendingSortCount === 0 && !isTrayDragging.value) {
      hadSortFailure = false
      Promise.resolve(options.onReload()).catch(() => {
        // Reload errors are handled by caller
      })
    }
  }

  function clearDragRaf() {
    if (dragRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(dragRafId)
      dragRafId = null
    }
  }

  function clearResizeRaf() {
    if (resizeRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(resizeRafId)
      resizeRafId = null
    }
  }

  function detachDragListeners() {
    if (!dragListenersBound || typeof window === 'undefined')
      return
    window.removeEventListener('pointermove', onDragPointerMove)
    window.removeEventListener('pointerup', onDragPointerUp)
    window.removeEventListener('pointercancel', onDragPointerCancel)
    window.removeEventListener('blur', onDragWindowBlur)
    window.removeEventListener('keydown', onDragKeyDown)
    dragListenersBound = false
  }

  function attachDragListeners() {
    if (dragListenersBound || typeof window === 'undefined')
      return
    window.addEventListener('pointermove', onDragPointerMove, { passive: false })
    window.addEventListener('pointerup', onDragPointerUp)
    window.addEventListener('pointercancel', onDragPointerCancel)
    window.addEventListener('blur', onDragWindowBlur)
    window.addEventListener('keydown', onDragKeyDown)
    dragListenersBound = true
  }

  function detachResizeListeners() {
    if (!resizeListenersBound || typeof window === 'undefined')
      return
    window.removeEventListener('pointermove', onResizePointerMove)
    window.removeEventListener('pointerup', onResizePointerUp)
    window.removeEventListener('pointercancel', onResizePointerCancel)
    window.removeEventListener('blur', onResizeWindowBlur)
    window.removeEventListener('keydown', onResizeKeyDown)
    resizeListenersBound = false
  }

  function attachResizeListeners() {
    if (resizeListenersBound || typeof window === 'undefined')
      return
    window.addEventListener('pointermove', onResizePointerMove, { passive: false })
    window.addEventListener('pointerup', onResizePointerUp)
    window.addEventListener('pointercancel', onResizePointerCancel)
    window.addEventListener('blur', onResizeWindowBlur)
    window.addEventListener('keydown', onResizeKeyDown)
    resizeListenersBound = true
  }

  function restoreTrayOrderSnapshot(
    snapshot: TGroup[],
    sortMap: Map<number, number | undefined>,
    syncCache: boolean,
  ) {
    for (const group of snapshot) {
      if (isValidGroupId(group.id) && sortMap.has(group.id))
        group.sort = sortMap.get(group.id)
    }
    options.items.value = [...snapshot]
    options.onApplyFilter()
    if (syncCache)
      options.onCacheSync(options.items.value)
  }

  function evaluateTrayDragTarget() {
    const session = dragSession
    if (!session || !session.activated || typeof document === 'undefined')
      return

    const x = session.latestX
    const y = session.latestY
    session.lastEvaluatedX = x
    session.lastEvaluatedY = y
    session.pointerDirty = false

    const trayEls = Array.from(document.querySelectorAll<HTMLElement>('.item-list[data-tray-group-id]'))
    if (trayEls.length < 2) {
      clearDropTargetFeedback()
      return
    }

    let selfDistSq = Number.POSITIVE_INFINITY
    let selfCx = x
    let selfCy = y
    let hasSelfCenter = false
    let pointerInsideSelf = false
    let pointerInsideLastSwapTarget = false
    let directHitGroupId: number | null = null
    let nearestOtherGroupId: number | null = null
    let nearestOtherDistSq = Number.POSITIVE_INFINITY
    const centerMap = new Map<number, { cx: number; cy: number }>()

    for (const el of trayEls) {
      const gid = parseTrayGroupId(el)
      if (!gid)
        continue
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0)
        continue

      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      centerMap.set(gid, { cx, cy })

      const dx = x - cx
      const dy = y - cy
      const distSq = dx * dx + dy * dy
      const inside = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom

      if (gid === session.groupId) {
        selfDistSq = distSq
        selfCx = cx
        selfCy = cy
        hasSelfCenter = true
        if (inside)
          pointerInsideSelf = true
        continue
      }

      if (gid === session.lastSwapTargetId && inside)
        pointerInsideLastSwapTarget = true

      if (inside && directHitGroupId === null)
        directHitGroupId = gid

      if (distSq < nearestOtherDistSq) {
        nearestOtherDistSq = distSq
        nearestOtherGroupId = gid
      }
    }

    if (session.lastSwapTargetId !== null && !pointerInsideLastSwapTarget)
      session.lastSwapTargetId = null

    if (pointerInsideSelf) {
      session.lastSwapTargetId = null
      clearDropTargetFeedback()
      return
    }

    const targetGroupId = directHitGroupId ?? (nearestOtherDistSq < selfDistSq ? nearestOtherGroupId : null)
    if (!targetGroupId || targetGroupId === session.groupId) {
      clearDropTargetFeedback()
      return
    }

    if (session.lastSwapTargetId === targetGroupId) {
      const now = performance.now()
      const moveFromSwapX = x - session.lastSwapX
      const moveFromSwapY = y - session.lastSwapY
      const reverseProjection = -(moveFromSwapX * session.lastSwapDirX + moveFromSwapY * session.lastSwapDirY)
      // 仅当指针先离开刚换走的目标区域，或明确反方向回移越过阈值且过冷却期后才允许二次换回
      if (now - session.lastSwapAt < SWAP_COOLDOWN_MS || reverseProjection < SWAP_REVERSE_UNLOCK_PX)
        return
    }

    const list = options.items.value
    const fromIdx = list.findIndex(g => g.id === session.groupId)
    const toIdx = list.findIndex(g => g.id === targetGroupId)
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx)
      return

    const targetCenter = centerMap.get(targetGroupId)
    let dirX = 0
    let dirY = 0
    if (hasSelfCenter && targetCenter) {
      const vx = targetCenter.cx - selfCx
      const vy = targetCenter.cy - selfCy
      const len = Math.hypot(vx, vy)
      if (len > 1) {
        dirX = vx / len
        dirY = vy / len
      }
    }
    if (dirX === 0 && dirY === 0) {
      const vx = x - session.startX
      const vy = y - session.startY
      const len = Math.hypot(vx, vy)
      if (len > 1) {
        dirX = vx / len
        dirY = vy / len
      }
    }

    const nextItems = [...list]
    const [moved] = nextItems.splice(fromIdx, 1)
    nextItems.splice(toIdx, 0, moved)
    options.items.value = nextItems
    options.onApplyFilter()

    pulseDropTarget(targetGroupId)
    session.lastSwapTargetId = targetGroupId
    session.lastSwapAt = performance.now()
    session.lastSwapX = x
    session.lastSwapY = y
    session.lastSwapDirX = dirX
    session.lastSwapDirY = dirY
  }

  function scheduleDragEvaluate() {
    if (dragRafId !== null)
      return
    if (typeof requestAnimationFrame !== 'function') {
      evaluateTrayDragTarget()
      return
    }
    dragRafId = requestAnimationFrame(() => {
      dragRafId = null
      if (!isUnmounted)
        evaluateTrayDragTarget()
    })
  }

  function onDragPointerMove(ev: PointerEvent) {
    const session = dragSession
    if (!session || ev.pointerId !== session.pointerId)
      return

    session.latestX = ev.clientX
    session.latestY = ev.clientY
    if (ev.clientX !== session.lastEvaluatedX || ev.clientY !== session.lastEvaluatedY)
      session.pointerDirty = true

    if (!session.activated) {
      const dist = Math.hypot(ev.clientX - session.startX, ev.clientY - session.startY)
      if (dist <= DRAG_START_THRESHOLD_PX)
        return

      if (
        options.items.value.length < 2
        || !options.canReorderTray.value
        || isTrayResizing.value
        || isIconDraggingActive()
      ) {
        finishTrayDrag(true)
        return
      }

      session.activated = true
      session.originItemsSnapshot = [...options.items.value]
      session.originSortMap = new Map<number, number | undefined>()
      for (const group of session.originItemsSnapshot) {
        if (isValidGroupId(group.id))
          session.originSortMap.set(group.id, group.sort)
      }
      session.originOrderIds = session.originItemsSnapshot.map(g => g.id ?? -1)

      isTrayDragging.value = true
      draggingTrayGroupId.value = session.groupId
      clearDropTargetFeedback()

      if (typeof document !== 'undefined')
        document.body.classList.add(BODY_DRAGGING_CLASS)
      lockBodyInteractionStyle('grabbing')
      if (typeof window !== 'undefined')
        window.getSelection?.()?.removeAllRanges?.()
    }

    ev.preventDefault()
    scheduleDragEvaluate()
  }

  function enqueueSortPersist(
    sortItems: Common.SortItemRequest[],
    snapshot: TGroup[],
    sortMap: Map<number, number | undefined>,
    reqSeq: number,
  ) {
    pendingSortCount += 1
    const task = sortPersistQueue.then(async () => {
      try {
        const res = await saveGroupSort(sortItems)
        if (res && res.code !== 0)
          throw new Error(res.msg || 'saveSort failed')

        if (sortPersistSeq === reqSeq)
          hadSortFailure = false
        if (!isUnmounted)
          options.onNotify('success', options.getMessages().reordered)
      }
      catch {
        if (!isUnmounted) {
          options.onNotify('error', options.getMessages().saveFailed)
          const hasNewer = pendingSortCount > 1 || sortPersistSeq !== reqSeq || isTrayDragging.value
          if (!hasNewer && !hadSortFailure)
            restoreTrayOrderSnapshot(snapshot, sortMap, true)
          else
            hadSortFailure = true
        }
      }
      finally {
        pendingSortCount = Math.max(0, pendingSortCount - 1)
      }

      flushDeferredSortReloadIfNeeded()
    })

    sortPersistQueue = task.then(() => undefined, () => undefined)
  }

  function finishTrayDrag(cancelled: boolean) {
    const session = dragSession
    dragSession = null

    clearDragRaf()
    clearDropTargetFeedback()
    detachDragListeners()

    if (typeof document !== 'undefined')
      document.body.classList.remove(BODY_DRAGGING_CLASS)
    restoreBodyInteractionStyle()

    isTrayDragging.value = false
    draggingTrayGroupId.value = null

    if (!session || !session.activated) {
      flushDeferredSortReloadIfNeeded()
      return
    }

    if (cancelled) {
      restoreTrayOrderSnapshot(session.originItemsSnapshot, session.originSortMap, false)
      flushDeferredSortReloadIfNeeded()
      return
    }

    const currentItems = options.items.value
    const currentIds = currentItems.map(g => g.id ?? -1)
    const orderChanged = currentIds.length !== session.originOrderIds.length
      || currentIds.some((id, idx) => id !== session.originOrderIds[idx])

    if (!orderChanged) {
      flushDeferredSortReloadIfNeeded()
      return
    }

    const sortItems: Common.SortItemRequest[] = []
    for (let idx = 0; idx < currentItems.length; idx++) {
      const group = currentItems[idx]
      const nextSort = idx + 1
      group.sort = nextSort
      if (isValidGroupId(group.id)) {
        sortItems.push({
          id: group.id,
          sort: nextSort,
        })
      }
    }

    if (sortItems.length === 0) {
      flushDeferredSortReloadIfNeeded()
      return
    }

    options.onCacheSync(currentItems)
    const reqSeq = ++sortPersistSeq
    enqueueSortPersist(sortItems, session.originItemsSnapshot, session.originSortMap, reqSeq)
  }

  function onDragPointerUp(ev: PointerEvent) {
    if (!dragSession || ev.pointerId !== dragSession.pointerId)
      return
    if (dragSession.activated) {
      const hasNewPointerDelta = ev.clientX !== dragSession.lastEvaluatedX || ev.clientY !== dragSession.lastEvaluatedY
      if (dragRafId !== null || dragSession.pointerDirty || hasNewPointerDelta) {
        clearDragRaf()
        dragSession.latestX = ev.clientX
        dragSession.latestY = ev.clientY
        evaluateTrayDragTarget()
      }
    }
    finishTrayDrag(false)
  }

  function onDragPointerCancel(ev: PointerEvent) {
    if (!dragSession || ev.pointerId !== dragSession.pointerId)
      return
    finishTrayDrag(true)
  }

  function onDragWindowBlur() {
    if (!dragSession)
      return
    finishTrayDrag(true)
  }

  function onDragKeyDown(ev: KeyboardEvent) {
    if (ev.key === 'Escape' && dragSession) {
      ev.preventDefault()
      finishTrayDrag(true)
    }
  }

  function handleTrayHeaderPointerDown(groupId: number, e: PointerEvent) {
    if (!isValidGroupId(groupId))
      return
    if (options.items.value.length < 2)
      return
    if (!options.canReorderTray.value)
      return
    if (!isPrimaryPointer(e))
      return
    if (isTrayDragging.value || isTrayResizing.value || dragSession !== null || resizeSession !== null)
      return
    if (isIconDraggingActive())
      return

    const targetEl = e.target as HTMLElement | null
    if (targetEl?.closest?.(HEADER_IGNORE_SELECTOR))
      return

    if (!options.items.value.some(g => g.id === groupId))
      return

    dragSession = {
      groupId,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      latestX: e.clientX,
      latestY: e.clientY,
      lastEvaluatedX: e.clientX,
      lastEvaluatedY: e.clientY,
      pointerDirty: false,
      activated: false,
      originItemsSnapshot: [],
      originSortMap: new Map<number, number | undefined>(),
      originOrderIds: [],
      lastSwapTargetId: null,
      lastSwapAt: 0,
      lastSwapX: e.clientX,
      lastSwapY: e.clientY,
      lastSwapDirX: 0,
      lastSwapDirY: 0,
    }

    attachDragListeners()
  }

  function computeResizedSize(session: TrayResizeSession, clientX: number, clientY: number): Panel.GroupTraySizeConfig {
    const dx = clientX - session.startX
    const dy = clientY - session.startY
    const nextSize: Panel.GroupTraySizeConfig = { ...session.baseSize }

    if (session.axis === 'x' || session.axis === 'xy') {
      const nextW = session.startWidth + dx
      nextSize.colSpan = Math.min(
        MAX_COL_SPAN,
        Math.max(MIN_COL_SPAN, Math.round((nextW + session.gap) / session.colUnit)),
      )
    }

    if (session.axis === 'y' || session.axis === 'xy')
      nextSize.minHeight = snapMinHeight(session.startHeight + dy)

    return nextSize
  }

  function applyLiveResizeFrame() {
    const session = resizeSession
    if (!session || !session.activated)
      return
    const nextSize = computeResizedSize(session, session.latestX, session.latestY)
    liveResizeSize.value = nextSize
    resizeHudText.value = formatResizeHud(session.axis, nextSize.colSpan, nextSize.minHeight)
  }

  function scheduleResizeUpdate() {
    if (resizeRafId !== null)
      return
    if (typeof requestAnimationFrame !== 'function') {
      applyLiveResizeFrame()
      return
    }
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null
      if (!isUnmounted)
        applyLiveResizeFrame()
    })
  }

  function onResizePointerMove(ev: PointerEvent) {
    const session = resizeSession
    if (!session || ev.pointerId !== session.pointerId)
      return

    session.latestX = ev.clientX
    session.latestY = ev.clientY

    if (!session.activated) {
      const dist = Math.hypot(ev.clientX - session.startX, ev.clientY - session.startY)
      if (dist < RESIZE_START_THRESHOLD_PX)
        return

      if (!options.canEditTray.value || isTrayDragging.value || isIconDraggingActive()) {
        finishTrayResize(true)
        return
      }

      session.activated = true
      isTrayResizing.value = true
      resizingTrayGroupId.value = session.groupId
      liveResizeSize.value = { ...session.baseSize }
      if (typeof document !== 'undefined')
        document.body.classList.add(BODY_RESIZING_CLASS)
      lockBodyInteractionStyle(getResizeCursor(session.axis))
      if (typeof window !== 'undefined')
        window.getSelection?.()?.removeAllRanges?.()
    }

    ev.preventDefault()
    scheduleResizeUpdate()
  }

  function finishTrayResize(cancelled: boolean) {
    const session = resizeSession
    resizeSession = null

    clearResizeRaf()
    detachResizeListeners()

    if (typeof document !== 'undefined')
      document.body.classList.remove(BODY_RESIZING_CLASS)
    restoreBodyInteractionStyle()

    const finalSize = (!cancelled && session && session.activated)
      ? normalizeTraySize(computeResizedSize(session, session.latestX, session.latestY))
      : null

    isTrayResizing.value = false
    resizingTrayGroupId.value = null
    liveResizeSize.value = null
    resizeHudText.value = ''

    if (cancelled || !session || !session.activated || !finalSize)
      return

    const colAxisActive = session.axis === 'x' || session.axis === 'xy'
    const heightAxisActive = session.axis === 'y' || session.axis === 'xy'

    const colChanged = colAxisActive
      && finalSize.colSpan !== session.startColSpan
      && finalSize.colSpan !== session.baseSize.colSpan
    const heightChanged = heightAxisActive
      && finalSize.minHeight !== session.startSnappedHeight
      && finalSize.minHeight !== session.baseSize.minHeight

    if (!colChanged && !heightChanged)
      return

    const mergedToSave: Panel.GroupTraySizeConfig = { ...session.baseSize }
    if (colChanged && finalSize.colSpan !== undefined)
      mergedToSave.colSpan = finalSize.colSpan
    if (heightChanged && finalSize.minHeight !== undefined)
      mergedToSave.minHeight = finalSize.minHeight

    const normalizedSaved = normalizeTraySize(mergedToSave)
    if (!normalizedSaved)
      return

    const prevMap = (panelState.panelConfig.groupTraySizes && typeof panelState.panelConfig.groupTraySizes === 'object')
      ? panelState.panelConfig.groupTraySizes
      : {}

    panelState.panelConfig.groupTraySizes = {
      ...prevMap,
      [String(session.groupId)]: normalizedSaved,
    }
    panelState.recordState()
    scheduleCloudSave()
    options.onNotify('success', options.getMessages().resizeSaved)
  }

  function onResizePointerUp(ev: PointerEvent) {
    if (!resizeSession || ev.pointerId !== resizeSession.pointerId)
      return
    if (resizeSession.activated) {
      resizeSession.latestX = ev.clientX
      resizeSession.latestY = ev.clientY
    }
    finishTrayResize(false)
  }

  function onResizePointerCancel(ev: PointerEvent) {
    if (!resizeSession || ev.pointerId !== resizeSession.pointerId)
      return
    finishTrayResize(true)
  }

  function onResizeWindowBlur() {
    if (!resizeSession)
      return
    finishTrayResize(true)
  }

  function onResizeKeyDown(ev: KeyboardEvent) {
    if (ev.key === 'Escape' && resizeSession) {
      ev.preventDefault()
      finishTrayResize(true)
    }
  }

  function handleTrayResizePointerDown(groupId: number, axis: TrayResizeAxis, e: PointerEvent) {
    if (!isValidGroupId(groupId))
      return
    if (!options.canEditTray.value)
      return
    if (!isPrimaryPointer(e))
      return
    if (isTrayDragging.value || isTrayResizing.value || dragSession !== null || resizeSession !== null)
      return
    if (isIconDraggingActive())
      return
    if (typeof document === 'undefined' || typeof window === 'undefined')
      return

    e.preventDefault()
    e.stopPropagation()

    const trayEl = document.querySelector<HTMLElement>(`.item-list[data-tray-group-id="${groupId}"]`)
    if (!trayEl)
      return

    const gridEl = (trayEl.closest('.groups-bento-grid') as HTMLElement | null)
      ?? document.querySelector<HTMLElement>('.groups-bento-grid')

    const trayRect = trayEl.getBoundingClientRect()
    const startWidth = trayRect.width
    const startHeight = trayRect.height
    if (startWidth <= 0 && startHeight <= 0)
      return

    const gridRect = gridEl?.getBoundingClientRect()
    const gridWidth = (gridRect && gridRect.width > 0) ? gridRect.width : Math.max(startWidth, 1)

    let gap = DEFAULT_GRID_GAP
    if (gridEl) {
      const computedStyle = window.getComputedStyle(gridEl)
      const parsedGap = Number.parseFloat(computedStyle.columnGap || computedStyle.gap || '')
      if (Number.isFinite(parsedGap) && parsedGap >= 0)
        gap = parsedGap
    }

    const colUnit = Math.max(1, (gridWidth + gap) / MAX_COL_SPAN)
    const existing = getSavedTraySize(groupId)
    const baseSize: Panel.GroupTraySizeConfig = existing ? { ...existing } : {}
    const startColSpan = Math.min(
      MAX_COL_SPAN,
      Math.max(MIN_COL_SPAN, Math.round((startWidth + gap) / colUnit)),
    )
    const startSnappedHeight = snapMinHeight(startHeight)

    resizeSession = {
      groupId,
      axis,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      latestX: e.clientX,
      latestY: e.clientY,
      startWidth,
      startHeight,
      startColSpan,
      startSnappedHeight,
      gap,
      colUnit,
      baseSize,
      activated: false,
    }

    attachResizeListeners()
  }

  function resetTraySize(groupId: number) {
    if (!isValidGroupId(groupId) || !options.canEditTray.value)
      return

    const key = String(groupId)
    const prevMap = panelState.panelConfig.groupTraySizes
    if (!prevMap || typeof prevMap !== 'object' || !(key in prevMap))
      return

    const nextMap: Record<string, Panel.GroupTraySizeConfig> = {}
    for (const [k, v] of Object.entries(prevMap)) {
      if (k !== key)
        nextMap[k] = v
    }

    panelState.panelConfig.groupTraySizes = nextMap
    panelState.recordState()
    scheduleCloudSave()
    options.onNotify('info', options.getMessages().resizeReset)
  }

  function resetAllTraySizes() {
    if (!options.canEditTray.value)
      return

    const prevMap = panelState.panelConfig.groupTraySizes
    if (!prevMap || typeof prevMap !== 'object' || Object.keys(prevMap).length === 0)
      return

    panelState.panelConfig.groupTraySizes = {}
    panelState.recordState()
    scheduleCloudSave()
    options.onNotify('info', options.getMessages().resizeReset)
  }

  onBeforeUnmount(() => {
    isUnmounted = true
    clearDragRaf()
    clearResizeRaf()
    clearDropTargetPulse()
    detachDragListeners()
    detachResizeListeners()

    const hasPendingCloudSave = cloudSaveTimer !== null
    clearCloudSaveTimer()
    if (hasPendingCloudSave) {
      const snapshotConfig: Panel.panelConfig = {
        ...panelState.panelConfig,
        groupTraySizes: panelState.panelConfig.groupTraySizes
          ? { ...panelState.panelConfig.groupTraySizes }
          : {},
      }
      void setUserConfig({ panel: snapshotConfig }).catch(() => {
        // Unmounting fire-and-forget flush
      })
    }

    dragSession = null
    resizeSession = null
    isTrayDragging.value = false
    draggingTrayGroupId.value = null
    dropTargetTrayGroupId.value = null
    isTrayResizing.value = false
    resizingTrayGroupId.value = null
    liveResizeSize.value = null
    resizeHudText.value = ''
    if (typeof document !== 'undefined') {
      document.body.classList.remove(BODY_DRAGGING_CLASS)
      document.body.classList.remove(BODY_RESIZING_CLASS)
    }
    restoreBodyInteractionStyle()
  })

  return {
    isTrayDragging: readonly(isTrayDragging),
    draggingTrayGroupId: readonly(draggingTrayGroupId),
    dropTargetTrayGroupId: readonly(dropTargetTrayGroupId),
    isTrayResizing: readonly(isTrayResizing),
    resizingTrayGroupId: readonly(resizingTrayGroupId),
    resizeHudText: readonly(resizeHudText),
    hasCustomTraySize,
    getTrayCustomStyle,
    handleTrayHeaderPointerDown,
    handleTrayResizePointerDown,
    resetTraySize,
    resetAllTraySizes,
  }
}

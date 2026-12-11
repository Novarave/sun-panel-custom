import type { ComputedRef, Ref } from 'vue'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { saveLayout } from '@/api/panel/itemIcon'

export interface FreeIconDragOptions {
  items: Ref<Panel.ItemGroupCardCacheData[]>
  filterItems: Ref<Panel.ItemGroupCardCacheData[]>
  canFreeDrag: ComputedRef<boolean>
  bentoPlan: ComputedRef<Record<number, string>>
  activeGroupFilter: Ref<number | 'ALL'>
  onApplyFilter: () => void
  onReload: () => Promise<void>
  onCacheSync: (nextItems: Panel.ItemGroupCardCacheData[]) => void
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void
  getMessages: () => { moved: string; saved: string; failed: string }
}

interface GroupSnapshot {
  groupId: number
  items: Panel.ItemInfo[]
}

const PRESS_CANCEL_DISTANCE = 6
const PRESS_VISUAL_DELAY_MS = 130
const LONG_PRESS_SUPPRESS_MS = 235
const BENTO_UNFREEZE_DELAY_MS = 180
const NAV_HOVER_EXPAND_DELAY_MS = 320
const INTERACTIVE_IGNORE_SELECTOR = '.not-drag, button, input, textarea, select, [contenteditable="true"]'

function parseGroupId(el: unknown): number {
  if (!el || typeof el !== 'object')
    return 0
  const htmlEl = el as HTMLElement
  const raw = htmlEl.dataset?.groupId ?? htmlEl.getAttribute?.('data-group-id')
  const parsed = Number(raw)
  return (Number.isFinite(parsed) && parsed > 0) ? parsed : 0
}

function findGroupById(
  groups: Panel.ItemGroupCardCacheData[] | undefined,
  groupId: number,
): Panel.ItemGroupCardCacheData | undefined {
  if (!groups || !groupId)
    return undefined
  return groups.find(g => g.id === groupId)
}

export function useFreeIconDrag(options: FreeIconDragOptions) {
  const isDragging = ref(false)
  const activeDropGroupId = ref<number | null>(null)
  const pressingItemId = ref<number | null>(null)
  const dragChosenItemId = ref<number | null>(null)
  const isSavingLayout = ref(false)

  const frozenBentoPlan = ref<Record<number, string> | null>(null)
  const effectiveBentoPlan = computed<Record<number, string>>(() => {
    return frozenBentoPlan.value ?? options.bentoPlan.value
  })

  let unfreezeTimer: ReturnType<typeof setTimeout> | null = null
  let navHoverTimer: ReturnType<typeof setTimeout> | null = null
  let pressVisualTimer: ReturnType<typeof setTimeout> | null = null
  let lastPointerType = 'mouse'
  let suppressClickUntil = 0
  let dragDidStart = false
  let isCurrentQuickSort = false
  let pendingPressItemId: number | null = null
  let pressStartX = 0
  let pressStartY = 0
  let pressStartAt = 0
  let pressListenersBound = false
  let rollbackSnapshot: GroupSnapshot[] | null = null
  let persistQueue: Promise<void> = Promise.resolve()
  let pendingPersistCount = 0
  let dragSeq = 0
  let hadChainedFailure = false
  let isUnmounted = false

  function clearUnfreezeTimer() {
    if (unfreezeTimer !== null) {
      clearTimeout(unfreezeTimer)
      unfreezeTimer = null
    }
  }

  function clearNavHoverTimer() {
    if (navHoverTimer !== null) {
      clearTimeout(navHoverTimer)
      navHoverTimer = null
    }
  }

  function clearPressVisualTimer() {
    if (pressVisualTimer !== null) {
      clearTimeout(pressVisualTimer)
      pressVisualTimer = null
    }
  }

  function isGroupQuickSort(groupId: number): boolean {
    if (!groupId)
      return false
    const group = findGroupById(options.filterItems.value, groupId)
      ?? findGroupById(options.items.value, groupId)
    return Boolean(group?.sortStatus)
  }

  function resolveQuickSortByEvent(itemId: number, e: PointerEvent): boolean {
    const currentEl = e.currentTarget as HTMLElement | null
    const targetEl = e.target as HTMLElement | null
    const groupEl = currentEl?.closest?.('[data-group-id]') ?? targetEl?.closest?.('[data-group-id]')
    const groupId = parseGroupId(groupEl)
    if (groupId)
      return isGroupQuickSort(groupId)

    const sources = [options.filterItems.value, options.items.value]
    for (const groups of sources) {
      for (const group of groups || []) {
        if ((group.items || []).some(it => it.id === itemId))
          return Boolean(group.sortStatus)
      }
    }
    return false
  }

  function detachPressListeners() {
    if (!pressListenersBound || typeof window === 'undefined')
      return
    window.removeEventListener('pointermove', onWindowPointerMove)
    window.removeEventListener('pointerup', onWindowPointerEnd)
    window.removeEventListener('pointercancel', onWindowPointerEnd)
    pressListenersBound = false
  }

  function clearPressState() {
    clearPressVisualTimer()
    pendingPressItemId = null
    pressingItemId.value = null
    detachPressListeners()
  }

  function onWindowPointerMove(e: PointerEvent) {
    if (pressingItemId.value === null && pressVisualTimer === null)
      return
    const dx = e.clientX - pressStartX
    const dy = e.clientY - pressStartY
    if (Math.hypot(dx, dy) > PRESS_CANCEL_DISTANCE)
      clearPressState()
  }

  function onWindowPointerEnd() {
    clearPressState()
  }

  function attachPressListeners() {
    if (pressListenersBound || typeof window === 'undefined')
      return
    window.addEventListener('pointermove', onWindowPointerMove, { passive: true })
    window.addEventListener('pointerup', onWindowPointerEnd, { passive: true })
    window.addEventListener('pointercancel', onWindowPointerEnd, { passive: true })
    pressListenersBound = true
  }

  function captureSnapshot(): GroupSnapshot[] {
    const source = options.items.value.length > 0 ? options.items.value : options.filterItems.value
    return (source || [])
      .filter(g => typeof g.id === 'number' && g.id > 0)
      .map(g => ({
        groupId: g.id as number,
        items: (g.items || []).map(item => ({ ...item })),
      }))
  }

  function restoreSnapshot(snapshot: GroupSnapshot[]) {
    const byGroupId = new Map<number, Panel.ItemInfo[]>()
    for (const entry of snapshot)
      byGroupId.set(entry.groupId, entry.items.map(item => ({ ...item })))

    for (const group of options.items.value || []) {
      if (typeof group.id === 'number' && byGroupId.has(group.id))
        group.items = byGroupId.get(group.id)!
    }
  }

  function resolveEventItemId(evt: any, fallbackId: number | null): number | null {
    const rawAttr = evt?.item?.dataset?.itemId ?? evt?.item?.getAttribute?.('data-item-id')
    if (rawAttr !== undefined && rawAttr !== null && rawAttr !== '') {
      const parsed = Number(rawAttr)
      if (Number.isFinite(parsed) && parsed > 0)
        return parsed
    }

    const fromGroupId = parseGroupId(evt?.from)
    const idx = typeof evt?.oldDraggableIndex === 'number' ? evt.oldDraggableIndex : evt?.oldIndex
    if (fromGroupId && typeof idx === 'number' && idx >= 0) {
      const group = findGroupById(options.filterItems.value, fromGroupId)
        ?? findGroupById(options.items.value, fromGroupId)
      const itemId = group?.items?.[idx]?.id
      if (typeof itemId === 'number' && itemId > 0)
        return itemId
    }

    return fallbackId
  }

  function scrollGroupTrayIntoView(groupId: number) {
    if (typeof document === 'undefined')
      return
    const group = findGroupById(options.items.value, groupId)
    const dragContainer = document.querySelector(`[data-group-id="${groupId}"]`)
    const targetEl = (dragContainer?.closest('section') as HTMLElement | null)
      ?? (dragContainer as HTMLElement | null)
      ?? (group?.onlyName ? document.getElementById(`item-group-${group.onlyName}`) : null)
      ?? document.getElementById(`item-group-${groupId}`)

    if (targetEl)
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  function syncAffectedGroupsFromFilter(affectedGroupIds: number[]) {
    if (options.items.value === options.filterItems.value)
      return

    if (options.items.value.length === 0 && options.filterItems.value.length > 0) {
      options.items.value = options.filterItems.value.map(g => ({
        ...g,
        items: [...(g.items || [])],
      }))
      return
    }

    const filterGroupMap = new Map<number, Panel.ItemGroupCardCacheData>()
    const allFilterAffectedIds = new Set<number>()
    for (const gid of affectedGroupIds) {
      const fg = findGroupById(options.filterItems.value, gid)
      if (fg) {
        filterGroupMap.set(gid, fg)
        for (const it of fg.items || []) {
          if (typeof it.id === 'number' && it.id > 0)
            allFilterAffectedIds.add(it.id)
        }
      }
    }

    for (const gid of affectedGroupIds) {
      const fg = filterGroupMap.get(gid)
      const mg = findGroupById(options.items.value, gid)
      if (!fg || !mg || mg.items === fg.items)
        continue

      const nextVisible = [...(fg.items || [])]
      const hiddenTail = (mg.items || []).filter(
        it => typeof it.id !== 'number' || !allFilterAffectedIds.has(it.id),
      )
      mg.items = [...nextVisible, ...hiddenTail]
    }
  }

  function flushDeferredReloadIfNeeded() {
    if (!isUnmounted && hadChainedFailure && pendingPersistCount === 0 && !isDragging.value) {
      hadChainedFailure = false
      options.onReload().catch(() => {
        // Reload errors are reported by the caller's own handler
      })
    }
  }

  function enqueuePersist(
    batches: Panel.ItemIconGroupLayoutBatch[],
    snapshot: GroupSnapshot[] | null,
    seq: number,
    isCrossGroup: boolean,
  ): Promise<boolean> {
    pendingPersistCount += 1
    isSavingLayout.value = true

    const task = persistQueue.then(async () => {
      let ok = false
      try {
        const res = await saveLayout<null>({ groups: batches })
        if (res && res.code !== 0)
          throw new Error(res.msg || 'saveLayout failed')

        ok = true
        if (!isUnmounted) {
          const msgs = options.getMessages()
          options.onNotify('success', isCrossGroup ? msgs.moved : msgs.saved)
        }
      }
      catch {
        if (!isUnmounted) {
          const msgs = options.getMessages()
          options.onNotify('error', msgs.failed)

          const hasNewerQueued = pendingPersistCount > 1 || dragSeq !== seq || isDragging.value
          if (!hasNewerQueued && !hadChainedFailure && snapshot) {
            restoreSnapshot(snapshot)
            options.onApplyFilter()
            options.onCacheSync(options.items.value)
          }
          else {
            hadChainedFailure = true
          }
        }
      }
      finally {
        pendingPersistCount = Math.max(0, pendingPersistCount - 1)
        if (!isUnmounted && pendingPersistCount === 0)
          isSavingLayout.value = false
      }

      if (!isUnmounted && hadChainedFailure && pendingPersistCount === 0 && !isDragging.value) {
        hadChainedFailure = false
        try {
          await options.onReload()
        }
        catch {
          // Reload errors are reported by the caller's own handler
        }
      }

      return ok
    })

    persistQueue = task.then(() => undefined, () => undefined)
    return task
  }

  function handleCardPointerDown(itemId: number, e: PointerEvent) {
    if (isDragging.value)
      return
    lastPointerType = e.pointerType || 'mouse'
    clearPressState()
    pressStartAt = 0
    isCurrentQuickSort = false
    if (!options.canFreeDrag.value)
      return
    if (e.pointerType !== 'touch' && e.button !== 0)
      return

    const target = e.target as HTMLElement | null
    if (target && target.closest(INTERACTIVE_IGNORE_SELECTOR))
      return

    isCurrentQuickSort = resolveQuickSortByEvent(itemId, e)
    pressStartX = e.clientX
    pressStartY = e.clientY
    pressStartAt = performance.now()
    pendingPressItemId = itemId
    if (!isCurrentQuickSort) {
      attachPressListeners()
      pressVisualTimer = setTimeout(() => {
        pressVisualTimer = null
        if (pendingPressItemId === itemId && !isDragging.value)
          pressingItemId.value = itemId
      }, PRESS_VISUAL_DELAY_MS)
    }
  }

  function handleCardClickCapture(e: MouseEvent) {
    if (isDragging.value || performance.now() < suppressClickUntil) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  function handleCardContextMenuCapture(e: MouseEvent) {
    if (
      lastPointerType === 'touch'
      && (pressingItemId.value !== null || pressVisualTimer !== null || isDragging.value || performance.now() < suppressClickUntil)
    ) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  function handleNavPillPointerEnter(groupId: number | 'ALL') {
    clearNavHoverTimer()
    if (!isDragging.value)
      return
    if (options.activeGroupFilter.value === 'ALL' && groupId === 'ALL')
      return

    navHoverTimer = setTimeout(async () => {
      navHoverTimer = null
      if (isUnmounted || !isDragging.value)
        return
      if (options.activeGroupFilter.value !== 'ALL') {
        options.activeGroupFilter.value = 'ALL'
        await nextTick()
      }
      if (!isUnmounted && groupId !== 'ALL')
        scrollGroupTrayIntoView(groupId)
    }, NAV_HOVER_EXPAND_DELAY_MS)
  }

  function handleNavPillPointerLeave() {
    clearNavHoverTimer()
  }

  function onDragChoose(evt: any) {
    const prevPressId = pressingItemId.value ?? pendingPressItemId
    const fromGroupId = parseGroupId(evt?.from)
    if (fromGroupId)
      isCurrentQuickSort = isGroupQuickSort(fromGroupId)
    clearPressState()
    dragChosenItemId.value = resolveEventItemId(evt, prevPressId)
    dragDidStart = false
  }

  function onDragUnchoose(evt?: any) {
    const fromGroupId = parseGroupId(evt?.from)
    const quickSort = isCurrentQuickSort || isGroupQuickSort(fromGroupId)
    if (dragDidStart || (!quickSort && pressStartAt > 0 && performance.now() - pressStartAt >= LONG_PRESS_SUPPRESS_MS))
      suppressClickUntil = performance.now() + 260
    pressStartAt = 0
    isCurrentQuickSort = false
    dragChosenItemId.value = null
  }

  function onDragStart(evt: any) {
    clearPressState()
    clearUnfreezeTimer()
    dragDidStart = true
    isDragging.value = true
    dragSeq += 1
    frozenBentoPlan.value = { ...(frozenBentoPlan.value ?? options.bentoPlan.value) }
    rollbackSnapshot = captureSnapshot()
    if (dragChosenItemId.value === null)
      dragChosenItemId.value = resolveEventItemId(evt, null)
    const fromGroupId = parseGroupId(evt?.from)
    activeDropGroupId.value = fromGroupId || null
    if (typeof document !== 'undefined')
      document.body.classList.add('sp-is-dragging')
  }

  function onDragMove(evt: any): boolean {
    const toGroupId = parseGroupId(evt?.to)
    activeDropGroupId.value = toGroupId || null
    return true
  }

  async function onDragEnd(evt: any) {
    suppressClickUntil = performance.now() + 300
    pressStartAt = 0
    isCurrentQuickSort = false
    dragDidStart = false
    isDragging.value = false
    activeDropGroupId.value = null
    dragChosenItemId.value = null
    clearPressState()
    clearNavHoverTimer()
    if (typeof document !== 'undefined')
      document.body.classList.remove('sp-is-dragging')

    clearUnfreezeTimer()
    unfreezeTimer = setTimeout(() => {
      if (!isUnmounted)
        frozenBentoPlan.value = null
      unfreezeTimer = null
    }, BENTO_UNFREEZE_DELAY_MS)

    const snapshotForThisDrag = rollbackSnapshot
    rollbackSnapshot = null
    const seqForThisDrag = dragSeq

    await nextTick()
    if (isUnmounted)
      return

    const fromGroupId = parseGroupId(evt?.from)
    const toGroupId = parseGroupId(evt?.to)

    if (!fromGroupId || !toGroupId || (fromGroupId === toGroupId && evt?.oldIndex === evt?.newIndex)) {
      flushDeferredReloadIfNeeded()
      return
    }

    const isCrossGroup = fromGroupId !== toGroupId
    const affectedGroupIds = isCrossGroup ? [fromGroupId, toGroupId] : [fromGroupId]

    syncAffectedGroupsFromFilter(affectedGroupIds)

    if (isCrossGroup) {
      const fromGroup = findGroupById(options.items.value, fromGroupId)
        ?? findGroupById(options.filterItems.value, fromGroupId)
      const toGroup = findGroupById(options.items.value, toGroupId)
        ?? findGroupById(options.filterItems.value, toGroupId)
      if (fromGroup?.items && toGroup?.items) {
        const toIds = new Set<number>()
        for (const it of toGroup.items) {
          if (typeof it.id === 'number' && it.id > 0)
            toIds.add(it.id)
        }
        if (toIds.size > 0) {
          const dedupedFrom = fromGroup.items.filter(it => typeof it.id !== 'number' || !toIds.has(it.id))
          if (dedupedFrom.length !== fromGroup.items.length)
            fromGroup.items = dedupedFrom
        }
      }
    }

    const batches: Panel.ItemIconGroupLayoutBatch[] = []
    const seenAcrossBatches = new Set<number>()

    for (const gid of affectedGroupIds) {
      const group = findGroupById(options.items.value, gid)
        ?? findGroupById(options.filterItems.value, gid)
      if (!group)
        continue
      if (!Array.isArray(group.items))
        group.items = []

      const sortItems: Common.SortItemRequest[] = []
      const cleanedItems: Panel.ItemInfo[] = []
      for (let idx = 0; idx < group.items.length; idx++) {
        const item = group.items[idx]
        if (typeof item.id === 'number' && item.id > 0) {
          if (seenAcrossBatches.has(item.id))
            continue
          seenAcrossBatches.add(item.id)
        }
        const nextSort = cleanedItems.length + 1
        item.itemIconGroupId = gid
        item.sort = nextSort
        cleanedItems.push(item)
        if (typeof item.id === 'number' && item.id > 0) {
          sortItems.push({
            id: item.id,
            sort: nextSort,
          })
        }
      }
      if (cleanedItems.length !== group.items.length)
        group.items = cleanedItems

      batches.push({
        itemIconGroupId: gid,
        sortItems,
      })
    }

    if (batches.length === 0) {
      flushDeferredReloadIfNeeded()
      return
    }

    options.onCacheSync(options.items.value)
    if (options.filterItems.value !== options.items.value)
      options.onApplyFilter()

    await enqueuePersist(batches, snapshotForThisDrag, seqForThisDrag, isCrossGroup)
  }

  async function commitGroupSort(groupId: number): Promise<boolean> {
    if (!groupId)
      return false

    syncAffectedGroupsFromFilter([groupId])

    const group = findGroupById(options.items.value, groupId)
      ?? findGroupById(options.filterItems.value, groupId)
    if (!group)
      return false

    const list = group.items || []
    const sortItems: Common.SortItemRequest[] = []
    for (let idx = 0; idx < list.length; idx++) {
      const item = list[idx]
      item.itemIconGroupId = groupId
      item.sort = idx + 1
      if (typeof item.id === 'number' && item.id > 0) {
        sortItems.push({
          id: item.id,
          sort: idx + 1,
        })
      }
    }

    options.onCacheSync(options.items.value)
    if (options.filterItems.value !== options.items.value)
      options.onApplyFilter()

    return enqueuePersist([{ itemIconGroupId: groupId, sortItems }], null, dragSeq, false)
  }

  onBeforeUnmount(() => {
    isUnmounted = true
    clearUnfreezeTimer()
    clearNavHoverTimer()
    clearPressVisualTimer()
    clearPressState()
    pressStartAt = 0
    isCurrentQuickSort = false
    dragDidStart = false
    isDragging.value = false
    activeDropGroupId.value = null
    dragChosenItemId.value = null
    frozenBentoPlan.value = null
    if (typeof document !== 'undefined')
      document.body.classList.remove('sp-is-dragging')
  })

  return {
    isDragging,
    activeDropGroupId,
    pressingItemId,
    dragChosenItemId,
    isSavingLayout,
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
    commitGroupSort,
  }
}

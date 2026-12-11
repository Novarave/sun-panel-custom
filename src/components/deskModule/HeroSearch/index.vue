<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ItemIcon, SvgIcon } from '@/components/common'
import SearchBoxSetting from '@/components/deskModule/SearchBox/SearchBoxSetting.vue'
import { PanelStateNetworkModeEnum } from '@/enums'
import { VisitMode } from '@/enums/auth'
import type { SearchEngineItem } from '@/hooks/useSearchEngines'
import { LOCAL_ENGINE_ID, useSearchEngines } from '@/hooks/useSearchEngines'
import { useAppStore, useAuthStore, usePanelState } from '@/store'

interface FlattenedItem {
  groupTitle: string
  item: Panel.ItemInfo
}

type SuggestEntry =
  | { type: 'direct'; key: string; url: string; displayUrl: string }
  | { type: 'web'; key: string; engine: SearchEngineItem; query: string }
  | { type: 'item'; key: string; groupTitle: string; item: Panel.ItemInfo }

const props = withDefaults(defineProps<{
  modelValue: string
  groups: Panel.ItemGroupCardCacheData[]
  syncFilterHome?: boolean
}>(), {
  syncFilterHome: true,
})

const emit = defineEmits<{
  (e: 'update:modelValue', val: string): void
  (e: 'open-item', item: Panel.ItemInfo): void
  (e: 'open-command', keyword: string): void
}>()

const appStore = useAppStore()
const authStore = useAuthStore()
const panelState = usePanelState()

const {
  allWebEngines,
  currentEngine,
  currentEngineId,
  isLocalOnlyMode,
  newWindowOpen,
  includeLocalSuggestions,
  selectEngine,
  cycleEngine,
  setNewWindowOpen,
  setIncludeLocalSuggestions,
  loadCloudSearchConfig,
  openWebSearch,
  openDirectUrl,
  resolveDirectUrl,
  matchShortcutPrefix,
} = useSearchEngines()

const rootRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const suggestListRef = ref<HTMLElement | null>(null)

const inputText = ref(props.modelValue || '')
const isFocused = ref(false)
const isComposing = ref(false)
const engineMenuOpen = ref(false)
const suggestOpen = ref(false)
const settingVisible = ref(false)
const activeIndex = ref(0)
const switchToastText = ref('')
const brokenIconIds = ref<Record<string, boolean>>({})

let switchToastTimer: ReturnType<typeof setTimeout> | null = null

const isEnglish = computed(() => appStore.language === 'en-US')
const isLoginMode = computed(() => authStore.visitMode === VisitMode.VISIT_MODE_LOGIN)

const trimmedInput = computed(() => inputText.value.trim())

const currentModeLabel = computed(() => {
  if (isLocalOnlyMode.value)
    return isEnglish.value ? 'Apps' : '站内'
  return currentEngine.value.shortTitle || currentEngine.value.title
})

const inputPlaceholder = computed(() => {
  if (isLocalOnlyMode.value) {
    return isEnglish.value
      ? 'Filter local apps, groups, or URLs...'
      : '筛选站内应用、分组或网址...'
  }
  const name = currentEngine.value.title
  return isEnglish.value
    ? `Search the web with ${name}, or enter a URL...`
    : `使用 ${name} 搜索全网，输入网址直达...`
})

const directUrl = computed(() => resolveDirectUrl(trimmedInput.value))

const quickSwitchEngines = computed<SearchEngineItem[]>(() => {
  return allWebEngines.value
    .filter(e => e.id !== currentEngine.value.id)
    .slice(0, 3)
})

const allItems = computed<FlattenedItem[]>(() => {
  const list: FlattenedItem[] = []
  for (const g of props.groups || []) {
    const groupTitle = g.title || (isEnglish.value ? 'Ungrouped' : '未分组')
    for (const item of g.items || []) {
      list.push({
        groupTitle,
        item,
      })
    }
  }
  return list
})

const matchedLocalItems = computed<FlattenedItem[]>(() => {
  // 默认彻底关闭站内本地应用联想：0 条本地卡片混入下拉
  if (!includeLocalSuggestions.value)
    return []
  const kw = trimmedInput.value.toLowerCase()
  if (!kw)
    return []
  // 站内模式始终匹配；互联网模式在 syncFilterHome !== false 时同时展示下拉联想匹配
  if (!isLocalOnlyMode.value && props.syncFilterHome === false)
    return []

  const exactOrPrefix: FlattenedItem[] = []
  const others: FlattenedItem[] = []

  for (const entry of allItems.value) {
    const title = (entry.item.title || '').toLowerCase()
    const groupTitle = entry.groupTitle.toLowerCase()
    const url = (entry.item.url || '').toLowerCase()
    const lanUrl = (entry.item.lanUrl || '').toLowerCase()
    const desc = (entry.item.description || '').toLowerCase()

    if (
      title.includes(kw)
      || groupTitle.includes(kw)
      || url.includes(kw)
      || lanUrl.includes(kw)
      || desc.includes(kw)
    ) {
      if (title.startsWith(kw))
        exactOrPrefix.push(entry)
      else
        others.push(entry)
    }
  }

  return [...exactOrPrefix, ...others].slice(0, 6)
})

const suggestEntries = computed<SuggestEntry[]>(() => {
  const q = trimmedInput.value
  if (!q)
    return []

  const list: SuggestEntry[] = []

  if (!isLocalOnlyMode.value) {
    if (directUrl.value) {
      list.push({
        type: 'direct',
        key: `direct:${directUrl.value}`,
        url: directUrl.value,
        displayUrl: directUrl.value.replace(/^https?:\/\//i, ''),
      })
    }

    list.push({
      type: 'web',
      key: `web:${currentEngine.value.id}`,
      engine: currentEngine.value,
      query: q,
    })

    for (let i = 0; i < matchedLocalItems.value.length; i++) {
      const entry = matchedLocalItems.value[i]
      list.push({
        type: 'item',
        key: `item:${entry.groupTitle}:${entry.item.id || i}`,
        groupTitle: entry.groupTitle,
        item: entry.item,
      })
    }
    return list
  }

  // 「仅站内筛选」模式：站内匹配优先，同时保留网址直达与网页搜索兜底行
  for (let i = 0; i < matchedLocalItems.value.length; i++) {
    const entry = matchedLocalItems.value[i]
    list.push({
      type: 'item',
      key: `item:${entry.groupTitle}:${entry.item.id || i}`,
      groupTitle: entry.groupTitle,
      item: entry.item,
    })
  }

  if (directUrl.value) {
    list.push({
      type: 'direct',
      key: `direct:${directUrl.value}`,
      url: directUrl.value,
      displayUrl: directUrl.value.replace(/^https?:\/\//i, ''),
    })
  }

  list.push({
    type: 'web',
    key: `web:${currentEngine.value.id}`,
    engine: currentEngine.value,
    query: q,
  })

  return list
})

const showSuggestDropdown = computed(() => {
  return isFocused.value
    && suggestOpen.value
    && !engineMenuOpen.value
    && trimmedInput.value.length > 0
    && suggestEntries.value.length > 0
})

const directEntry = computed(() => suggestEntries.value.find(e => e.type === 'direct') as Extract<SuggestEntry, { type: 'direct' }> | undefined)
const webEntry = computed(() => suggestEntries.value.find(e => e.type === 'web') as Extract<SuggestEntry, { type: 'web' }> | undefined)
const itemEntries = computed(() => suggestEntries.value.filter(e => e.type === 'item') as Extract<SuggestEntry, { type: 'item' }>[])

function getEntryIndex(key: string): number {
  return suggestEntries.value.findIndex(e => e.key === key)
}

function getDisplayUrl(item: Panel.ItemInfo): string {
  const raw = (panelState.networkMode === PanelStateNetworkModeEnum.lan && item.lanUrl)
    ? item.lanUrl
    : item.url
  return (raw || '').replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

function showSwitchToast(label: string) {
  switchToastText.value = label
  if (switchToastTimer)
    clearTimeout(switchToastTimer)
  switchToastTimer = setTimeout(() => {
    switchToastText.value = ''
    switchToastTimer = null
  }, 1150)
}

function markIconBroken(id: string) {
  brokenIconIds.value = { ...brokenIconIds.value, [id]: true }
}

function hasUsableIcon(eng: SearchEngineItem): boolean {
  return Boolean(eng.iconSrc) && !brokenIconIds.value[eng.id]
}

function isGithubIconFallback(eng: SearchEngineItem): boolean {
  return eng.id === 'github' && !hasUsableIcon(eng)
}

function syncHomeFilter(val: string) {
  // 仅当显式开启本地联想且处于「仅站内筛选」模式时才联动过滤首页卡片墙；默认绝不向父组件 emit 非空过滤词
  if (includeLocalSuggestions.value && isLocalOnlyMode.value)
    emit('update:modelValue', val)
  else if (props.modelValue !== '')
    emit('update:modelValue', '')
}

function resetAfterAction(blurInput = false) {
  inputText.value = ''
  suggestOpen.value = false
  engineMenuOpen.value = false
  activeIndex.value = 0
  if (props.modelValue !== '')
    emit('update:modelValue', '')
  if (blurInput) {
    isFocused.value = false
    inputRef.value?.blur()
  }
}

function handleCompositionStart() {
  isComposing.value = true
}

function handleCompositionEnd(e: CompositionEvent) {
  isComposing.value = false
  handleInput(e)
}

function handleInput(e?: Event) {
  const inputEvt = e as InputEvent | undefined
  const composing = Boolean(inputEvt?.isComposing) || isComposing.value
  if (!composing) {
    const matched = matchShortcutPrefix(inputText.value)
    if (matched) {
      selectEngine(matched.engineId)
      inputText.value = matched.stripped
      showSwitchToast(matched.engine.shortTitle || matched.engine.title)
      if (props.modelValue !== '')
        emit('update:modelValue', '')
    }
  }

  activeIndex.value = 0
  suggestOpen.value = Boolean(inputText.value.trim())
  syncHomeFilter(inputText.value)
}

function handleFocus() {
  isFocused.value = true
  if (trimmedInput.value)
    suggestOpen.value = true
}

function handleToggleEngineMenu() {
  engineMenuOpen.value = !engineMenuOpen.value
  if (engineMenuOpen.value)
    suggestOpen.value = false
}

function handleSelectEngine(id: string) {
  selectEngine(id)
  engineMenuOpen.value = false
  activeIndex.value = 0
  if (id === LOCAL_ENGINE_ID && includeLocalSuggestions.value)
    emit('update:modelValue', inputText.value)
  else if (props.modelValue !== '')
    emit('update:modelValue', '')

  nextTick(() => {
    inputRef.value?.focus()
    if (trimmedInput.value)
      suggestOpen.value = true
  })
}

function handleToggleLocalSuggestions() {
  const next = !includeLocalSuggestions.value
  setIncludeLocalSuggestions(next)
  if (!next && props.modelValue !== '')
    emit('update:modelValue', '')
}

function handleOpenSettingModal() {
  engineMenuOpen.value = false
  suggestOpen.value = false
  settingVisible.value = true
}

function handleClear() {
  inputText.value = ''
  activeIndex.value = 0
  suggestOpen.value = false
  if (props.modelValue !== '')
    emit('update:modelValue', '')
  nextTick(() => {
    inputRef.value?.focus()
  })
}

function setActiveByEntry(entry?: SuggestEntry) {
  if (!entry)
    return
  const idx = getEntryIndex(entry.key)
  if (idx !== -1)
    activeIndex.value = idx
}

function markWebEntryIconBroken(entry?: Extract<SuggestEntry, { type: 'web' }>) {
  if (entry)
    markIconBroken(entry.engine.id)
}

function executeEntry(entry?: SuggestEntry) {
  if (!entry)
    return
  if (entry.type === 'direct') {
    openDirectUrl(entry.url)
    resetAfterAction(false)
    return
  }
  if (entry.type === 'web') {
    openWebSearch(entry.query, entry.engine)
    resetAfterAction(false)
    return
  }
  const targetItem = entry.item
  resetAfterAction(false)
  // eslint-disable-next-line vue/custom-event-name-casing
  emit('open-item', targetItem)
}

function triggerQuickEngine(engine: SearchEngineItem) {
  const q = trimmedInput.value
  if (!q)
    return
  // 快捷迷你引擎按钮直接用该引擎搜当前词，不更改用户默认引擎
  openWebSearch(q, engine)
  resetAfterAction(false)
}

function handleSubmit() {
  const q = trimmedInput.value
  if (!q) {
    inputRef.value?.focus()
    return
  }

  // 若下拉面板处于展开状态，优先执行当前键盘/鼠标高亮项
  if (showSuggestDropdown.value) {
    const selected = suggestEntries.value[activeIndex.value]
    if (selected) {
      executeEntry(selected)
      return
    }
  }

  if (isLocalOnlyMode.value && includeLocalSuggestions.value) {
    if (matchedLocalItems.value.length > 0) {
      const firstItem = matchedLocalItems.value[0].item
      resetAfterAction(false)
      // eslint-disable-next-line vue/custom-event-name-casing
      emit('open-item', firstItem)
      return
    }
    // 站内 0 匹配时自动降级为默认互联网引擎直搜，绝不无反应
    openWebSearch(q)
    resetAfterAction(false)
    return
  }

  // 互联网模式下直接打开网页搜索（若为网址则直达）
  openWebSearch(q)
  resetAfterAction(false)
}

function scrollActiveSuggestIntoView() {
  nextTick(() => {
    const container = suggestListRef.value
    if (!container)
      return
    const activeEl = container.querySelector<HTMLElement>('.sp-hero-suggest-row.is-active')
    activeEl?.scrollIntoView({ block: 'nearest' })
  })
}

function handleKeyDown(e: KeyboardEvent) {
  // 严格兼容中文 / 日文 IME 选词回车（含 Safari keyCode 229）
  if (e.isComposing || isComposing.value || e.keyCode === 229)
    return

  if (e.key === 'Tab') {
    e.preventDefault()
    const switched = cycleEngine(e.shiftKey)
    const label = switched.isLocal
      ? (isEnglish.value ? 'Apps Filter' : '站内筛选')
      : switched.title
    showSwitchToast(label)
    activeIndex.value = 0
    if (switched.isLocal && includeLocalSuggestions.value)
      emit('update:modelValue', inputText.value)
    else if (props.modelValue !== '')
      emit('update:modelValue', '')
    return
  }

  if (e.key === 'Escape') {
    e.preventDefault()
    if (engineMenuOpen.value) {
      engineMenuOpen.value = false
      return
    }
    resetAfterAction(true)
    return
  }

  if (e.key === 'ArrowDown') {
    if (suggestEntries.value.length > 0) {
      e.preventDefault()
      suggestOpen.value = true
      engineMenuOpen.value = false
      activeIndex.value = (activeIndex.value + 1) % suggestEntries.value.length
      scrollActiveSuggestIntoView()
    }
    return
  }

  if (e.key === 'ArrowUp') {
    if (suggestEntries.value.length > 0) {
      e.preventDefault()
      suggestOpen.value = true
      engineMenuOpen.value = false
      activeIndex.value = (activeIndex.value - 1 + suggestEntries.value.length) % suggestEntries.value.length
      scrollActiveSuggestIntoView()
    }
    return
  }

  if (e.key === 'Enter') {
    e.preventDefault()
    handleSubmit()
  }
}

function handleOutsidePointerDown(e: PointerEvent) {
  const root = rootRef.value
  const target = e.target as Node | null
  if (!root || !target || root.contains(target))
    return
  engineMenuOpen.value = false
  suggestOpen.value = false
  isFocused.value = false
}

function handleGlobalSlashKey(e: KeyboardEvent) {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.keyCode === 229)
    return

  const target = e.target as HTMLElement | null
  if (
    target
    && (target.tagName === 'INPUT'
      || target.tagName === 'TEXTAREA'
      || target.tagName === 'SELECT'
      || target.isContentEditable)
  )
    return

  // 当前有模态框、抽屉、右侧外观检查器或 Spotlight 打开时不抢占焦点
  if (settingVisible.value)
    return
  if (document.querySelector('.n-modal-mask, .n-drawer-mask, .sp-cmd-backdrop, .sp-inspector-sheet'))
    return

  const input = inputRef.value
  if (!input)
    return

  e.preventDefault()
  engineMenuOpen.value = false
  input.focus()
  if (input.value)
    input.select()
}

watch(() => props.modelValue, (val) => {
  if (isLocalOnlyMode.value && includeLocalSuggestions.value && val !== inputText.value)
    inputText.value = val || ''
})

watch(isLocalOnlyMode, (localMode) => {
  if (localMode && includeLocalSuggestions.value)
    emit('update:modelValue', inputText.value)
  else if (props.modelValue !== '')
    emit('update:modelValue', '')
})

watch(includeLocalSuggestions, (enabled) => {
  if (!enabled && props.modelValue !== '')
    emit('update:modelValue', '')
})

watch(suggestEntries, (list) => {
  if (activeIndex.value >= list.length)
    activeIndex.value = 0
})

onMounted(() => {
  loadCloudSearchConfig()
  document.addEventListener('pointerdown', handleOutsidePointerDown)
  window.addEventListener('keydown', handleGlobalSlashKey)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleOutsidePointerDown)
  window.removeEventListener('keydown', handleGlobalSlashKey)
  if (switchToastTimer) {
    clearTimeout(switchToastTimer)
    switchToastTimer = null
  }
})
</script>

<template>
  <div
    ref="rootRef"
    class="sp-hero-search-root"
    :class="{ 'is-open': engineMenuOpen || showSuggestDropdown }"
  >
    <!-- 胶囊与下拉锚点容器：确保浮层紧贴主胶囊正下方 -->
    <div class="sp-hero-capsule-anchor">
      <!-- 主 Apple 液态毛玻璃搜索胶囊 -->
      <div
        class="sp-hero-capsule sp-glass-bar"
        :class="{
          'is-focused': isFocused || engineMenuOpen,
          'is-local-mode': isLocalOnlyMode,
        }"
      >
        <!-- 左侧搜索引擎切换芯片 -->
        <button
          type="button"
          class="sp-hero-engine-btn"
          :class="{ 'is-active': engineMenuOpen }"
          :title="isEnglish ? 'Switch search engine' : '切换搜索引擎与搜索偏好'"
          @mousedown.prevent
          @click="handleToggleEngineMenu"
        >
          <span class="sp-hero-engine-icon-wrap" :class="{ 'is-local': isLocalOnlyMode }">
            <template v-if="isLocalOnlyMode">
              <svg viewBox="0 0 20 20" fill="none" class="sp-hero-inline-svg" aria-hidden="true">
                <rect x="2.75" y="2.75" width="5.75" height="5.75" rx="1.6" stroke="currentColor" stroke-width="1.6" />
                <rect x="11.5" y="2.75" width="5.75" height="5.75" rx="1.6" stroke="currentColor" stroke-width="1.6" />
                <rect x="2.75" y="11.5" width="5.75" height="5.75" rx="1.6" stroke="currentColor" stroke-width="1.6" />
                <rect x="11.5" y="11.5" width="5.75" height="5.75" rx="1.6" stroke="currentColor" stroke-width="1.6" />
              </svg>
            </template>
            <img
              v-else-if="hasUsableIcon(currentEngine)"
              :src="currentEngine.iconSrc"
              :alt="currentEngine.title"
              class="sp-hero-engine-img"
              draggable="false"
              @error="markIconBroken(currentEngine.id)"
            >
            <svg
              v-else-if="isGithubIconFallback(currentEngine)"
              viewBox="0 0 24 24"
              fill="currentColor"
              class="sp-hero-github-svg"
              aria-hidden="true"
            >
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
            </svg>
            <span v-else class="sp-hero-engine-badge sp-mono">
              {{ currentEngine.badge || currentEngine.title.slice(0, 2).toUpperCase() }}
            </span>
          </span>

          <span class="sp-hero-engine-name">
            {{ currentModeLabel }}
          </span>

          <svg
            viewBox="0 0 16 16"
            fill="none"
            class="sp-hero-chevron"
            :class="{ 'is-rotated': engineMenuOpen }"
            aria-hidden="true"
          >
            <path
              d="M4.25 6.25L8 10L11.75 6.25"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>

        <!-- 核心搜索输入框 -->
        <input
          ref="inputRef"
          v-model="inputText"
          type="text"
          class="sp-hero-input"
          :placeholder="inputPlaceholder"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck="false"
          @focus="handleFocus"
          @compositionstart="handleCompositionStart"
          @compositionend="handleCompositionEnd"
          @input="handleInput"
          @keydown="handleKeyDown"
        >

        <!-- Tab / 快捷前缀瞬时切换轻提示 -->
        <Transition name="sp-hero-toast">
          <span v-if="switchToastText" class="sp-hero-switch-pill" aria-live="polite">
            {{ switchToastText }}
          </span>
        </Transition>

        <!-- 右侧纯净操作区：清空 + 蓝色强调搜索提交按钮 -->
        <div class="sp-hero-actions">
          <button
            v-if="inputText"
            type="button"
            class="sp-hero-icon-btn sp-hero-clear-btn"
            :title="$t('common.clear')"
            @mousedown.prevent
            @click="handleClear"
          >
            <SvgIcon icon="line-md:close-small" class="w-4 h-4" />
          </button>

          <button
            type="button"
            class="sp-hero-icon-btn sp-hero-submit-btn"
            :class="{ 'is-ready': Boolean(trimmedInput) }"
            :title="isLocalOnlyMode
              ? (isEnglish ? 'Open top match or search web' : '打开首个匹配或直搜网页')
              : (isEnglish ? `Search with ${currentEngine.title}` : `使用 ${currentEngine.title} 搜索`)"
            @mousedown.prevent
            @click="handleSubmit"
          >
            <SvgIcon icon="iconamoon:search-fill" class="w-4 h-4" />
          </button>
        </div>
      </div>

      <!-- 左侧搜索引擎切换毛玻璃浮层 -->
      <Transition name="sp-hero-pop">
        <div v-if="engineMenuOpen" class="sp-hero-engine-popover sp-scroll">
          <div class="sp-hero-pop-header">
            <span>{{ isEnglish ? 'Web Search Engines' : '互联网搜索引擎' }}</span>
            <span class="sp-hero-pop-tip sp-mono">Tab</span>
          </div>

          <div class="sp-hero-pop-list">
            <button
              v-for="eng in allWebEngines"
              :key="eng.id"
              type="button"
              class="sp-hero-pop-item"
              :class="{ 'is-selected': !isLocalOnlyMode && currentEngineId === eng.id }"
              @mousedown.prevent
              @click="handleSelectEngine(eng.id)"
            >
              <span class="sp-hero-engine-icon-wrap is-menu">
                <img
                  v-if="hasUsableIcon(eng)"
                  :src="eng.iconSrc"
                  :alt="eng.title"
                  class="sp-hero-engine-img"
                  draggable="false"
                  @error="markIconBroken(eng.id)"
                >
                <svg
                  v-else-if="isGithubIconFallback(eng)"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  class="sp-hero-github-svg"
                  aria-hidden="true"
                >
                  <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                </svg>
                <span v-else class="sp-hero-engine-badge sp-mono">
                  {{ eng.badge || eng.title.slice(0, 2).toUpperCase() }}
                </span>
              </span>

              <span class="sp-hero-pop-title">{{ eng.title }}</span>

              <span v-if="eng.shortcut" class="sp-hero-pop-shortcut sp-mono">
                {{ eng.shortcut }} ␣
              </span>

              <svg
                v-if="!isLocalOnlyMode && currentEngineId === eng.id"
                viewBox="0 0 16 16"
                fill="none"
                class="sp-hero-check"
                aria-hidden="true"
              >
                <path
                  d="M3.5 8.5L6.5 11.5L12.5 4.75"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </div>

          <!-- 仅在手动开启「同时联想站内本地应用」后展示仅站内筛选模式，避免默认干扰 -->
          <template v-if="includeLocalSuggestions">
            <div class="sp-hero-pop-divider" />

            <button
              type="button"
              class="sp-hero-pop-item"
              :class="{ 'is-selected': isLocalOnlyMode }"
              @mousedown.prevent
              @click="handleSelectEngine(LOCAL_ENGINE_ID)"
            >
              <span class="sp-hero-engine-icon-wrap is-menu is-local">
                <svg viewBox="0 0 20 20" fill="none" class="sp-hero-inline-svg" aria-hidden="true">
                  <rect x="2.75" y="2.75" width="5.75" height="5.75" rx="1.6" stroke="currentColor" stroke-width="1.6" />
                  <rect x="11.5" y="2.75" width="5.75" height="5.75" rx="1.6" stroke="currentColor" stroke-width="1.6" />
                  <rect x="2.75" y="11.5" width="5.75" height="5.75" rx="1.6" stroke="currentColor" stroke-width="1.6" />
                  <rect x="11.5" y="11.5" width="5.75" height="5.75" rx="1.6" stroke="currentColor" stroke-width="1.6" />
                </svg>
              </span>
              <span class="sp-hero-pop-title-col">
                <span class="sp-hero-pop-title">{{ isEnglish ? 'Local Apps Only' : '仅站内筛选' }}</span>
                <span class="sp-hero-pop-sub">{{ isEnglish ? 'Filter dashboard cards directly' : '实时过滤首页应用卡片' }}</span>
              </span>
              <svg
                v-if="isLocalOnlyMode"
                viewBox="0 0 16 16"
                fill="none"
                class="sp-hero-check"
                aria-hidden="true"
              >
                <path
                  d="M3.5 8.5L6.5 11.5L12.5 4.75"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </template>

          <div class="sp-hero-pop-divider" />

          <!-- 底部偏好：新标签页打开 + 同时联想站内本地应用（默认关闭） + 管理自定义引擎 -->
          <div class="sp-hero-pop-footer">
            <button
              type="button"
              class="sp-hero-toggle-row"
              role="switch"
              :aria-checked="newWindowOpen"
              @mousedown.prevent
              @click="setNewWindowOpen(!newWindowOpen)"
            >
              <span class="sp-hero-toggle-label">
                {{ $t('deskModule.searchBox.openWithNewOpen') }}
              </span>
              <span class="sp-hero-switch" :class="{ 'is-on': newWindowOpen }">
                <span class="sp-hero-switch-knob" />
              </span>
            </button>

            <button
              type="button"
              class="sp-hero-toggle-row sp-hero-local-toggle"
              role="switch"
              :aria-checked="includeLocalSuggestions"
              @mousedown.prevent
              @click="handleToggleLocalSuggestions"
            >
              <span class="sp-hero-toggle-label">
                {{ isEnglish ? 'Local App Suggestions' : '同时联想站内本地应用' }}
              </span>
              <span class="sp-hero-switch" :class="{ 'is-on': includeLocalSuggestions }">
                <span class="sp-hero-switch-knob" />
              </span>
            </button>

            <button
              v-if="isLoginMode"
              type="button"
              class="sp-hero-manage-btn"
              @mousedown.prevent
              @click="handleOpenSettingModal"
            >
              <SvgIcon icon="ri:settings-4-line" class="w-3.5 h-3.5" />
              <span>{{ $t('deskModule.searchBox.searchEngineManage') }}</span>
            </button>
          </div>
        </div>
      </Transition>

      <!-- 智能下拉联想面板 -->
      <Transition name="sp-hero-pop">
        <div
          v-if="showSuggestDropdown"
          ref="suggestListRef"
          class="sp-hero-suggest-panel sp-scroll"
        >
          <!-- 1. 网址直达行（识别为 URL 或裸域名时置顶） -->
          <template v-if="!isLocalOnlyMode && directEntry">
            <button
              type="button"
              class="sp-hero-suggest-row sp-hero-direct-row"
              :class="{ 'is-active': activeIndex === getEntryIndex(directEntry.key) }"
              @mouseenter="setActiveByEntry(directEntry)"
              @mousedown.prevent
              @click="executeEntry(directEntry)"
            >
              <span class="sp-hero-suggest-icon is-direct">
                <svg viewBox="0 0 20 20" fill="none" class="sp-hero-inline-svg" aria-hidden="true">
                  <circle cx="10" cy="10" r="7.25" stroke="currentColor" stroke-width="1.5" />
                  <path d="M2.9 10H17.1" stroke="currentColor" stroke-width="1.4" />
                  <path d="M10 2.75C12.2 4.8 13.3 7.3 13.3 10C13.3 12.7 12.2 15.2 10 17.25C7.8 15.2 6.7 12.7 6.7 10C6.7 7.3 7.8 4.8 10 2.75Z" stroke="currentColor" stroke-width="1.4" />
                </svg>
              </span>
              <span class="sp-hero-suggest-body">
                <span class="sp-hero-suggest-title">
                  {{ isEnglish ? 'Open URL' : '直达网址' }}
                  <span class="sp-hero-direct-url sp-mono">{{ directEntry.displayUrl }}</span>
                </span>
              </span>
              <span class="sp-hero-suggest-enter">↵</span>
            </button>
          </template>

          <!-- 2. 互联网模式：网页搜索主行（始终稳居首位，同行带 3 个迷你引擎快捷按钮） -->
          <div
            v-if="!isLocalOnlyMode && webEntry"
            class="sp-hero-suggest-row sp-hero-web-row"
            :class="{ 'is-active': activeIndex === getEntryIndex(webEntry.key) }"
            role="button"
            tabindex="-1"
            @mouseenter="setActiveByEntry(webEntry)"
            @mousedown.prevent
            @click="executeEntry(webEntry)"
          >
            <span class="sp-hero-suggest-icon">
              <img
                v-if="hasUsableIcon(webEntry.engine)"
                :src="webEntry.engine.iconSrc"
                :alt="webEntry.engine.title"
                class="sp-hero-engine-img"
                draggable="false"
                @error="markWebEntryIconBroken(webEntry)"
              >
              <svg
                v-else-if="isGithubIconFallback(webEntry.engine)"
                viewBox="0 0 24 24"
                fill="currentColor"
                class="sp-hero-github-svg"
                aria-hidden="true"
              >
                <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
              </svg>
              <span v-else class="sp-hero-engine-badge sp-mono">
                {{ webEntry.engine.badge || webEntry.engine.title.slice(0, 2).toUpperCase() }}
              </span>
            </span>

            <span class="sp-hero-suggest-body">
              <span class="sp-hero-suggest-title">
                {{ isEnglish
                  ? `Search ${webEntry.engine.title} for “${webEntry.query}”`
                  : `使用 ${webEntry.engine.title} 搜索 “${webEntry.query}”` }}
              </span>
            </span>

            <!-- 同行右侧 3 个紧凑迷你引擎快捷按钮 -->
            <div class="sp-hero-mini-engines" @click.stop>
              <button
                v-for="eng in quickSwitchEngines"
                :key="eng.id"
                type="button"
                class="sp-hero-mini-engine-btn"
                :title="isEnglish ? `Search with ${eng.title}` : `用 ${eng.title} 搜索`"
                @mousedown.prevent
                @click.stop="triggerQuickEngine(eng)"
              >
                <img
                  v-if="hasUsableIcon(eng)"
                  :src="eng.iconSrc"
                  :alt="eng.title"
                  class="sp-hero-mini-engine-img"
                  draggable="false"
                  @error="markIconBroken(eng.id)"
                >
                <svg
                  v-else-if="isGithubIconFallback(eng)"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  class="sp-hero-mini-github-svg"
                  aria-hidden="true"
                >
                  <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                </svg>
                <span v-else class="sp-hero-mini-engine-badge sp-mono">
                  {{ eng.badge || eng.title.slice(0, 2).toUpperCase() }}
                </span>
                <span class="sp-hero-mini-engine-label">{{ eng.shortTitle || eng.title }}</span>
              </button>
            </div>

            <span class="sp-hero-suggest-enter">↵</span>
          </div>

          <!-- 3. 紧凑站内匹配区（仅在显式开启本地联想时出现） -->
          <div v-if="itemEntries.length > 0" class="sp-hero-suggest-section">
            <div class="sp-hero-suggest-label">
              {{ isEnglish ? `Matching Apps (${itemEntries.length})` : `站内匹配 (${itemEntries.length})` }}
            </div>
            <button
              v-for="entry in itemEntries"
              :key="entry.key"
              type="button"
              class="sp-hero-suggest-row is-local-item"
              :class="{ 'is-active': activeIndex === getEntryIndex(entry.key) }"
              @mouseenter="setActiveByEntry(entry)"
              @mousedown.prevent
              @click="executeEntry(entry)"
            >
              <span class="sp-hero-suggest-icon is-item">
                <ItemIcon :item-icon="entry.item.icon" :size="20" :fallback-text="entry.item.title" />
              </span>
              <span class="sp-hero-suggest-body">
                <span class="sp-hero-suggest-title-line">
                  <span class="sp-hero-suggest-title">{{ entry.item.title }}</span>
                  <span class="sp-hero-group-tag">{{ entry.groupTitle }}</span>
                </span>
                <span class="sp-hero-suggest-sub sp-mono">
                  {{ entry.item.description || getDisplayUrl(entry.item) }}
                </span>
              </span>
              <span class="sp-hero-suggest-enter">↵</span>
            </button>
          </div>

          <!-- 仅站内筛选模式下的网址直达与网页搜索兜底区 -->
          <template v-if="isLocalOnlyMode">
            <div class="sp-hero-suggest-section">
              <div class="sp-hero-suggest-label">
                {{ itemEntries.length === 0
                  ? (isEnglish ? 'No local match · Search the web instead' : '暂无站内匹配 · 回车直搜全网')
                  : (isEnglish ? 'Web Search' : '互联网直搜') }}
              </div>

              <button
                v-if="directEntry"
                type="button"
                class="sp-hero-suggest-row sp-hero-direct-row"
                :class="{ 'is-active': activeIndex === getEntryIndex(directEntry.key) }"
                @mouseenter="setActiveByEntry(directEntry)"
                @mousedown.prevent
                @click="executeEntry(directEntry)"
              >
                <span class="sp-hero-suggest-icon is-direct">
                  <svg viewBox="0 0 20 20" fill="none" class="sp-hero-inline-svg" aria-hidden="true">
                    <circle cx="10" cy="10" r="7.25" stroke="currentColor" stroke-width="1.5" />
                    <path d="M2.9 10H17.1" stroke="currentColor" stroke-width="1.4" />
                    <path d="M10 2.75C12.2 4.8 13.3 7.3 13.3 10C13.3 12.7 12.2 15.2 10 17.25C7.8 15.2 6.7 12.7 6.7 10C6.7 7.3 7.8 4.8 10 2.75Z" stroke="currentColor" stroke-width="1.4" />
                  </svg>
                </span>
                <span class="sp-hero-suggest-body">
                  <span class="sp-hero-suggest-title">
                    {{ isEnglish ? 'Open URL' : '直达网址' }}
                    <span class="sp-hero-direct-url sp-mono">{{ directEntry.displayUrl }}</span>
                  </span>
                </span>
                <span class="sp-hero-suggest-enter">↵</span>
              </button>

              <div
                v-if="webEntry"
                class="sp-hero-suggest-row sp-hero-web-row"
                :class="{ 'is-active': activeIndex === getEntryIndex(webEntry.key) }"
                role="button"
                tabindex="-1"
                @mouseenter="setActiveByEntry(webEntry)"
                @mousedown.prevent
                @click="executeEntry(webEntry)"
              >
                <span class="sp-hero-suggest-icon">
                  <img
                    v-if="hasUsableIcon(webEntry.engine)"
                    :src="webEntry.engine.iconSrc"
                    :alt="webEntry.engine.title"
                    class="sp-hero-engine-img"
                    draggable="false"
                    @error="markWebEntryIconBroken(webEntry)"
                  >
                  <svg
                    v-else-if="isGithubIconFallback(webEntry.engine)"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    class="sp-hero-github-svg"
                    aria-hidden="true"
                  >
                    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                  </svg>
                  <span v-else class="sp-hero-engine-badge sp-mono">
                    {{ webEntry.engine.badge || webEntry.engine.title.slice(0, 2).toUpperCase() }}
                  </span>
                </span>
                <span class="sp-hero-suggest-body">
                  <span class="sp-hero-suggest-title">
                    {{ isEnglish
                      ? `Search ${webEntry.engine.title} for “${webEntry.query}”`
                      : `使用 ${webEntry.engine.title} 搜索 “${webEntry.query}”` }}
                  </span>
                </span>
                <div class="sp-hero-mini-engines" @click.stop>
                  <button
                    v-for="eng in quickSwitchEngines"
                    :key="eng.id"
                    type="button"
                    class="sp-hero-mini-engine-btn"
                    :title="isEnglish ? `Search with ${eng.title}` : `用 ${eng.title} 搜索`"
                    @mousedown.prevent
                    @click.stop="triggerQuickEngine(eng)"
                  >
                    <img
                      v-if="hasUsableIcon(eng)"
                      :src="eng.iconSrc"
                      :alt="eng.title"
                      class="sp-hero-mini-engine-img"
                      draggable="false"
                      @error="markIconBroken(eng.id)"
                    >
                    <svg
                      v-else-if="isGithubIconFallback(eng)"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      class="sp-hero-mini-github-svg"
                      aria-hidden="true"
                    >
                      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                    </svg>
                    <span v-else class="sp-hero-mini-engine-badge sp-mono">
                      {{ eng.badge || eng.title.slice(0, 2).toUpperCase() }}
                    </span>
                    <span class="sp-hero-mini-engine-label">{{ eng.shortTitle || eng.title }}</span>
                  </button>
                </div>
                <span class="sp-hero-suggest-enter">↵</span>
              </div>
            </div>
          </template>

          <!-- 底部极简键盘提示栏 -->
          <div class="sp-hero-suggest-footer sp-mono">
            <span><kbd>Tab</kbd> {{ isEnglish ? 'Switch' : '切引擎' }}</span>
            <span><kbd>↑</kbd><kbd>↓</kbd> {{ isEnglish ? 'Select' : '选择' }}</span>
            <span><kbd>↵</kbd> {{ isEnglish ? 'Go' : '直达' }}</span>
            <span class="sp-hero-footer-right"><kbd>b</kbd><kbd>g</kbd><kbd>bi</kbd><kbd>gh</kbd> + ␣</span>
          </div>
        </div>
      </Transition>
    </div>

    <!-- 自定义搜索引擎管理弹窗（登录态可直接管理并实时同步） -->
    <SearchBoxSetting v-model:visible="settingVisible" />
  </div>
</template>

<style scoped>
.sp-hero-search-root {
  position: relative;
  width: 100%;
  z-index: 35;
}

.sp-hero-search-root.is-open {
  z-index: 48;
}

/* 胶囊与下拉锚点容器 */
.sp-hero-capsule-anchor {
  position: relative;
  width: 100%;
}

/* 主 Apple 液态毛玻璃搜索胶囊 */
.sp-hero-capsule {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 46px;
  padding: 0 7px 0 6px;
  border-radius: 999px;
  transition:
    border-color 220ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1)),
    box-shadow 260ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    background-color 220ms var(--sp-ease-apple, ease);
}

.sp-hero-capsule.is-focused {
  border-color: var(--sp-border-hover);
  box-shadow:
    var(--sp-highlight-top),
    0 0 0 3px var(--sp-accent-soft),
    var(--sp-shadow-card-hover);
}

/* 左侧引擎切换芯片 */
.sp-hero-engine-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 9px 0 7px;
  border-radius: 999px;
  border: 1px solid var(--sp-hairline, rgba(255, 255, 255, 0.14));
  background: var(--sp-surface-subtle, rgba(255, 255, 255, 0.1));
  color: var(--sp-text-primary);
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background-color 180ms var(--sp-ease-apple, ease),
    border-color 180ms var(--sp-ease-apple, ease),
    transform 140ms var(--sp-ease-apple, ease);
}

.sp-hero-engine-btn:hover,
.sp-hero-engine-btn.is-active {
  background: var(--sp-surface-hover, rgba(255, 255, 255, 0.18));
  border-color: var(--sp-border-hover);
}

.sp-hero-engine-btn:active {
  transform: scale(0.96);
}

.sp-hero-engine-icon-wrap {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
}

.sp-hero-engine-icon-wrap.is-local {
  background: var(--sp-accent-soft);
  color: var(--sp-accent);
  box-shadow: none;
}

.sp-hero-engine-icon-wrap.is-menu {
  width: 26px;
  height: 26px;
  border-radius: 8px;
}

.sp-hero-engine-img {
  width: 15px;
  height: 15px;
  object-fit: contain;
  display: block;
}

.sp-hero-github-svg {
  width: 15px;
  height: 15px;
  color: #181717;
  display: block;
}

.sp-hero-engine-badge {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #0f172a;
  line-height: 1;
}

.sp-hero-inline-svg {
  width: 14px;
  height: 14px;
  display: block;
}

.sp-hero-engine-name {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--sp-text-primary);
  max-width: 72px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: none;
}

@media (min-width: 520px) {
  .sp-hero-engine-name {
    display: inline-block;
  }
}

.sp-hero-chevron {
  width: 13px;
  height: 13px;
  color: var(--sp-text-secondary);
  opacity: 0.78;
  transition: transform 200ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.sp-hero-chevron.is-rotated {
  transform: rotate(180deg);
}

/* 输入框 */
.sp-hero-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0 4px;
  background: transparent;
  border: none;
  outline: none;
  font-size: 14px;
  letter-spacing: -0.005em;
  color: var(--sp-text-primary);
}

.sp-hero-input::placeholder {
  color: var(--sp-text-muted);
}

/* 引擎瞬时切换提示胶囊 */
.sp-hero-switch-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: var(--sp-accent);
  background: var(--sp-accent-soft);
  border: 1px solid color-mix(in srgb, var(--sp-accent) 32%, transparent);
  white-space: nowrap;
  flex-shrink: 0;
  pointer-events: none;
}

/* 右侧纯净操作区：清除 + 蓝色搜索提交按钮 */
.sp-hero-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.sp-hero-icon-btn {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    color 160ms var(--sp-ease-apple, ease),
    background-color 160ms var(--sp-ease-apple, ease),
    border-color 160ms var(--sp-ease-apple, ease),
    box-shadow 180ms var(--sp-ease-apple, ease),
    filter 160ms ease,
    transform 140ms var(--sp-ease-apple, ease);
}

.sp-hero-icon-btn:hover {
  color: var(--sp-text-primary);
  background: var(--sp-surface-subtle);
}

.sp-hero-icon-btn:active {
  transform: scale(0.92);
}

.sp-hero-submit-btn {
  width: 32px;
  height: 32px;
  color: var(--sp-accent);
  background: color-mix(in srgb, var(--sp-accent) 16%, var(--sp-surface-subtle, transparent));
  border-color: color-mix(in srgb, var(--sp-accent) 28%, transparent);
}

.sp-hero-submit-btn:hover {
  color: #ffffff;
  background: color-mix(in srgb, var(--sp-accent) 84%, transparent);
  border-color: transparent;
}

.sp-hero-submit-btn.is-ready {
  color: #ffffff;
  background: var(--sp-accent);
  border-color: transparent;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.28),
    0 3px 12px -2px color-mix(in srgb, var(--sp-accent) 56%, transparent);
}

.sp-hero-submit-btn.is-ready:hover {
  color: #ffffff;
  background: var(--sp-accent);
  filter: brightness(1.08);
}

/* 搜索引擎切换浮层（锚定于主胶囊正下方 8px） */
.sp-hero-engine-popover {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  width: min(296px, 100%);
  max-height: 410px;
  overflow-y: auto;
  z-index: 56;
  padding: 8px;
  border-radius: 18px;
  background: var(--sp-mat-sheet, var(--sp-surface-modal));
  border: 1px solid var(--sp-mat-sheet-border, var(--sp-border));
  box-shadow:
    var(--sp-highlight-top),
    0 24px 64px -14px rgba(0, 0, 0, 0.48),
    0 6px 18px -4px rgba(0, 0, 0, 0.22);
  backdrop-filter: blur(28px) saturate(var(--sp-saturate, 160%));
  -webkit-backdrop-filter: blur(28px) saturate(var(--sp-saturate, 160%));
  color: var(--sp-text-primary);
}

.sp-hero-pop-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--sp-text-muted);
}

.sp-hero-pop-tip {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 5px;
  border: 1px solid var(--sp-hairline, var(--sp-border));
  background: var(--sp-surface-subtle);
}

.sp-hero-pop-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sp-hero-pop-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 11px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    background-color 150ms var(--sp-ease-apple, ease),
    border-color 150ms ease,
    transform 120ms ease;
}

.sp-hero-pop-item:hover {
  background: var(--sp-surface-subtle);
}

.sp-hero-pop-item.is-selected {
  background: var(--sp-accent-soft);
  background: color-mix(in srgb, var(--sp-accent) 18%, var(--sp-surface-subtle, transparent));
  border-color: color-mix(in srgb, var(--sp-accent) 34%, transparent);
}

.sp-hero-pop-item:active {
  transform: scale(0.99);
}

.sp-hero-pop-title-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.sp-hero-pop-title {
  font-size: 13px;
  font-weight: 500;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-hero-pop-sub {
  font-size: 11px;
  color: var(--sp-text-muted);
}

.sp-hero-pop-shortcut {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 6px;
  color: var(--sp-text-muted);
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, transparent);
}

.sp-hero-check {
  width: 15px;
  height: 15px;
  color: var(--sp-accent);
  flex-shrink: 0;
}

.sp-hero-pop-divider {
  height: 1px;
  margin: 7px 6px;
  background: var(--sp-hairline, var(--sp-border));
}

.sp-hero-pop-footer {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 2px 2px 0;
}

.sp-hero-toggle-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 10px;
  border: none;
  background: transparent;
  color: var(--sp-text-secondary);
  font-size: 12px;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}

.sp-hero-toggle-row:hover {
  background: var(--sp-surface-subtle);
  color: var(--sp-text-primary);
}

.sp-hero-toggle-label {
  text-align: left;
}

.sp-hero-switch {
  width: 32px;
  height: 18px;
  border-radius: 999px;
  background: var(--sp-bar-track, rgba(255, 255, 255, 0.22));
  padding: 2px;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  transition: background-color 200ms var(--sp-ease-apple, ease);
}

.sp-hero-switch.is-on {
  background: var(--sp-accent);
}

.sp-hero-switch-knob {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.26);
  transition: transform 200ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.sp-hero-switch.is-on .sp-hero-switch-knob {
  transform: translateX(14px);
}

.sp-hero-manage-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 10px;
  border: none;
  background: transparent;
  color: var(--sp-text-secondary);
  font-size: 12px;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}

.sp-hero-manage-btn:hover {
  background: var(--sp-surface-subtle);
  color: var(--sp-text-primary);
}

/* 智能下拉联想面板（锚定于主胶囊正下方 8px） */
.sp-hero-suggest-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  z-index: 52;
  max-height: 430px;
  overflow-y: auto;
  padding: 8px;
  border-radius: 20px;
  background: var(--sp-mat-sheet, var(--sp-surface-modal));
  border: 1px solid var(--sp-mat-sheet-border, var(--sp-border));
  box-shadow:
    var(--sp-highlight-top),
    0 28px 72px -16px rgba(0, 0, 0, 0.5),
    0 8px 22px -6px rgba(0, 0, 0, 0.22);
  backdrop-filter: blur(28px) saturate(var(--sp-saturate, 160%));
  -webkit-backdrop-filter: blur(28px) saturate(var(--sp-saturate, 160%));
  color: var(--sp-text-primary);
}

.sp-hero-suggest-section {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--sp-hairline, var(--sp-border));
}

.sp-hero-suggest-section:first-child {
  margin-top: 0;
  padding-top: 0;
  border-top: none;
}

.sp-hero-suggest-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--sp-text-muted);
  padding: 4px 10px 5px;
}

.sp-hero-suggest-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    background-color 140ms var(--sp-ease-apple, ease),
    border-color 140ms ease,
    transform 120ms ease;
}

.sp-hero-suggest-row:active {
  transform: scale(0.994);
}

.sp-hero-suggest-row.is-active {
  background: var(--sp-accent-soft);
  background: color-mix(in srgb, var(--sp-accent) 18%, var(--sp-surface-subtle, transparent));
  border-color: color-mix(in srgb, var(--sp-accent) 34%, transparent);
}

.sp-hero-suggest-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.92);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.sp-hero-suggest-icon.is-item {
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, transparent);
}

.sp-hero-suggest-icon.is-direct {
  background: var(--sp-accent-soft);
  color: var(--sp-accent);
}

.sp-hero-suggest-body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
}

.sp-hero-suggest-title-line {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.sp-hero-suggest-title {
  font-size: 13px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-hero-direct-url {
  margin-left: 6px;
  font-size: 12px;
  color: var(--sp-accent);
}

.sp-hero-group-tag {
  font-size: 10.5px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 999px;
  color: var(--sp-text-secondary);
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, transparent);
  flex-shrink: 0;
}

.sp-hero-suggest-sub {
  font-size: 11px;
  color: var(--sp-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 1px;
}

/* 同行迷你引擎快捷按钮 */
.sp-hero-mini-engines {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.sp-hero-mini-engine-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 7px 0 5px;
  border-radius: 999px;
  border: 1px solid var(--sp-hairline, var(--sp-border));
  background: var(--sp-surface-subtle);
  color: var(--sp-text-secondary);
  font-size: 11px;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    border-color 150ms ease,
    color 150ms ease,
    transform 120ms ease;
}

.sp-hero-mini-engine-btn:hover {
  background: var(--sp-surface-hover);
  border-color: var(--sp-border-hover);
  color: var(--sp-text-primary);
}

.sp-hero-mini-engine-btn:active {
  transform: scale(0.94);
}

.sp-hero-mini-engine-img,
.sp-hero-mini-github-svg {
  width: 13px;
  height: 13px;
  object-fit: contain;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  padding: 1px;
  display: block;
}

.sp-hero-mini-github-svg {
  color: #181717;
}

.sp-hero-mini-engine-badge {
  font-size: 9.5px;
  font-weight: 700;
  color: var(--sp-accent);
}

.sp-hero-mini-engine-label {
  display: none;
  max-width: 54px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (min-width: 540px) {
  .sp-hero-mini-engine-label {
    display: inline;
  }
}

.sp-hero-suggest-enter {
  font-size: 12px;
  color: var(--sp-accent);
  opacity: 0;
  transform: translate3d(-3px, 0, 0);
  flex-shrink: 0;
  transition:
    opacity 140ms var(--sp-ease-apple, ease),
    transform 160ms var(--sp-ease-apple, ease);
}

.sp-hero-suggest-row.is-active .sp-hero-suggest-enter {
  opacity: 1;
  transform: translate3d(0, 0, 0);
}

.sp-hero-suggest-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
  padding: 8px 10px 3px;
  border-top: 1px solid var(--sp-hairline, var(--sp-border));
  font-size: 10.5px;
  color: var(--sp-text-muted);
}

.sp-hero-suggest-footer kbd {
  padding: 1px 5px;
  border-radius: 5px;
  border: 1px solid var(--sp-hairline, var(--sp-border));
  background: var(--sp-surface-subtle);
  margin-right: 3px;
}

.sp-hero-footer-right {
  margin-left: auto;
  display: none;
}

@media (min-width: 520px) {
  .sp-hero-footer-right {
    display: inline-flex;
    align-items: center;
  }
}

/* Apple 优雅弹性浮层动画 */
.sp-hero-pop-enter-active {
  transition:
    opacity 200ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    transform 220ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.sp-hero-pop-leave-active {
  transition:
    opacity 130ms var(--sp-ease-exit, cubic-bezier(0.4, 0, 1, 1)),
    transform 130ms var(--sp-ease-exit, cubic-bezier(0.4, 0, 1, 1));
}

.sp-hero-pop-enter-from,
.sp-hero-pop-leave-to {
  opacity: 0;
  transform: translate3d(0, -6px, 0) scale(0.985);
}

.sp-hero-toast-enter-active,
.sp-hero-toast-leave-active {
  transition: opacity 180ms ease, transform 180ms var(--sp-ease-decel, ease);
}

.sp-hero-toast-enter-from,
.sp-hero-toast-leave-to {
  opacity: 0;
  transform: translate3d(4px, 0, 0) scale(0.94);
}

@media (prefers-reduced-motion: reduce) {
  .sp-hero-capsule,
  .sp-hero-engine-btn,
  .sp-hero-chevron,
  .sp-hero-icon-btn,
  .sp-hero-pop-enter-active,
  .sp-hero-pop-leave-active,
  .sp-hero-toast-enter-active,
  .sp-hero-toast-leave-active,
  .sp-hero-suggest-row,
  .sp-hero-suggest-enter {
    transition-duration: 0.01ms !important;
  }
}
</style>

<style>
/* Ivory Paper 浅色主题适配（严格放置在非 scoped style 中，避免 scoped :global 编译截断） */
[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-engine-popover,
[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-suggest-panel {
  background: rgba(252, 253, 255, 0.92);
  border-color: rgba(15, 23, 42, 0.10);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.98),
    0 24px 56px -14px rgba(15, 23, 42, 0.18),
    0 6px 18px -4px rgba(15, 23, 42, 0.08);
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-engine-btn {
  background: rgba(15, 23, 42, 0.05);
  border-color: rgba(15, 23, 42, 0.09);
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-engine-btn:hover,
[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-engine-btn.is-active {
  background: rgba(15, 23, 42, 0.09);
  border-color: rgba(15, 23, 42, 0.16);
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-submit-btn {
  color: #0284c7;
  background: rgba(2, 132, 199, 0.10);
  border-color: rgba(2, 132, 199, 0.22);
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-submit-btn:hover,
[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-submit-btn.is-ready {
  color: #ffffff;
  background: #0284c7;
  border-color: transparent;
  box-shadow: 0 3px 10px -2px rgba(2, 132, 199, 0.42);
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-engine-icon-wrap,
[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-suggest-icon {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-engine-icon-wrap.is-local,
[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-suggest-icon.is-direct {
  background: rgba(2, 132, 199, 0.12);
  border-color: rgba(2, 132, 199, 0.18);
  box-shadow: none;
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-suggest-icon.is-item {
  background: rgba(15, 23, 42, 0.04);
  box-shadow: none;
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-mini-engine-btn {
  background: rgba(255, 255, 255, 0.72);
  border-color: rgba(15, 23, 42, 0.10);
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-mini-engine-btn:hover {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.20);
}

[data-sp-theme='ivory-paper'] .sp-hero-search-root .sp-hero-switch:not(.is-on) {
  background: rgba(15, 23, 42, 0.16);
}
</style>

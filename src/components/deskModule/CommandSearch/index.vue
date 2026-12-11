<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ItemIcon, SvgIcon } from '@/components/common'
import { useAppStore, usePanelState } from '@/store'
import { PanelStateNetworkModeEnum } from '@/enums'
import type { SearchEngineItem } from '@/hooks/useSearchEngines'
import { useSearchEngines } from '@/hooks/useSearchEngines'

interface FlattenedItem {
  groupTitle: string
  item: Panel.ItemInfo
}

const props = defineProps<{
  visible: boolean
  groups: Panel.ItemGroupCardCacheData[]
  initialKeyword?: string
}>()

const emit = defineEmits<{
  (e: 'update:visible', val: boolean): void
  (e: 'open-item', item: Panel.ItemInfo): void
}>()

const appStore = useAppStore()
const panelState = usePanelState()
const {
  allWebEngines,
  currentEngine,
  newWindowOpen,
  includeLocalSuggestions,
  selectEngine,
  openWebSearch,
  loadCloudSearchConfig,
} = useSearchEngines()

const inputRef = ref<HTMLInputElement | null>(null)
const resultsRef = ref<HTMLElement | null>(null)
const keyword = ref('')
const isComposing = ref(false)
const activeIndex = ref(0)
const brokenIconIds = ref<Record<string, boolean>>({})

const isEnglish = computed(() => appStore.language === 'en-US')
const trimmedKeyword = computed(() => keyword.value.trim())
const hasKeyword = computed(() => trimmedKeyword.value.length > 0)
const isWebSearchFirst = computed(() => hasKeyword.value && !includeLocalSuggestions.value)
const orderedSections = computed<Array<'web' | 'items'>>(() =>
  isWebSearchFirst.value ? ['web', 'items'] : ['items', 'web'],
)

const orderedWebEngines = computed<SearchEngineItem[]>(() => {
  const preferred = currentEngine.value
  const rest = allWebEngines.value.filter(e => e.id !== preferred.id)
  return [preferred, ...rest]
})

const allItems = computed<FlattenedItem[]>(() => {
  const list: FlattenedItem[] = []
  for (const g of props.groups || []) {
    for (const item of g.items || []) {
      list.push({
        groupTitle: g.title || (isEnglish.value ? 'Ungrouped' : '未分组'),
        item,
      })
    }
  }
  return list
})

const matchedItems = computed<FlattenedItem[]>(() => {
  const kw = trimmedKeyword.value.toLowerCase()
  if (!kw)
    return allItems.value.slice(0, 12)
  return allItems.value
    .filter(({ item, groupTitle }) => {
      return (
        item.title?.toLowerCase().includes(kw)
        || item.url?.toLowerCase().includes(kw)
        || item.lanUrl?.toLowerCase().includes(kw)
        || item.description?.toLowerCase().includes(kw)
        || groupTitle.toLowerCase().includes(kw)
      )
    })
    .slice(0, 14)
})

const totalSelectable = computed(() => {
  const engineCount = hasKeyword.value ? orderedWebEngines.value.length : 0
  return matchedItems.value.length + engineCount
})

function getWebEngineIndex(eIdx: number): number {
  return isWebSearchFirst.value ? eIdx : matchedItems.value.length + eIdx
}

function getLocalItemIndex(idx: number): number {
  return isWebSearchFirst.value ? orderedWebEngines.value.length + idx : idx
}

watch(() => props.visible, (show) => {
  if (show) {
    const initial = props.initialKeyword?.trim() || ''
    keyword.value = initial
    activeIndex.value = 0
    nextTick(() => {
      const input = inputRef.value
      if (input) {
        input.focus()
        const len = input.value.length
        input.setSelectionRange(len, len)
      }
    })
  }
})

watch(keyword, () => {
  activeIndex.value = 0
  if (resultsRef.value)
    resultsRef.value.scrollTop = 0
})

watch(isWebSearchFirst, () => {
  activeIndex.value = 0
})

watch(totalSelectable, (total) => {
  if (activeIndex.value >= total)
    activeIndex.value = 0
})

function markIconBroken(id: string) {
  brokenIconIds.value = { ...brokenIconIds.value, [id]: true }
}

function hasUsableIcon(eng: SearchEngineItem): boolean {
  return Boolean(eng.iconSrc) && !brokenIconIds.value[eng.id]
}

function isGithubIconFallback(eng: SearchEngineItem): boolean {
  return eng.id === 'github' && !hasUsableIcon(eng)
}

function scrollActiveRowIntoView() {
  nextTick(() => {
    const container = resultsRef.value
    if (!container)
      return
    const activeEl = container.querySelector<HTMLElement>('.cmd-row.is-active')
    activeEl?.scrollIntoView({ block: 'nearest' })
  })
}

function close() {
  emit('update:visible', false)
}

function getDisplayUrl(item: Panel.ItemInfo): string {
  const raw = (panelState.networkMode === PanelStateNetworkModeEnum.lan && item.lanUrl)
    ? item.lanUrl
    : item.url
  return (raw || '').replace(/^https?:\/\//, '').replace(/\/$/, '')
}

function selectItem(item: Panel.ItemInfo) {
  close()
  // eslint-disable-next-line vue/custom-event-name-casing
  emit('open-item', item)
}

function searchWithEngine(engine: SearchEngineItem) {
  const q = trimmedKeyword.value
  if (!q)
    return
  // 记住用户主动选择的搜索引擎并同步给首页搜索栏
  selectEngine(engine.id)
  close()
  openWebSearch(q, engine)
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.isComposing || isComposing.value || e.keyCode === 229)
    return

  if (e.key === 'Escape') {
    e.preventDefault()
    close()
    return
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (totalSelectable.value > 0) {
      activeIndex.value = (activeIndex.value + 1) % totalSelectable.value
      scrollActiveRowIntoView()
    }
    return
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (totalSelectable.value > 0) {
      activeIndex.value = (activeIndex.value - 1 + totalSelectable.value) % totalSelectable.value
      scrollActiveRowIntoView()
    }
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    const q = trimmedKeyword.value
    // Ctrl/Cmd + Enter 忽略站内卡片，直接使用首选引擎搜互联网
    if (e.metaKey || e.ctrlKey) {
      if (q)
        searchWithEngine(currentEngine.value)
      return
    }
    // 未开启本地联想时网页搜索区块置顶，回车直接走互联网引擎
    if (isWebSearchFirst.value) {
      if (activeIndex.value < orderedWebEngines.value.length) {
        const engine = orderedWebEngines.value[activeIndex.value] || currentEngine.value
        searchWithEngine(engine)
        return
      }
      const itemIdx = activeIndex.value - orderedWebEngines.value.length
      if (itemIdx >= 0 && itemIdx < matchedItems.value.length)
        selectItem(matchedItems.value[itemIdx].item)
      else if (q)
        searchWithEngine(currentEngine.value)
      return
    }
    // 0 本地匹配时，直接用当前首选搜索引擎搜互联网
    if (matchedItems.value.length === 0) {
      if (q) {
        const engine = orderedWebEngines.value[activeIndex.value] || currentEngine.value
        searchWithEngine(engine)
      }
      return
    }
    if (activeIndex.value < matchedItems.value.length) {
      selectItem(matchedItems.value[activeIndex.value].item)
    }
    else if (q) {
      const idx = activeIndex.value - matchedItems.value.length
      const engine = orderedWebEngines.value[idx] || currentEngine.value
      searchWithEngine(engine)
    }
  }
}

function onGlobalShortcut(e: KeyboardEvent) {
  if (props.visible && e.key === 'Escape' && !e.defaultPrevented && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault()
    close()
    return
  }
  // 专注 Cmd+K / Ctrl+K 随时唤起（/ 留给首页 HeroSearch 聚焦）
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    emit('update:visible', !props.visible)
  }
}

onMounted(() => {
  loadCloudSearchConfig()
  window.addEventListener('keydown', onGlobalShortcut)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalShortcut)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="cmd-fade">
      <div v-if="props.visible" class="sp-cmd-backdrop" @click.self="close">
        <div class="sp-cmd-panel sp-glass-bar" @keydown="handleKeyDown">
          <div class="cmd-input-row">
            <SvgIcon icon="iconamoon:search-fill" class="cmd-search-icon" />
            <input
              ref="inputRef"
              v-model="keyword"
              class="cmd-input"
              :placeholder="!includeLocalSuggestions
                ? (isEnglish
                  ? `Search the web with ${currentEngine.title}, or find local apps...`
                  : `输入关键词回车用 ${currentEngine.title} 搜索全网，或查找站内入口...`)
                : (isEnglish
                  ? 'Search apps or press ⌘↵ to search the web...'
                  : '输入名称、域名或描述快速直达，或按 ⌘↵ 直接网页搜索...')"
              autocomplete="off"
              spellcheck="false"
              @compositionstart="isComposing = true"
              @compositionend="isComposing = false"
            >
            <kbd class="cmd-kbd" @click="close">ESC</kbd>
          </div>

          <div ref="resultsRef" class="cmd-results sp-scroll">
            <template v-for="section in orderedSections" :key="section">
              <div v-if="section === 'web' && hasKeyword" class="cmd-section cmd-section-web">
                <div class="cmd-section-label">
                  {{ isEnglish
                    ? `Search web for “${trimmedKeyword}”`
                    : `使用搜索引擎查找 “${trimmedKeyword}”` }}
                </div>
                <button
                  v-for="(eng, eIdx) in orderedWebEngines"
                  :key="eng.id"
                  type="button"
                  class="cmd-row"
                  :class="{ 'is-active': activeIndex === getWebEngineIndex(eIdx) }"
                  @mouseenter="activeIndex = getWebEngineIndex(eIdx)"
                  @click="searchWithEngine(eng)"
                >
                  <div
                    class="cmd-row-icon cmd-engine-icon-box"
                    :class="{ 'has-svg': hasUsableIcon(eng) || isGithubIconFallback(eng) }"
                  >
                    <img
                      v-if="hasUsableIcon(eng)"
                      :src="eng.iconSrc"
                      :alt="eng.title"
                      class="cmd-engine-img"
                      draggable="false"
                      @error="markIconBroken(eng.id)"
                    >
                    <svg
                      v-else-if="isGithubIconFallback(eng)"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      class="cmd-github-svg"
                      aria-hidden="true"
                    >
                      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                    </svg>
                    <span v-else class="cmd-engine-badge sp-mono">
                      {{ eng.badge || eng.title.slice(0, 2).toUpperCase() }}
                    </span>
                  </div>
                  <div class="cmd-row-body">
                    <div class="cmd-row-title">
                      <span>{{ eng.title }}</span>
                      <span v-if="eIdx === 0" class="cmd-row-preferred">
                        {{ (isWebSearchFirst || matchedItems.length === 0)
                          ? (isEnglish ? 'Preferred · ↵' : '首选 · ↵')
                          : (isEnglish ? 'Preferred · ⌘↵' : '首选 · ⌘↵') }}
                      </span>
                    </div>
                    <div class="cmd-row-sub">
                      {{ newWindowOpen
                        ? (isEnglish ? `Search “${trimmedKeyword}” in new tab` : `在新标签页搜索 “${trimmedKeyword}”`)
                        : (isEnglish ? `Search “${trimmedKeyword}”` : `搜索 “${trimmedKeyword}”`) }}
                    </div>
                  </div>
                  <span class="cmd-row-enter">↵</span>
                </button>
              </div>

              <div v-else-if="section === 'items' && matchedItems.length > 0" class="cmd-section cmd-section-items">
                <div class="cmd-section-label">
                  {{ hasKeyword
                    ? (isEnglish ? `Matching Apps (${matchedItems.length})` : `匹配的入口 (${matchedItems.length})`)
                    : (isEnglish ? 'Quick Launch' : '快速直达') }}
                </div>
                <button
                  v-for="(entry, idx) in matchedItems"
                  :key="`${entry.groupTitle}-${entry.item.id || idx}`"
                  type="button"
                  class="cmd-row"
                  :class="{ 'is-active': activeIndex === getLocalItemIndex(idx) }"
                  @mouseenter="activeIndex = getLocalItemIndex(idx)"
                  @click="selectItem(entry.item)"
                >
                  <div class="cmd-row-icon">
                    <ItemIcon :item-icon="entry.item.icon" :size="24" :fallback-text="entry.item.title" />
                  </div>
                  <div class="cmd-row-body">
                    <div class="cmd-row-title">
                      <span>{{ entry.item.title }}</span>
                      <span class="cmd-row-group">{{ entry.groupTitle }}</span>
                    </div>
                    <div class="cmd-row-sub sp-mono">
                      {{ entry.item.description || getDisplayUrl(entry.item) }}
                    </div>
                  </div>
                  <span class="cmd-row-enter">↵</span>
                </button>
              </div>
            </template>

            <div v-if="matchedItems.length === 0 && !hasKeyword" class="cmd-empty">
              {{ isEnglish
                ? 'No bookmarks yet. Try importing browser bookmarks or adding an item.'
                : '暂无已添加的导航卡片，试试导入浏览器书签或手动添加入口。' }}
            </div>
          </div>

          <div class="cmd-footer sp-mono">
            <span><kbd>↑</kbd><kbd>↓</kbd> {{ isEnglish ? 'Select' : '选择' }}</span>
            <span><kbd>↵</kbd> {{ isWebSearchFirst ? (isEnglish ? `Search ${currentEngine.title}` : `直搜 ${currentEngine.title}`) : (isEnglish ? 'Open' : '打开') }}</span>
            <span><kbd>⌘↵</kbd> {{ isEnglish ? `Search ${currentEngine.title}` : `直搜 ${currentEngine.title}` }}</span>
            <span class="cmd-footer-right"><kbd>⌘K</kbd> {{ isEnglish ? 'Toggle' : '随时唤起' }}</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.sp-cmd-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2600;
  background: var(--sp-scrim, rgba(6, 10, 18, 0.46));
  backdrop-filter: blur(12px) saturate(145%);
  -webkit-backdrop-filter: blur(12px) saturate(145%);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: min(14vh, 110px) 16px 24px;
}

.sp-cmd-panel {
  position: relative;
  width: 100%;
  max-width: 620px;
  border-radius: 20px;
  overflow: hidden;
  background: var(--sp-mat-sheet, var(--sp-surface-modal));
  border: 1px solid var(--sp-mat-sheet-border, var(--sp-hairline, var(--sp-border)));
  box-shadow:
    var(--sp-highlight-top),
    0 32px 80px -16px rgba(0, 0, 0, 0.5),
    0 8px 24px -6px rgba(0, 0, 0, 0.22);
  backdrop-filter: blur(28px) saturate(var(--sp-saturate, 160%));
  -webkit-backdrop-filter: blur(28px) saturate(var(--sp-saturate, 160%));
  color: var(--sp-text-primary);
}

.sp-cmd-panel::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  pointer-events: none;
  background: linear-gradient(
    145deg,
    rgba(255, 255, 255, 0.42) 0%,
    rgba(255, 255, 255, 0.08) 32%,
    transparent 65%,
    rgba(255, 255, 255, 0.12) 100%
  );
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
}

.cmd-input-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 15px 18px;
  border-bottom: 1px solid var(--sp-hairline, var(--sp-border));
}

.cmd-search-icon {
  width: 19px;
  height: 19px;
  color: var(--sp-text-secondary);
  flex-shrink: 0;
}

.cmd-input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  font-size: 15px;
  color: var(--sp-text-primary);
}

.cmd-input::placeholder {
  color: var(--sp-text-muted);
}

.cmd-kbd {
  font-family: var(--sp-font-mono);
  font-size: 11px;
  padding: 3px 7px;
  border-radius: 7px;
  color: var(--sp-text-secondary);
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, var(--sp-border));
  cursor: pointer;
  transition: background 160ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)), color 160ms ease;
}

.cmd-kbd:hover {
  background: var(--sp-surface-hover);
  color: var(--sp-text-primary);
}

.cmd-results {
  max-height: 410px;
  overflow-y: auto;
  padding: 8px;
}

.cmd-section {
  margin-bottom: 8px;
}

.cmd-section-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--sp-text-muted);
  padding: 6px 10px 5px;
}

.cmd-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 11px;
  border-radius: 12px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    background-color 140ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 140ms ease,
    transform 120ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.cmd-row:active {
  transform: scale(0.992);
}

.cmd-row.is-active {
  background: var(--sp-accent-soft);
  background: color-mix(in srgb, var(--sp-accent) 18%, var(--sp-surface-subtle, transparent));
  border-color: var(--sp-hairline, var(--sp-border));
  border-color: color-mix(in srgb, var(--sp-accent) 34%, transparent);
}

.cmd-row-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, var(--sp-border));
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.cmd-engine-icon-box.has-svg {
  background: rgba(255, 255, 255, 0.94);
}

.cmd-engine-img {
  width: 20px;
  height: 20px;
  object-fit: contain;
  display: block;
}

.cmd-github-svg {
  width: 20px;
  height: 20px;
  color: #181717;
  display: block;
}

.cmd-engine-badge {
  font-size: 12px;
  font-weight: 700;
  color: var(--sp-accent);
}

.cmd-row-body {
  min-width: 0;
  flex: 1;
}

.cmd-row-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
}

.cmd-row-group {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 7px;
  border-radius: 999px;
  color: var(--sp-text-secondary);
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, transparent);
}

.cmd-row-preferred {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
  color: var(--sp-accent);
  background: var(--sp-accent-soft);
  border: 1px solid color-mix(in srgb, var(--sp-accent) 32%, transparent);
}

.cmd-row-sub {
  font-size: 11.5px;
  color: var(--sp-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 1px;
}

.cmd-row-enter {
  font-size: 12px;
  color: var(--sp-accent);
  opacity: 0;
  transform: translate3d(-3px, 0, 0);
  transition:
    opacity 140ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 160ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.cmd-row.is-active .cmd-row-enter {
  opacity: 1;
  transform: translate3d(0, 0, 0);
}

.cmd-empty {
  padding: 28px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--sp-text-secondary);
}

.cmd-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  padding: 10px 16px;
  border-top: 1px solid var(--sp-hairline, var(--sp-border));
  font-size: 11px;
  color: var(--sp-text-muted);
}

.cmd-footer-right {
  margin-left: auto;
}

.cmd-footer kbd {
  padding: 1px 5px;
  border-radius: 5px;
  border: 1px solid var(--sp-hairline, var(--sp-border));
  background: var(--sp-surface-subtle);
  margin-right: 4px;
}

/* Asymmetric Apple Spotlight enter (decelerate) & leave (snappy exit) */
.cmd-fade-enter-active {
  transition: opacity 260ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.cmd-fade-leave-active {
  transition: opacity 160ms var(--sp-ease-exit, cubic-bezier(0.4, 0, 1, 1));
}

.cmd-fade-enter-active .sp-cmd-panel {
  will-change: transform, opacity;
  transition:
    transform 260ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1)),
    opacity 220ms var(--sp-ease-decel, cubic-bezier(0.16, 1, 0.3, 1));
}

.cmd-fade-leave-active .sp-cmd-panel {
  will-change: transform, opacity;
  transition:
    transform 160ms var(--sp-ease-exit, cubic-bezier(0.4, 0, 1, 1)),
    opacity 150ms var(--sp-ease-exit, cubic-bezier(0.4, 0, 1, 1));
}

.cmd-fade-enter-from,
.cmd-fade-leave-to {
  opacity: 0;
}

.cmd-fade-enter-from .sp-cmd-panel {
  opacity: 0;
  transform: scale(0.96) translate3d(0, -10px, 0);
}

.cmd-fade-leave-to .sp-cmd-panel {
  opacity: 0;
  transform: scale(0.975) translate3d(0, -6px, 0);
}

@media (prefers-reduced-motion: reduce) {
  .cmd-fade-enter-active,
  .cmd-fade-leave-active,
  .cmd-fade-enter-active .sp-cmd-panel,
  .cmd-fade-leave-active .sp-cmd-panel,
  .cmd-row,
  .cmd-row-enter,
  .cmd-kbd {
    transition-duration: 0.01ms !important;
  }

  .cmd-fade-enter-from .sp-cmd-panel,
  .cmd-fade-leave-to .sp-cmd-panel,
  .cmd-row:active,
  .cmd-row-enter {
    transform: none !important;
  }
}
</style>

<style>
/* Ivory Paper 浅色主题适配（非 scoped，彻底修复 scoped :global 编译截断） */
[data-sp-theme='ivory-paper'] .sp-cmd-backdrop {
  background: var(--sp-scrim, rgba(15, 23, 42, 0.16));
}

[data-sp-theme='ivory-paper'] .sp-cmd-panel {
  box-shadow:
    var(--sp-highlight-top),
    0 28px 64px -16px rgba(15, 23, 42, 0.2),
    0 6px 18px -4px rgba(15, 23, 42, 0.08);
}

[data-sp-theme='ivory-paper'] .sp-cmd-panel::before {
  background: linear-gradient(
    145deg,
    rgba(255, 255, 255, 0.94) 0%,
    rgba(255, 255, 255, 0.44) 34%,
    rgba(15, 23, 42, 0.04) 68%,
    rgba(255, 255, 255, 0.64) 100%
  );
}
</style>

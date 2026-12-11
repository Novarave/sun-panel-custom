<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import { BACKDROP_PRESETS, THEME_PRESETS, getThemePresetMeta, resolveBackdropPresetId } from '@/utils/themes'
import type { PanelThemePreset, ThemePresetMeta } from '@/utils/themes'
import { useAppStore, useAuthStore, usePanelState } from '@/store'
import { defaultStatePanelConfig } from '@/store/modules/panel/helper'
import { set as setUserConfig } from '@/api/panel/userConfig'
import { useSearchEngines } from '@/hooks/useSearchEngines'
import { VisitMode } from '@/enums/auth'
import i18n from '@/locales'

type SectionId = 'theme' | 'tuning' | 'layout'
type DensityOption = 'icon' | 'dense' | 'compact' | 'comfortable'
type FrostOption = 'crystal' | 'milky' | 'smoked'
type NumericKey = 'backgroundMaskNumber' | 'backgroundBlur' | 'cardGlassBlur' | 'glassOpacity' | 'maxWidth' | 'iconSize' | 'cardRadius'
type BooleanKey =
  | 'logoShow' | 'clockShow' | 'clockShowSecond' | 'searchBoxShow'
  | 'groupTrayGlass' | 'smartSideBySide' | 'bentoCockpitShow' | 'bottomDockShow'
  | 'groupNavBarShow' | 'iconTextInfoHideDescription'
  | 'serviceHealthWidgetShow' | 'probeWidgetShow' | 'systemMonitorShow'

interface SliderItem { key: NumericKey; labelKey: string; fallback: string; min: number; max: number; step: number; unit: 'px' | '%' }
interface ToggleItem { key: BooleanKey; labelKey: string; fallback: string; defaultOn: boolean }
interface ToggleGroup { id: string; labelKey: string; fallback: string; items: ToggleItem[] }

const props = defineProps<{ visible: boolean }>()
const emit = defineEmits<{ (e: 'update:visible', val: boolean): void }>()

const SLIDER_META_MAP: Record<NumericKey, keyof Pick<ThemePresetMeta, 'defaultMask' | 'defaultBackgroundBlur' | 'defaultGlassBlur' | 'defaultGlassOpacity' | 'defaultMaxWidth' | 'defaultIconSize' | 'defaultCardRadius'>> = {
  backgroundMaskNumber: 'defaultMask',
  backgroundBlur: 'defaultBackgroundBlur',
  cardGlassBlur: 'defaultGlassBlur',
  glassOpacity: 'defaultGlassOpacity',
  maxWidth: 'defaultMaxWidth',
  iconSize: 'defaultIconSize',
  cardRadius: 'defaultCardRadius',
}

const RESET_KEYS: (keyof Panel.panelConfig)[] = [
  'themePreset', 'backdropPreset', 'glassFrostStyle', 'cardDensity',
  'cardGlassBlur', 'glassOpacity', 'cardRadius', 'iconSize', 'backgroundMaskNumber',
  'backgroundBlur', 'maxWidth', 'maxWidthUnit', 'groupTrayGlass', 'groupTraySizes',
  'smartSideBySide', 'bentoCockpitShow', 'bottomDockShow', 'groupNavBarShow',
  'iconTextInfoHideDescription', 'clockShow', 'clockShowSecond', 'logoShow',
  'searchBoxShow', 'serviceHealthWidgetShow', 'probeWidgetShow', 'systemMonitorShow',
]

const panelState = usePanelState()
const appStore = useAppStore()
const authStore = useAuthStore()
const router = useRouter()
const ms = useMessage()
const { includeLocalSuggestions, setIncludeLocalSuggestions } = useSearchEngines()

const scrollBodyRef = ref<HTMLElement | null>(null)
const secThemeRef = ref<HTMLElement | null>(null)
const secTuningRef = ref<HTMLElement | null>(null)
const secLayoutRef = ref<HTMLElement | null>(null)
const activeSection = ref<SectionId>('theme')
const customThumbBroken = ref(false)
const confirmReset = ref(false)

let saveTimer: ReturnType<typeof setTimeout> | null = null
let resetConfirmTimer: ReturnType<typeof setTimeout> | null = null
let scrollLockTimer: ReturnType<typeof setTimeout> | null = null
let scrollRaf = 0
let isProgrammaticScroll = false

const show = computed({
  get: () => props.visible,
  set: val => emit('update:visible', val),
})

watch(() => panelState.panelConfig.backgroundImageSrc, () => {
  customThumbBroken.value = false
})
watch(show, (open) => {
  if (!open)
    clearResetConfirm()
  else
    activeSection.value = 'theme'
})

const isGuestMode = computed(() => authStore.visitMode === VisitMode.VISIT_MODE_PUBLIC || !authStore.token)
const activeThemeId = computed(() => (panelState.panelConfig.themePreset || 'liquid-glass') as PanelThemePreset)
const currentThemeMeta = computed(() => getThemePresetMeta(activeThemeId.value))
const isLiquidGlass = computed(() => activeThemeId.value === 'liquid-glass')
const resolvedBackdropId = computed(() => resolveBackdropPresetId(panelState.panelConfig.backdropPreset))
const photoBackdrops = computed(() => BACKDROP_PRESETS.filter(bg => bg.kind === 'photo'))
const gradientBackdrops = computed(() => BACKDROP_PRESETS.filter(bg => bg.kind === 'gradient'))

const navSections: { id: SectionId; labelKey: string; fallback: string }[] = [
  { id: 'theme', labelKey: 'themePicker.nav.theme', fallback: '主题壁纸' },
  { id: 'tuning', labelKey: 'themePicker.nav.tuning', fallback: '质感微调' },
  { id: 'layout', labelKey: 'themePicker.nav.layout', fallback: '布局开关' },
]
const frostOptions: { id: FrostOption; labelKey: string; fallback: string }[] = [
  { id: 'crystal', labelKey: 'themePicker.frost.crystal', fallback: '冰晶' },
  { id: 'milky', labelKey: 'themePicker.frost.milky', fallback: '奶霜' },
  { id: 'smoked', labelKey: 'themePicker.frost.smoked', fallback: '曜影' },
]
const densityOptions: { id: DensityOption; labelKey: string; fallback: string }[] = [
  { id: 'icon', labelKey: 'themePicker.density.icon', fallback: '图标墙' },
  { id: 'dense', labelKey: 'themePicker.density.dense', fallback: '极密' },
  { id: 'compact', labelKey: 'themePicker.density.compact', fallback: '微卡' },
  { id: 'comfortable', labelKey: 'themePicker.density.comfortable', fallback: '标准' },
]
const sliderItems: SliderItem[] = [
  { key: 'backgroundMaskNumber', labelKey: 'themePicker.sliders.backgroundMask', fallback: '壁纸暗度', min: 0, max: 0.65, step: 0.02, unit: '%' },
  { key: 'backgroundBlur', labelKey: 'themePicker.sliders.backgroundBlur', fallback: '壁纸模糊', min: 0, max: 18, step: 1, unit: 'px' },
  { key: 'cardGlassBlur', labelKey: 'themePicker.sliders.cardGlassBlur', fallback: '玻璃模糊', min: 0, max: 60, step: 2, unit: 'px' },
  { key: 'glassOpacity', labelKey: 'themePicker.sliders.glassOpacity', fallback: '卡片透明', min: 0.04, max: 0.85, step: 0.02, unit: '%' },
  { key: 'maxWidth', labelKey: 'themePicker.sliders.maxWidth', fallback: '画布宽度', min: 1040, max: 1840, step: 40, unit: 'px' },
  { key: 'iconSize', labelKey: 'themePicker.sliders.iconSize', fallback: '图标大小', min: 36, max: 88, step: 2, unit: 'px' },
  { key: 'cardRadius', labelKey: 'themePicker.sliders.cardRadius', fallback: '卡片圆角', min: 8, max: 28, step: 2, unit: 'px' },
]
const toggleGroups: ToggleGroup[] = [
  {
    id: 'brand',
    labelKey: 'themePicker.sections.brandAndTopbar',
    fallback: '品牌与顶栏',
    items: [
      { key: 'logoShow', labelKey: 'themePicker.toggles.logoShow', fallback: '显示顶栏 LOGO 标识', defaultOn: true },
      { key: 'clockShow', labelKey: 'themePicker.toggles.clockShow', fallback: '显示桌面时钟', defaultOn: true },
      { key: 'clockShowSecond', labelKey: 'themePicker.toggles.clockShowSecond', fallback: '时钟显示秒数', defaultOn: false },
      { key: 'searchBoxShow', labelKey: 'themePicker.toggles.searchBoxShow', fallback: '显示顶栏搜索框', defaultOn: true },
    ],
  },
  {
    id: 'workspace',
    labelKey: 'themePicker.sections.workspaceLayout',
    fallback: '工作台布局',
    items: [
      { key: 'groupTrayGlass', labelKey: 'themePicker.toggles.groupTrayGlass', fallback: '分组独立毛玻璃托盘', defaultOn: true },
      { key: 'smartSideBySide', labelKey: 'themePicker.toggles.smartSideBySide', fallback: '短分组智能并排', defaultOn: true },
      { key: 'bentoCockpitShow', labelKey: 'themePicker.toggles.bentoCockpitShow', fallback: '首屏云端概览 Bento 卡片', defaultOn: true },
      { key: 'bottomDockShow', labelKey: 'themePicker.toggles.bottomDockShow', fallback: '底部 macOS 悬浮 Dock 栏', defaultOn: true },
      { key: 'groupNavBarShow', labelKey: 'themePicker.toggles.groupNavBarShow', fallback: '分组快捷导航栏', defaultOn: true },
      { key: 'iconTextInfoHideDescription', labelKey: 'themePicker.toggles.iconTextInfoHideDescription', fallback: '隐藏卡片副标题描述', defaultOn: false },
    ],
  },
  {
    id: 'monitor',
    labelKey: 'themePicker.sections.monitoringAndProbes',
    fallback: '监控与探针',
    items: [
      { key: 'serviceHealthWidgetShow', labelKey: 'themePicker.toggles.serviceHealthWidgetShow', fallback: '服务与 443 端口监测', defaultOn: true },
      { key: 'probeWidgetShow', labelKey: 'themePicker.toggles.probeWidgetShow', fallback: 'VPS 节点探针面板', defaultOn: true },
      { key: 'systemMonitorShow', labelKey: 'themePicker.toggles.systemMonitorShow', fallback: '本机宿主机状态监控', defaultOn: false },
    ],
  },
]

const activeFrostStyle = computed(() => (panelState.panelConfig.glassFrostStyle || 'crystal') as FrostOption)
const activeDensity = computed(() => (panelState.panelConfig.cardDensity || 'icon') as DensityOption)
const activeSectionIndex = computed(() => Math.max(0, navSections.findIndex(item => item.id === activeSection.value)))
const activeFrostIndex = computed(() => Math.max(0, frostOptions.findIndex(opt => opt.id === activeFrostStyle.value)))
const activeDensityIndex = computed(() => Math.max(0, densityOptions.findIndex(opt => opt.id === activeDensity.value)))

function tr(key: string | undefined, fallback: string): string {
  return (key && i18n.global.te(key)) ? (i18n.global.t(key) as string) : fallback
}

function persistConfig() {
  panelState.recordState()
  if (isGuestMode.value)
    return
  if (saveTimer)
    clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    setUserConfig({ panel: panelState.panelConfig }).catch(() => {
      ms.warning(tr('themePicker.syncFailed', '外观配置同步云端失败，已保留本地生效'))
    })
  }, 500)
}

function closeInspector() {
  show.value = false
}

function goToLogin() {
  closeInspector()
  router.push('/login')
}

function jumpToSection(id: SectionId) {
  activeSection.value = id
  const bodyEl = scrollBodyRef.value
  const targetEl = id === 'theme' ? secThemeRef.value : id === 'tuning' ? secTuningRef.value : secLayoutRef.value
  if (!bodyEl || !targetEl)
    return
  isProgrammaticScroll = true
  if (scrollLockTimer)
    clearTimeout(scrollLockTimer)
  scrollLockTimer = setTimeout(() => {
    isProgrammaticScroll = false
  }, 460)
  bodyEl.scrollTo({ top: Math.max(0, targetEl.offsetTop - 12), behavior: 'smooth' })
}

function handleBodyScroll() {
  if (isProgrammaticScroll || scrollRaf)
    return
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0
    const bodyEl = scrollBodyRef.value
    if (!bodyEl)
      return
    const { scrollTop, scrollHeight, clientHeight } = bodyEl
    if (scrollTop + clientHeight >= scrollHeight - 24) {
      activeSection.value = 'layout'
      return
    }
    const anchorLine = scrollTop + 72
    if (anchorLine >= (secLayoutRef.value?.offsetTop ?? Number.POSITIVE_INFINITY))
      activeSection.value = 'layout'
    else if (anchorLine >= (secTuningRef.value?.offsetTop ?? Number.POSITIVE_INFINITY))
      activeSection.value = 'tuning'
    else
      activeSection.value = 'theme'
  })
}

function applyThemeDefaults(meta: ThemePresetMeta) {
  panelState.panelConfig.cardGlassBlur = meta.defaultGlassBlur
  panelState.panelConfig.glassOpacity = meta.defaultGlassOpacity
  panelState.panelConfig.backgroundMaskNumber = meta.defaultMask
  panelState.panelConfig.cardRadius = meta.defaultCardRadius
}

function selectTheme(id: PanelThemePreset) {
  const meta = getThemePresetMeta(id)
  panelState.panelConfig.themePreset = id
  applyThemeDefaults(meta)
  if (resolvedBackdropId.value !== 'custom-image')
    panelState.panelConfig.backdropPreset = meta.defaultBackdropPreset
  persistConfig()
}

function setFrostStyle(val: FrostOption) {
  const wasLiquid = panelState.panelConfig.themePreset === 'liquid-glass'
  const liquidMeta = getThemePresetMeta('liquid-glass')
  panelState.panelConfig.themePreset = 'liquid-glass'
  panelState.panelConfig.glassFrostStyle = val
  if (!wasLiquid)
    applyThemeDefaults(liquidMeta)
  else if ((panelState.panelConfig.cardGlassBlur ?? 0) < 12)
    panelState.panelConfig.cardGlassBlur = liquidMeta.defaultGlassBlur
  persistConfig()
}

function selectBackdrop(id: string) {
  panelState.panelConfig.backdropPreset = id
  persistConfig()
}

function setDensity(val: DensityOption) {
  panelState.panelConfig.cardDensity = val
  persistConfig()
}

function getSliderDefault(key: NumericKey): number {
  return currentThemeMeta.value[SLIDER_META_MAP[key]]
}

function getSliderValue(item: SliderItem): number {
  const raw = panelState.panelConfig[item.key]
  const base = (typeof raw === 'number' && !Number.isNaN(raw)) ? raw : getSliderDefault(item.key)
  return Math.min(item.max, Math.max(item.min, base))
}

function getSliderPct(item: SliderItem): string {
  const clamped = Math.min(item.max, Math.max(item.min, getSliderValue(item)))
  return `${(((clamped - item.min) / (item.max - item.min)) * 100).toFixed(2)}%`
}

function formatSliderValue(item: SliderItem): string {
  const val = getSliderValue(item)
  return item.unit === '%' ? `${Math.round(val * 100)}%` : `${Math.round(val)}px`
}

function isSliderModified(item: SliderItem): boolean {
  return Math.abs(getSliderValue(item) - getSliderDefault(item.key)) > 0.001
}

function updateNum(key: NumericKey, val: number) {
  panelState.panelConfig[key] = val
  if (key === 'maxWidth')
    panelState.panelConfig.maxWidthUnit = 'px'
  persistConfig()
}

function onSliderInput(item: SliderItem, event: Event) {
  const nextVal = Number.parseFloat((event.target as HTMLInputElement).value)
  if (!Number.isNaN(nextVal))
    updateNum(item.key, nextVal)
}

function isToggleOn(item: ToggleItem): boolean {
  const val = panelState.panelConfig[item.key]
  return item.defaultOn ? val !== false : !!val
}

function handleToggleItem(item: ToggleItem) {
  panelState.panelConfig[item.key] = !isToggleOn(item)
  persistConfig()
}

function handleToggleSearchLocalSuggest() {
  setIncludeLocalSuggestions(!includeLocalSuggestions.value)
}

function handleLogoInput(event: Event) {
  const val = (event.target as HTMLInputElement).value
  panelState.panelConfig.logoText = val
  document.title = val.trim() || appStore.siteSetting.title || 'Sun-Panel'
  persistConfig()
}

function clearResetConfirm() {
  confirmReset.value = false
  if (resetConfirmTimer) {
    clearTimeout(resetConfirmTimer)
    resetConfirmTimer = null
  }
}

function handleResetClick() {
  if (!confirmReset.value) {
    confirmReset.value = true
    if (resetConfirmTimer)
      clearTimeout(resetConfirmTimer)
    resetConfirmTimer = setTimeout(() => {
      confirmReset.value = false
      resetConfirmTimer = null
    }, 3000)
    return
  }
  clearResetConfirm()
  const defaults = defaultStatePanelConfig()
  const cfg = panelState.panelConfig as Record<string, unknown>
  for (const key of RESET_KEYS)
    cfg[key] = key === 'groupTraySizes' ? {} : defaults[key]
  setIncludeLocalSuggestions(false)
  persistConfig()
  ms.success(tr('themePicker.resetDone', '已恢复默认外观配置'))
}

function handleKeydown(event: KeyboardEvent) {
  if (
    event.key === 'Escape'
    && show.value
    && !event.defaultPrevented
    && !document.querySelector('.sp-cmd-backdrop, .n-modal-mask, .n-drawer-mask')
  ) {
    event.preventDefault()
    closeInspector()
  }
}

onMounted(() => window.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (saveTimer)
    clearTimeout(saveTimer)
  if (resetConfirmTimer)
    clearTimeout(resetConfirmTimer)
  if (scrollLockTimer)
    clearTimeout(scrollLockTimer)
  if (scrollRaf)
    cancelAnimationFrame(scrollRaf)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="sp-scrim">
      <div v-if="show" class="sp-inspector-scrim" aria-hidden="true" @click="closeInspector" />
    </Transition>

    <Transition name="sp-inspector">
      <aside v-if="show" class="sp-inspector-sheet" role="dialog" aria-modal="true" :aria-label="tr('themePicker.title', '外观与工作台')">
        <div class="sp-sheet-grabber-wrap" aria-hidden="true">
          <span class="sp-sheet-grabber" />
        </div>

        <header class="sp-inspector-header">
          <div class="sp-header-row">
            <div class="sp-header-title-group">
              <h2 class="sp-header-title">
                {{ tr('themePicker.title', '外观与工作台') }}
              </h2>
              <span class="sp-sync-pill" :class="{ 'is-guest': isGuestMode }">
                <span class="sp-sync-dot" />
                <span>{{ isGuestMode ? tr('themePicker.localPreview', '本地预览') : tr('themePicker.syncStatus', '云端同步') }}</span>
              </span>
            </div>
            <button type="button" class="sp-close-btn" :aria-label="tr('themePicker.close', '关闭面板')" @click="closeInspector">
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M2.5 2.5L11.5 11.5M11.5 2.5L2.5 11.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
              </svg>
            </button>
          </div>

          <div v-if="isGuestMode" class="sp-guest-banner">
            <span class="sp-guest-text">{{ tr('themePicker.guestBanner', '访客预览模式，登录后可同步保存至云端') }}</span>
            <button type="button" class="sp-guest-cta" @click="goToLogin">
              {{ tr('themePicker.guestLogin', '登录保存') }}
            </button>
          </div>

          <nav class="sp-seg" :aria-label="tr('themePicker.title', '外观与工作台')" :style="{ '--seg-count': navSections.length, '--seg-idx': activeSectionIndex }">
            <div class="sp-seg-thumb" aria-hidden="true" />
            <button
              v-for="nav in navSections"
              :key="nav.id"
              type="button"
              class="sp-seg-btn"
              :class="{ 'is-active': activeSection === nav.id }"
              @click="jumpToSection(nav.id)"
            >
              {{ tr(nav.labelKey, nav.fallback) }}
            </button>
          </nav>
        </header>

        <div ref="scrollBodyRef" class="sp-inspector-body sp-scroll" @scroll.passive="handleBodyScroll">
          <!-- Block 1: Material Themes, Liquid Frost & 4K Wallpapers -->
          <div ref="secThemeRef" class="sp-flow-block">
            <section>
              <div class="sp-section-head">
                <span class="sp-section-label">{{ tr('themePicker.sections.materialTheme', '材质主题') }}</span>
              </div>
              <div class="sp-theme-grid">
                <button
                  v-for="item in THEME_PRESETS"
                  :key="item.id"
                  type="button"
                  class="sp-theme-card"
                  :class="{ 'is-active': activeThemeId === item.id }"
                  @click="selectTheme(item.id)"
                >
                  <div class="sp-theme-swatch" :style="{ background: item.previewBg }">
                    <div class="sp-swatch-dots" aria-hidden="true">
                      <span /><span /><span />
                    </div>
                    <div class="sp-swatch-mini" :style="{ background: item.previewCard }">
                      <span class="sp-swatch-accent" :style="{ background: item.previewAccent }" />
                      <div class="sp-swatch-lines">
                        <span class="sp-swatch-line is-long" :class="{ 'is-light': item.isLight }" />
                        <span class="sp-swatch-line is-short" :class="{ 'is-light': item.isLight }" />
                      </div>
                    </div>
                    <span class="sp-check-badge" :class="{ 'is-shown': activeThemeId === item.id }" aria-hidden="true">
                      <svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M2.4 6.3L4.9 8.8L9.7 3.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
                    </span>
                  </div>
                  <div class="sp-theme-meta">
                    <div class="sp-theme-name">
                      {{ tr(item.nameKey, item.name) }}
                    </div>
                    <div class="sp-theme-sub">
                      {{ tr(item.subtitleKey, item.subtitle) }}
                    </div>
                  </div>
                </button>
              </div>
            </section>

            <section>
              <div class="sp-section-head">
                <span class="sp-section-label">{{ tr('themePicker.sections.frostStyle', '液态磨砂质感') }}</span>
                <span v-if="!isLiquidGlass" class="sp-section-hint">{{ tr('themePicker.frost.autoSwitchHint', '点击自动启用液态玻璃') }}</span>
              </div>
              <div class="sp-seg" :class="{ 'is-inactive-group': !isLiquidGlass }" role="radiogroup" :style="{ '--seg-count': frostOptions.length, '--seg-idx': activeFrostIndex }">
                <div class="sp-seg-thumb" aria-hidden="true" />
                <button
                  v-for="opt in frostOptions"
                  :key="opt.id"
                  type="button"
                  role="radio"
                  :aria-checked="isLiquidGlass && activeFrostStyle === opt.id"
                  class="sp-seg-btn"
                  :class="{ 'is-active': isLiquidGlass && activeFrostStyle === opt.id }"
                  @click="setFrostStyle(opt.id)"
                >
                  {{ tr(opt.labelKey, opt.fallback) }}
                </button>
              </div>
            </section>

            <section>
              <div class="sp-section-head">
                <span class="sp-section-label">{{ tr('themePicker.sections.wallpapers4k', '精选风景壁纸') }}</span>
                <span class="sp-section-hint">{{ photoBackdrops.length }} {{ tr('themePicker.sections.wallpapersUnit', '张原生 4K') }}</span>
              </div>
              <div class="sp-wp-grid">
                <button
                  v-for="bg in photoBackdrops"
                  :key="bg.id"
                  type="button"
                  class="sp-wp-card"
                  :class="{ 'is-active': resolvedBackdropId === bg.id }"
                  @click="selectBackdrop(bg.id)"
                >
                  <img :src="bg.thumbSrc || bg.imageSrc" :alt="tr(bg.nameKey, bg.name)" loading="lazy" decoding="async" class="wp-img">
                  <span class="sp-check-badge" :class="{ 'is-shown': resolvedBackdropId === bg.id }" aria-hidden="true">
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M2.4 6.3L4.9 8.8L9.7 3.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  </span>
                  <div class="sp-wp-caption">
                    <span>{{ tr(bg.nameKey, bg.name) }}</span>
                  </div>
                </button>
              </div>

              <div class="sp-grad-row">
                <button
                  v-for="grad in gradientBackdrops"
                  :key="grad.id"
                  type="button"
                  class="sp-grad-pill"
                  :class="{ 'is-active': resolvedBackdropId === grad.id }"
                  @click="selectBackdrop(grad.id)"
                >
                  <span class="sp-grad-swatch" :style="{ background: grad.css }">
                    <span class="sp-check-badge sp-grad-check" :class="{ 'is-shown': resolvedBackdropId === grad.id }" aria-hidden="true">
                      <svg width="9" height="9" viewBox="0 0 12 12" fill="none"><path d="M2.4 6.3L4.9 8.8L9.7 3.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
                    </span>
                  </span>
                  <span class="sp-grad-name">{{ tr(grad.nameKey, grad.name) }}</span>
                </button>
              </div>

              <button type="button" class="sp-custom-card" :class="{ 'is-active': resolvedBackdropId === 'custom-image' }" @click="selectBackdrop('custom-image')">
                <div class="sp-custom-thumb">
                  <img
                    v-if="panelState.panelConfig.backgroundImageSrc && !customThumbBroken"
                    :src="panelState.panelConfig.backgroundImageSrc"
                    :alt="tr('themePicker.sections.customWallpaper', '自定义壁纸')"
                    loading="lazy"
                    decoding="async"
                    class="sp-custom-thumb-img"
                    @error="customThumbBroken = true"
                  >
                  <div v-else class="sp-custom-thumb-fallback" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 20 20" fill="none">
                      <rect x="2.5" y="3.5" width="15" height="13" rx="3" stroke="currentColor" stroke-width="1.5" />
                      <circle cx="7.2" cy="7.8" r="1.4" fill="currentColor" />
                      <path d="M3.5 14L8 9.8L11.4 13L13.8 10.8L16.5 13.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </div>
                </div>
                <div class="sp-custom-info">
                  <div class="sp-custom-title">
                    {{ tr('themePicker.sections.customWallpaper', '自定义壁纸') }}
                  </div>
                  <div class="sp-custom-desc">
                    {{ resolvedBackdropId === 'custom-image'
                      ? tr('themePicker.custom.activeDesc', '当前使用自定义壁纸地址')
                      : tr('themePicker.custom.emptyDesc', '使用已上传或自定义链接壁纸') }}
                  </div>
                </div>
                <span class="sp-custom-action" :class="{ 'is-active': resolvedBackdropId === 'custom-image' }">
                  {{ resolvedBackdropId === 'custom-image'
                    ? tr('themePicker.custom.activeBadge', '已启用')
                    : tr('themePicker.custom.useBtn', '启用') }}
                </span>
              </button>
            </section>
          </div>

          <!-- Block 2: Real-Time Lighting & Glass Tuning -->
          <div ref="secTuningRef" class="sp-flow-block">
            <section>
              <div class="sp-section-head">
                <span class="sp-section-label">{{ tr('themePicker.sections.glassAndCanvas', '光影与玻璃微调') }}</span>
                <span class="sp-section-hint">{{ tr('themePicker.sliders.resetHint', '点数值恢复当前主题默认') }}</span>
              </div>
              <div class="sp-inset-group">
                <div v-for="(item, idx) in sliderItems" :key="item.key" class="sp-slider-row" :class="{ 'has-divider': idx > 0 }">
                  <div class="sp-slider-top">
                    <label :for="`sp-range-${item.key}`" class="sp-slider-name">{{ tr(item.labelKey, item.fallback) }}</label>
                    <button
                      type="button"
                      class="sp-slider-val sp-mono"
                      :class="{ 'is-modified': isSliderModified(item) }"
                      :title="tr('themePicker.sliders.resetHint', '点数值恢复当前主题默认')"
                      @click="updateNum(item.key, getSliderDefault(item.key))"
                    >
                      {{ formatSliderValue(item) }}
                    </button>
                  </div>
                  <div class="sp-range-wrap">
                    <input
                      :id="`sp-range-${item.key}`"
                      type="range"
                      class="sp-apple-range"
                      :min="item.min"
                      :max="item.max"
                      :step="item.step"
                      :value="getSliderValue(item)"
                      :style="{ '--pct': getSliderPct(item) }"
                      @input="onSliderInput(item, $event)"
                    >
                  </div>
                </div>
              </div>
            </section>
          </div>

          <!-- Block 3: Layout Density & Workspace Modules -->
          <div ref="secLayoutRef" class="sp-flow-block">
            <section>
              <div class="sp-section-head">
                <span class="sp-section-label">{{ tr('themePicker.sections.layoutDensity', '布局密度') }}</span>
              </div>
              <div class="sp-seg" role="radiogroup" :style="{ '--seg-count': densityOptions.length, '--seg-idx': activeDensityIndex }">
                <div class="sp-seg-thumb" aria-hidden="true" />
                <button
                  v-for="opt in densityOptions"
                  :key="opt.id"
                  type="button"
                  role="radio"
                  :aria-checked="activeDensity === opt.id"
                  class="sp-seg-btn"
                  :class="{ 'is-active': activeDensity === opt.id }"
                  @click="setDensity(opt.id)"
                >
                  {{ tr(opt.labelKey, opt.fallback) }}
                </button>
              </div>
            </section>

            <section>
              <div class="sp-inset-group">
                <div class="sp-input-row">
                  <label for="sp-logo-text-input" class="sp-row-title">{{ tr('themePicker.toggles.logoText', '站点 LOGO 标题') }}</label>
                  <input
                    id="sp-logo-text-input"
                    type="text"
                    class="sp-apple-input"
                    maxlength="24"
                    :value="panelState.panelConfig.logoText || ''"
                    :placeholder="tr('themePicker.toggles.logoTextPlaceholder', '输入站点标题')"
                    @input="handleLogoInput"
                  >
                </div>
              </div>
            </section>

            <section v-for="group in toggleGroups" :key="group.id">
              <div class="sp-section-head">
                <span class="sp-section-label">{{ tr(group.labelKey, group.fallback) }}</span>
              </div>
              <div class="sp-inset-group">
                <div v-for="(item, idx) in group.items" :key="item.key" class="sp-toggle-row" :class="{ 'has-divider': idx > 0 }" @click="handleToggleItem(item)">
                  <span class="sp-row-title">{{ tr(item.labelKey, item.fallback) }}</span>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="isToggleOn(item)"
                    :aria-label="tr(item.labelKey, item.fallback)"
                    class="sp-ios-switch"
                    :class="{ 'is-on': isToggleOn(item) }"
                    @click.stop="handleToggleItem(item)"
                  >
                    <span class="sp-ios-knob" />
                  </button>
                </div>
                <div
                  v-if="group.id === 'brand'"
                  class="sp-toggle-row has-divider"
                  @click="handleToggleSearchLocalSuggest"
                >
                  <span class="sp-row-title">{{ tr('themePicker.toggles.searchLocalSuggest', '搜索框同时联想本地应用') }}</span>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="includeLocalSuggestions"
                    :aria-label="tr('themePicker.toggles.searchLocalSuggest', '搜索框同时联想本地应用')"
                    class="sp-ios-switch"
                    :class="{ 'is-on': includeLocalSuggestions }"
                    @click.stop="handleToggleSearchLocalSuggest"
                  >
                    <span class="sp-ios-knob" />
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>

        <footer class="sp-inspector-footer">
          <span class="sp-footer-note">{{ tr('themePicker.footer.noteShort', '高级项位于「风格设置」') }}</span>
          <button type="button" class="sp-reset-btn" :class="{ 'is-confirm': confirmReset }" @click="handleResetClick">
            {{ confirmReset ? tr('themePicker.footer.confirmReset', '确认重置？') : tr('themePicker.footer.resetDefault', '恢复默认') }}
          </button>
        </footer>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.sp-inspector-scrim { position: fixed; inset: 0; z-index: 1999; background: transparent; }

.sp-inspector-sheet {
  --ins-accent: var(--sp-accent, #38bdf8);
  --ins-accent-soft: var(--sp-accent-soft, rgba(56, 189, 248, 0.24));
  --ins-text: rgba(255, 255, 255, 0.95);
  --ins-text-sub: rgba(255, 255, 255, 0.72);
  --ins-text-muted: rgba(255, 255, 255, 0.54);
  --ins-hairline: rgba(255, 255, 255, 0.12);
  --ins-group-bg: rgba(255, 255, 255, 0.08);
  --ins-group-hover: rgba(255, 255, 255, 0.13);
  --ins-seg-track: rgba(0, 0, 0, 0.22);
  --ins-seg-thumb: rgba(255, 255, 255, 0.2);
  --ins-seg-thumb-shadow: 0 2px 8px rgba(0, 0, 0, 0.22), inset 0 0.5px 0 rgba(255, 255, 255, 0.34);
  --ins-range-track: rgba(255, 255, 255, 0.18);
  --ins-switch-off: rgba(255, 255, 255, 0.22);
  --ins-btn-bg: rgba(255, 255, 255, 0.1);
  --ins-btn-hover: rgba(255, 255, 255, 0.17);
  position: fixed; top: 12px; right: 12px; bottom: 12px; width: 380px; max-width: calc(100vw - 24px);
  border-radius: 22px; z-index: 2000; display: flex; flex-direction: column; overflow: hidden;
  font-family: var(--sp-font-sans, -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'PingFang SC', sans-serif);
  color: var(--ins-text); background: rgba(18, 26, 38, 0.68);
  backdrop-filter: blur(40px) saturate(175%); -webkit-backdrop-filter: blur(40px) saturate(175%);
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.24);
  -webkit-font-smoothing: antialiased;
}

.sp-sheet-grabber-wrap { display: none; justify-content: center; padding: 8px 0 2px; flex-shrink: 0; }
.sp-sheet-grabber { width: 36px; height: 4px; border-radius: 999px; background: var(--ins-hairline); }
.sp-inspector-header { flex-shrink: 0; padding: 15px 15px 11px; border-bottom: 0.5px solid var(--ins-hairline); display: flex; flex-direction: column; gap: 10px; }

.sp-header-row, .sp-section-head, .sp-slider-top, .sp-input-row, .sp-toggle-row, .sp-inspector-footer, .sp-guest-banner {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.sp-header-title-group { display: flex; align-items: center; gap: 8px; min-width: 0; }
.sp-header-title { margin: 0; font-size: 15px; font-weight: 650; letter-spacing: -0.02em; color: var(--ins-text); line-height: 1.2; }
.sp-sync-pill { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 500; color: var(--ins-text-sub); background: var(--ins-btn-bg); border: 0.5px solid var(--ins-hairline); white-space: nowrap; }
.sp-sync-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--sp-ok, #34e0a1); box-shadow: 0 0 0 2px var(--sp-ok-soft, rgba(52, 224, 161, 0.24)); }
.sp-sync-pill.is-guest .sp-sync-dot { background: var(--sp-warn, #fbbf24); box-shadow: 0 0 0 2px var(--sp-warn-soft, rgba(251, 191, 36, 0.24)); }

.sp-close-btn {
  width: 28px; height: 28px; border-radius: 999px; border: 0.5px solid var(--ins-hairline); background: var(--ins-btn-bg); color: var(--ins-text-sub);
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0;
  transition: background-color 150ms ease, color 150ms ease, transform 140ms ease;
}
.sp-close-btn:hover { background: var(--ins-btn-hover); color: var(--ins-text); }
.sp-close-btn:active { transform: scale(0.9); }

.sp-guest-banner { padding: 6px 10px; border-radius: 11px; background: var(--ins-accent-soft); border: 0.5px solid var(--ins-accent); }
.sp-guest-text { font-size: 11px; line-height: 1.35; color: var(--ins-text); }
.sp-guest-cta { padding: 4px 10px; border-radius: 999px; border: 0; background: var(--ins-accent); color: #fff; font-size: 11px; font-weight: 600; cursor: pointer; flex-shrink: 0; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.2); transition: opacity 150ms ease, transform 140ms ease; }
.sp-guest-cta:hover { opacity: 0.9; }
.sp-guest-cta:active { transform: scale(0.94); }

/* Segmented Capsules */
.sp-seg { position: relative; display: grid; grid-template-columns: repeat(var(--seg-count, 3), minmax(0, 1fr)); padding: 3px; border-radius: 11px; background: var(--ins-seg-track); border: 0.5px solid var(--ins-hairline); }
.sp-seg-thumb {
  position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--seg-count, 3)); border-radius: 8.5px;
  background: var(--ins-seg-thumb); box-shadow: var(--ins-seg-thumb-shadow); transform: translateX(calc(var(--seg-idx, 0) * 100%));
  transition: transform 280ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1)), opacity 180ms ease; pointer-events: none;
}
.sp-seg.is-inactive-group .sp-seg-thumb { opacity: 0; }
.sp-seg-btn { position: relative; z-index: 1; height: 28px; padding: 0 6px; border: 0; border-radius: 8.5px; background: transparent; color: var(--ins-text-sub); font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color 160ms ease; }
.sp-seg-btn:hover { color: var(--ins-text); }
.sp-seg-btn.is-active { color: var(--ins-text); font-weight: 600; }

/* Single-Flow Body */
.sp-inspector-body { position: relative; flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 13px 15px 18px; display: flex; flex-direction: column; gap: 18px; }
.sp-flow-block { display: flex; flex-direction: column; gap: 14px; }
.sp-section-head { margin-bottom: 7px; padding: 0 2px; }
.sp-section-label { font-size: 11px; font-weight: 600; letter-spacing: 0.03em; color: var(--ins-text-muted); text-transform: uppercase; }
.sp-section-hint { font-size: 10.5px; color: var(--ins-text-muted); white-space: nowrap; }

/* Unified Accent Selection & Checkmark */
.sp-check-badge {
  position: absolute; top: 6px; right: 6px; width: 19px; height: 19px; border-radius: 999px;
  background: var(--ins-accent); color: #fff; box-shadow: 0 2px 7px rgba(0, 0, 0, 0.28), inset 0 0.5px 0 rgba(255, 255, 255, 0.4);
  display: inline-flex; align-items: center; justify-content: center; opacity: 0; transform: scale(0.45); pointer-events: none;
  transition: opacity 160ms ease, transform 240ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1));
}
.sp-check-badge svg { filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.24)); }
.sp-check-badge.is-shown { opacity: 1; transform: scale(1); }
.sp-theme-card.is-active, .sp-wp-card.is-active, .sp-grad-pill.is-active, .sp-custom-card.is-active {
  border-color: var(--ins-accent); box-shadow: 0 0 0 1.75px var(--ins-accent);
}

/* 2x2 Material Theme Cards */
.sp-theme-grid, .sp-wp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
.sp-theme-card { padding: 6px; border-radius: 15px; border: 1px solid var(--ins-hairline); background: var(--ins-group-bg); text-align: left; cursor: pointer; color: var(--ins-text); transition: transform 180ms ease, border-color 180ms ease, box-shadow 180ms ease, background-color 180ms ease; }
.sp-theme-card:hover { transform: translateY(-1px); background: var(--ins-group-hover); border-color: rgba(255, 255, 255, 0.28); }
.sp-theme-card:active { transform: scale(0.975); }
.sp-theme-swatch { position: relative; height: 50px; border-radius: 9px; padding: 6px; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }
.sp-swatch-dots { display: flex; gap: 3px; }
.sp-swatch-dots span { width: 4px; height: 4px; border-radius: 999px; background: rgba(255, 255, 255, 0.55); }
.sp-swatch-mini { height: 22px; border-radius: 6px; padding: 0 6px; display: flex; align-items: center; gap: 6px; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border: 0.5px solid rgba(255, 255, 255, 0.24); }
.sp-swatch-accent { width: 6.5px; height: 6.5px; border-radius: 999px; flex-shrink: 0; }
.sp-swatch-lines { flex: 1; display: flex; flex-direction: column; gap: 2.5px; }
.sp-swatch-line { height: 2.5px; border-radius: 999px; background: rgba(255, 255, 255, 0.5); }
.sp-swatch-line.is-light { background: rgba(15, 23, 42, 0.26); }
.sp-swatch-line.is-long { width: 76%; }
.sp-swatch-line.is-short { width: 46%; opacity: 0.7; }
.sp-theme-meta { padding: 6px 3px 1px; }
.sp-theme-name { font-size: 12px; font-weight: 600; color: var(--ins-text); line-height: 1.25; }
.sp-theme-sub { font-size: 10px; color: var(--ins-text-muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* 2x4 Pure 4K Wallpaper Gallery */
.sp-wp-grid { margin-bottom: 10px; }
.sp-wp-card { position: relative; aspect-ratio: 16 / 10; border-radius: 13px; overflow: hidden; padding: 0; border: 1px solid var(--ins-hairline); background: rgba(10, 16, 24, 0.3); cursor: pointer; display: block; transition: transform 170ms ease, box-shadow 180ms ease, border-color 180ms ease; }
.sp-wp-card:hover { border-color: rgba(255, 255, 255, 0.36); }
.sp-wp-card:active { transform: scale(0.975); }
.wp-img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 380ms cubic-bezier(0.16, 1, 0.3, 1); }
.sp-wp-card:hover .wp-img { transform: scale(1.05); }
.sp-wp-caption { position: absolute; left: 0; right: 0; bottom: 0; padding: 16px 8px 5px; background: linear-gradient(180deg, transparent 0%, rgba(5, 10, 18, 0.62) 100%); text-align: left; }
.sp-wp-caption span { display: block; font-size: 10.5px; font-weight: 500; color: rgba(255, 255, 255, 0.96); text-shadow: 0 1px 3px rgba(0, 0, 0, 0.45); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Gradients & Custom Wallpaper */
.sp-grad-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; margin-bottom: 9px; }
.sp-grad-pill { padding: 3.5px; border-radius: 12px; border: 1px solid var(--ins-hairline); background: var(--ins-group-bg); cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 4px; color: var(--ins-text); transition: transform 160ms ease, border-color 180ms ease, box-shadow 180ms ease; }
.sp-grad-pill:hover { transform: translateY(-1px); }
.sp-grad-pill:active { transform: scale(0.96); }
.sp-grad-swatch { position: relative; width: 100%; height: 30px; border-radius: 8px; display: block; overflow: hidden; }
.sp-grad-check { top: 4px; right: 4px; width: 15px; height: 15px; }
.sp-grad-name { font-size: 10px; font-weight: 500; color: var(--ins-text-sub); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 2px 1px; }

.sp-custom-card { width: 100%; padding: 7px 9px; border-radius: 13px; border: 1px solid var(--ins-hairline); background: var(--ins-group-bg); display: flex; align-items: center; gap: 9px; text-align: left; cursor: pointer; color: var(--ins-text); transition: background-color 160ms ease, border-color 180ms ease, box-shadow 180ms ease; }
.sp-custom-card:hover { background: var(--ins-group-hover); }
.sp-custom-thumb { width: 48px; height: 32px; border-radius: 7px; overflow: hidden; flex-shrink: 0; background: var(--ins-seg-track); border: 0.5px solid var(--ins-hairline); display: flex; align-items: center; justify-content: center; }
.sp-custom-thumb-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.sp-custom-thumb-fallback { color: var(--ins-text-muted); display: flex; }
.sp-custom-info { flex: 1; min-width: 0; }
.sp-custom-title { font-size: 12px; font-weight: 600; color: var(--ins-text); line-height: 1.25; }
.sp-custom-desc { font-size: 10px; color: var(--ins-text-muted); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sp-custom-action { padding: 3px 9px; border-radius: 999px; font-size: 10.5px; font-weight: 600; color: var(--ins-text-sub); background: var(--ins-btn-bg); flex-shrink: 0; }
.sp-custom-action.is-active { background: var(--ins-accent); color: #fff; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.2); }

/* Inset Groups, Glowing Sliders & Switches */
.sp-inset-group { border-radius: 15px; background: var(--ins-group-bg); border: 0.5px solid var(--ins-hairline); overflow: hidden; }
.sp-slider-row { position: relative; padding: 10px 13px 11px; transition: background-color 150ms ease; }
.sp-slider-row:hover, .sp-toggle-row:hover { background: var(--ins-group-hover); }
.sp-slider-row.has-divider::before, .sp-toggle-row.has-divider::before { content: ''; position: absolute; top: 0; left: 14px; right: 0; height: 0.5px; background: var(--ins-hairline); }
.sp-slider-top { margin-bottom: 6px; }
.sp-slider-name { font-size: 12px; font-weight: 500; color: var(--ins-text); }
.sp-slider-val { padding: 1.5px 7px; border-radius: 6px; border: 0.5px solid transparent; background: var(--ins-btn-bg); color: var(--ins-text-sub); font-size: 11px; font-weight: 600; cursor: pointer; transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease; }
.sp-slider-val:hover { background: var(--ins-btn-hover); color: var(--ins-text); }
.sp-slider-val.is-modified { color: var(--ins-accent); border-color: var(--ins-accent-soft); }

.sp-range-wrap { display: flex; align-items: center; height: 20px; }
.sp-apple-range {
  -webkit-appearance: none; appearance: none; width: 100%; height: 5px; border-radius: 999px; outline: none; cursor: pointer;
  background: linear-gradient(90deg, var(--ins-accent) 0%, var(--ins-accent) var(--pct, 50%), var(--ins-range-track) var(--pct, 50%), var(--ins-range-track) 100%);
  transition: height 150ms ease;
}
.sp-slider-row:hover .sp-apple-range, .sp-apple-range:focus-visible { height: 6.5px; }
.sp-apple-range::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none; width: 17px; height: 17px; border-radius: 999px; background: #fff;
  border: 0.5px solid rgba(0, 0, 0, 0.08); box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3); cursor: grab; transition: transform 150ms ease, box-shadow 150ms ease;
}
.sp-apple-range:active::-webkit-slider-thumb { cursor: grabbing; transform: scale(1.12); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.36), 0 0 0 4px var(--ins-accent-soft); }
.sp-apple-range::-moz-range-thumb { width: 17px; height: 17px; border-radius: 999px; background: #fff; border: 0.5px solid rgba(0, 0, 0, 0.08); box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3); cursor: grab; transition: transform 150ms ease; }
.sp-apple-range:active::-moz-range-thumb { cursor: grabbing; transform: scale(1.12); }

.sp-input-row { padding: 9px 13px 9px 14px; }
.sp-apple-input { width: 152px; height: 29px; padding: 0 9px; border-radius: 8px; border: 0.5px solid var(--ins-hairline); background: var(--ins-seg-track); color: var(--ins-text); font-size: 12px; font-family: inherit; outline: none; transition: border-color 160ms ease, box-shadow 160ms ease; }
.sp-apple-input::placeholder { color: var(--ins-text-muted); }
.sp-apple-input:focus { border-color: var(--ins-accent); box-shadow: 0 0 0 2.5px var(--ins-accent-soft); }

.sp-toggle-row { position: relative; padding: 10px 13px 10px 14px; cursor: pointer; user-select: none; transition: background-color 140ms ease; }
.sp-row-title { font-size: 12.5px; font-weight: 500; color: var(--ins-text); line-height: 1.3; }
.sp-ios-switch { position: relative; width: 42px; height: 24px; padding: 0; border: 0; border-radius: 999px; background: var(--ins-switch-off); cursor: pointer; flex-shrink: 0; transition: background-color 200ms ease; }
.sp-ios-switch:focus-visible { outline: 2px solid var(--ins-accent); outline-offset: 2px; }
.sp-ios-switch.is-on { background: var(--ins-accent); }
.sp-ios-knob { position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 999px; background: #fff; box-shadow: 0 2px 5px rgba(0, 0, 0, 0.26); transition: transform 230ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1)), width 150ms ease; }
.sp-ios-switch.is-on .sp-ios-knob { transform: translateX(18px); }
.sp-ios-switch:active .sp-ios-knob { width: 24px; }
.sp-ios-switch.is-on:active .sp-ios-knob { transform: translateX(14px); }

/* Footer */
.sp-inspector-footer { flex-shrink: 0; padding: 10px 15px; border-top: 0.5px solid var(--ins-hairline); }
.sp-footer-note { font-size: 11px; color: var(--ins-text-muted); line-height: 1.3; white-space: nowrap; }
.sp-reset-btn { padding: 5px 12px; border-radius: 999px; border: 0.5px solid var(--ins-hairline); background: var(--ins-btn-bg); color: var(--ins-text); font-size: 11.5px; font-weight: 600; cursor: pointer; flex-shrink: 0; white-space: nowrap; transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease, transform 140ms ease; }
.sp-reset-btn:hover { background: var(--ins-btn-hover); }
.sp-reset-btn:active { transform: scale(0.95); }
.sp-reset-btn.is-confirm { background: var(--sp-danger-soft, rgba(251, 113, 133, 0.24)); border-color: var(--sp-danger, #fb7185); color: var(--sp-danger, #fb7185); }

/* Transitions & Responsive */
.sp-scrim-enter-active, .sp-scrim-leave-active { transition: opacity 220ms ease; }
.sp-scrim-enter-from, .sp-scrim-leave-to { opacity: 0; }
.sp-inspector-enter-active { transition: transform 400ms cubic-bezier(0.16, 1, 0.3, 1), opacity 280ms cubic-bezier(0.16, 1, 0.3, 1); }
.sp-inspector-leave-active { transition: transform 230ms cubic-bezier(0.4, 0, 1, 1), opacity 190ms cubic-bezier(0.4, 0, 1, 1); }
.sp-inspector-enter-from { opacity: 0; transform: translate3d(26px, 0, 0) scale(0.975); }
.sp-inspector-leave-to { opacity: 0; transform: translate3d(18px, 0, 0) scale(0.985); }

@media (max-width: 640px) {
  .sp-inspector-sheet { top: auto; left: 8px; right: 8px; bottom: 8px; width: auto; max-width: none; max-height: 85vh; border-radius: 24px; }
  .sp-sheet-grabber-wrap { display: flex; }
  .sp-inspector-header { padding-top: 6px; }
  .sp-inspector-enter-from { opacity: 0; transform: translate3d(0, 34px, 0) scale(0.98); }
  .sp-inspector-leave-to { opacity: 0; transform: translate3d(0, 26px, 0) scale(0.985); }
}

@media (prefers-reduced-motion: reduce) {
  .sp-inspector-enter-active, .sp-inspector-leave-active, .sp-seg-thumb, .sp-ios-knob, .sp-check-badge, .sp-theme-card, .sp-wp-card, .wp-img {
    transition-duration: 1ms !important;
  }
}
</style>

<style>
html[data-sp-theme='ivory-paper'] .sp-inspector-sheet {
  --ins-text: rgba(15, 23, 42, 0.94);
  --ins-text-sub: rgba(51, 65, 85, 0.86);
  --ins-text-muted: rgba(100, 116, 139, 0.86);
  --ins-hairline: rgba(15, 23, 42, 0.09);
  --ins-group-bg: rgba(255, 255, 255, 0.72);
  --ins-group-hover: rgba(255, 255, 255, 0.92);
  --ins-seg-track: rgba(15, 23, 42, 0.065);
  --ins-seg-thumb: rgba(255, 255, 255, 0.96);
  --ins-seg-thumb-shadow: 0 2px 8px rgba(15, 23, 42, 0.1), inset 0 0.5px 0 rgba(255, 255, 255, 1);
  --ins-range-track: rgba(15, 23, 42, 0.12);
  --ins-switch-off: rgba(15, 23, 42, 0.16);
  --ins-btn-bg: rgba(15, 23, 42, 0.06);
  --ins-btn-hover: rgba(15, 23, 42, 0.11);
  background: rgba(248, 250, 254, 0.84);
  backdrop-filter: blur(40px) saturate(175%);
  -webkit-backdrop-filter: blur(40px) saturate(175%);
  border-color: rgba(15, 23, 42, 0.11);
  box-shadow: 0 20px 56px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.94);
}
html[data-sp-theme='ivory-paper'] .sp-inspector-sheet .sp-theme-card:hover { border-color: rgba(15, 23, 42, 0.22); }
html[data-sp-theme='ivory-paper'] .sp-inspector-sheet .sp-wp-card:hover { border-color: rgba(15, 23, 42, 0.24); }
html[data-sp-theme='warm-dusk'] .sp-inspector-sheet { background: rgba(30, 21, 18, 0.72); border-color: rgba(255, 234, 214, 0.18); }
</style>

import bondhusLakeImg from '@/assets/wallpapers/bondhus_lake.webp'
import alpineMistPeaksImg from '@/assets/wallpapers/alpine_mist_peaks.webp'
import fjordHorizonImg from '@/assets/wallpapers/fjord_horizon.webp'
import goldenMistLakeImg from '@/assets/wallpapers/golden_mist_lake.webp'
import lakeLouiseImg from '@/assets/wallpapers/lake_louise.webp'
import mountShastaLakeImg from '@/assets/wallpapers/mount_shasta_lake.webp'
import icelandAuroraImg from '@/assets/wallpapers/iceland_aurora.webp'
import milkywayAlpineImg from '@/assets/wallpapers/milkyway_alpine.webp'

import bondhusLakeThumb from '@/assets/wallpapers/thumbs/bondhus_lake.webp'
import alpineMistPeaksThumb from '@/assets/wallpapers/thumbs/alpine_mist_peaks.webp'
import fjordHorizonThumb from '@/assets/wallpapers/thumbs/fjord_horizon.webp'
import goldenMistLakeThumb from '@/assets/wallpapers/thumbs/golden_mist_lake.webp'
import lakeLouiseThumb from '@/assets/wallpapers/thumbs/lake_louise.webp'
import mountShastaLakeThumb from '@/assets/wallpapers/thumbs/mount_shasta_lake.webp'
import icelandAuroraThumb from '@/assets/wallpapers/thumbs/iceland_aurora.webp'
import milkywayAlpineThumb from '@/assets/wallpapers/thumbs/milkyway_alpine.webp'

export type PanelThemePreset = 'liquid-glass' | 'obsidian' | 'ivory-paper' | 'warm-dusk'

export interface ThemePresetMeta {
  id: PanelThemePreset
  name: string
  nameKey?: string
  subtitle: string
  subtitleKey?: string
  isLight: boolean
  previewBg: string
  previewCard: string
  previewAccent: string
  defaultBackdropPreset: string
  defaultMask: number
  defaultBackgroundBlur: number
  defaultGlassBlur: number
  defaultGlassOpacity: number
  defaultCardRadius: number
  defaultMaxWidth: number
  defaultIconSize: number
}

export interface BackdropPresetMeta {
  id: string
  name: string
  nameKey?: string
  kind: 'photo' | 'gradient' | 'custom'
  imageSrc?: string
  thumbSrc?: string
  resolution?: string
  css?: string
  defaultMask?: number
  recommendedTheme: PanelThemePreset
}

export const THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: 'liquid-glass',
    name: '液态毛玻璃',
    nameKey: 'themePicker.themes.liquidGlass.name',
    subtitle: 'visionOS 光学晶透',
    subtitleKey: 'themePicker.themes.liquidGlass.subtitle',
    isLight: false,
    previewBg: 'linear-gradient(140deg, #1b6b7a 0%, #3d98a8 52%, #7bb9d4 100%)',
    previewCard: 'rgba(255,255,255,0.34)',
    previewAccent: '#60c8ff',
    defaultBackdropPreset: 'bondhus-lake',
    defaultMask: 0.08,
    defaultBackgroundBlur: 0,
    defaultGlassBlur: 40,
    defaultGlassOpacity: 0.22,
    defaultCardRadius: 16,
    defaultMaxWidth: 1480,
    defaultIconSize: 48,
  },
  {
    id: 'obsidian',
    name: '深邃曜石',
    nameKey: 'themePicker.themes.obsidian.name',
    subtitle: '暗调磨砂 · 极客低噪',
    subtitleKey: 'themePicker.themes.obsidian.subtitle',
    isLight: false,
    previewBg: 'linear-gradient(145deg, #0b0d11 0%, #151922 60%, #0d1016 100%)',
    previewCard: 'rgba(34,39,50,0.86)',
    previewAccent: '#38bdf8',
    defaultBackdropPreset: 'iceland-aurora',
    defaultMask: 0.16,
    defaultBackgroundBlur: 0,
    defaultGlassBlur: 32,
    defaultGlassOpacity: 0.38,
    defaultCardRadius: 16,
    defaultMaxWidth: 1480,
    defaultIconSize: 48,
  },
  {
    id: 'ivory-paper',
    name: '极简白瓷',
    nameKey: 'themePicker.themes.ivoryPaper.name',
    subtitle: '柔和白砂 · 清爽明净',
    subtitleKey: 'themePicker.themes.ivoryPaper.subtitle',
    isLight: true,
    previewBg: 'linear-gradient(145deg, #f8f5ef 0%, #ece9e1 60%, #e4e9ee 100%)',
    previewCard: 'rgba(255,255,255,0.92)',
    previewAccent: '#0284c7',
    defaultBackdropPreset: 'mount-shasta-lake',
    defaultMask: 0.04,
    defaultBackgroundBlur: 0,
    defaultGlassBlur: 36,
    defaultGlassOpacity: 0.46,
    defaultCardRadius: 16,
    defaultMaxWidth: 1480,
    defaultIconSize: 48,
  },
  {
    id: 'warm-dusk',
    name: '流光暖砂',
    nameKey: 'themePicker.themes.warmDusk.name',
    subtitle: '落日余晖 · 琥珀磨砂',
    subtitleKey: 'themePicker.themes.warmDusk.subtitle',
    isLight: false,
    previewBg: 'linear-gradient(140deg, #271d1a 0%, #5c3c2e 55%, #2b201d 100%)',
    previewCard: 'rgba(255,240,224,0.24)',
    previewAccent: '#f3b574',
    defaultBackdropPreset: 'golden-mist-lake',
    defaultMask: 0.12,
    defaultBackgroundBlur: 0,
    defaultGlassBlur: 36,
    defaultGlassOpacity: 0.32,
    defaultCardRadius: 18,
    defaultMaxWidth: 1480,
    defaultIconSize: 48,
  },
]

export const BACKDROP_PRESETS: BackdropPresetMeta[] = [
  {
    id: 'bondhus-lake',
    name: '挪威翡翠湖',
    nameKey: 'themePicker.backdrops.bondhusLake',
    kind: 'photo',
    imageSrc: bondhusLakeImg,
    thumbSrc: bondhusLakeThumb,
    resolution: '4K',
    defaultMask: 0.08,
    recommendedTheme: 'liquid-glass',
  },
  {
    id: 'alpine-mist-peaks',
    name: '晨雾雪林',
    nameKey: 'themePicker.backdrops.alpineMistPeaks',
    kind: 'photo',
    imageSrc: alpineMistPeaksImg,
    thumbSrc: alpineMistPeaksThumb,
    resolution: '4K',
    defaultMask: 0.08,
    recommendedTheme: 'liquid-glass',
  },
  {
    id: 'fjord-horizon',
    name: '挪威蓝调峡湾',
    nameKey: 'themePicker.backdrops.fjordHorizon',
    kind: 'photo',
    imageSrc: fjordHorizonImg,
    thumbSrc: fjordHorizonThumb,
    resolution: '4K',
    defaultMask: 0.10,
    recommendedTheme: 'liquid-glass',
  },
  {
    id: 'golden-mist-lake',
    name: '琥珀晨雾湖',
    nameKey: 'themePicker.backdrops.goldenMistLake',
    kind: 'photo',
    imageSrc: goldenMistLakeImg,
    thumbSrc: goldenMistLakeThumb,
    resolution: '4K',
    defaultMask: 0.12,
    recommendedTheme: 'warm-dusk',
  },
  {
    id: 'lake-louise',
    name: '露易丝冰川湖',
    nameKey: 'themePicker.backdrops.lakeLouise',
    kind: 'photo',
    imageSrc: lakeLouiseImg,
    thumbSrc: lakeLouiseThumb,
    resolution: '4K',
    defaultMask: 0.08,
    recommendedTheme: 'liquid-glass',
  },
  {
    id: 'mount-shasta-lake',
    name: '沙斯塔雪山湖',
    nameKey: 'themePicker.backdrops.mountShastaLake',
    kind: 'photo',
    imageSrc: mountShastaLakeImg,
    thumbSrc: mountShastaLakeThumb,
    resolution: '4K',
    defaultMask: 0.04,
    recommendedTheme: 'ivory-paper',
  },
  {
    id: 'iceland-aurora',
    name: '冰岛极光之夜',
    nameKey: 'themePicker.backdrops.icelandAurora',
    kind: 'photo',
    imageSrc: icelandAuroraImg,
    thumbSrc: icelandAuroraThumb,
    resolution: '4K',
    defaultMask: 0.16,
    recommendedTheme: 'obsidian',
  },
  {
    id: 'milkyway-alpine',
    name: '星河山湖',
    nameKey: 'themePicker.backdrops.milkywayAlpine',
    kind: 'photo',
    imageSrc: milkywayAlpineImg,
    thumbSrc: milkywayAlpineThumb,
    resolution: '4K',
    defaultMask: 0.10,
    recommendedTheme: 'obsidian',
  },
  {
    id: 'twilight-mesh',
    name: '暮色流光',
    nameKey: 'themePicker.backdrops.twilightMesh',
    kind: 'gradient',
    recommendedTheme: 'liquid-glass',
    css: 'radial-gradient(ellipse 75% 60% at 12% 14%, rgba(72, 168, 232, 0.72) 0%, transparent 58%), radial-gradient(ellipse 68% 58% at 88% 18%, rgba(246, 178, 138, 0.62) 0%, transparent 56%), radial-gradient(ellipse 85% 62% at 52% 96%, rgba(28, 124, 148, 0.78) 0%, transparent 62%), linear-gradient(150deg, #16304b 0%, #245778 44%, #1e4b62 74%, #102438 100%)',
  },
  {
    id: 'aurora-mist',
    name: '极光雾影',
    nameKey: 'themePicker.backdrops.auroraMist',
    kind: 'gradient',
    recommendedTheme: 'obsidian',
    css: 'radial-gradient(ellipse 74% 52% at 14% 12%, rgba(56, 212, 176, 0.34) 0%, transparent 58%), radial-gradient(ellipse 64% 48% at 88% 20%, rgba(96, 165, 250, 0.30) 0%, transparent 54%), radial-gradient(ellipse 90% 62% at 50% 100%, rgba(10, 22, 36, 0.94) 0%, transparent 66%), linear-gradient(155deg, #09131c 0%, #112233 46%, #142a3a 74%, #0a121b 100%)',
  },
  {
    id: 'obsidian-depth',
    name: '曜石深邃',
    nameKey: 'themePicker.backdrops.obsidianDepth',
    kind: 'gradient',
    recommendedTheme: 'obsidian',
    css: 'radial-gradient(ellipse 65% 42% at 50% -5%, rgba(255, 255, 255, 0.065) 0%, transparent 65%), radial-gradient(ellipse 55% 40% at 85% 95%, rgba(56, 189, 248, 0.08) 0%, transparent 60%), linear-gradient(180deg, #0a0c10 0%, #11151d 55%, #090b0f 100%)',
  },
  {
    id: 'warm-horizon',
    name: '暖砂晨曦',
    nameKey: 'themePicker.backdrops.warmHorizon',
    kind: 'gradient',
    recommendedTheme: 'ivory-paper',
    css: 'radial-gradient(ellipse 76% 58% at 14% 12%, rgba(255, 232, 206, 0.92) 0%, transparent 60%), radial-gradient(ellipse 68% 56% at 86% 18%, rgba(196, 224, 248, 0.85) 0%, transparent 58%), radial-gradient(ellipse 70% 52% at 52% 94%, rgba(232, 216, 204, 0.72) 0%, transparent 62%), linear-gradient(162deg, #f8f5f0 0%, #eff2f6 52%, #ebeef3 100%)',
  },
  {
    id: 'custom-image',
    name: '自定义上传壁纸',
    nameKey: 'themePicker.backdrops.customImage',
    kind: 'custom',
    recommendedTheme: 'liquid-glass',
  },
]

const LEGACY_BACKDROP_ALIASES: Record<string, string> = {
  'dolomites-lake': 'bondhus-lake',
  'alpine-rose-dawn': 'bondhus-lake',
  'apple-twilight': 'alpine-mist-peaks',
  'sequoia-glacier': 'alpine-mist-peaks',
  'alpine-lake': 'fjord-horizon',
  'misty-peaks': 'alpine-mist-peaks',
  'ocean-dusk': 'mount-shasta-lake',
  'pacific-coast-dusk': 'golden-mist-lake',
  'autumn-loch': 'golden-mist-lake',
  'matterhorn-lake': 'lake-louise',
  'yosemite-valley': 'alpine-mist-peaks',
  'snowy-starlight': 'milkyway-alpine',
  'starry-beach': 'iceland-aurora',
  'apple-silk': 'twilight-mesh',
  'alpine-mist': 'aurora-mist',
  'carbon-slate': 'obsidian-depth',
  'morning-ivory': 'warm-horizon',
}

export function resolveBackdropPresetId(id?: string): string {
  if (!id)
    return BACKDROP_PRESETS[0].id
  const mapped = LEGACY_BACKDROP_ALIASES[id] || id
  const found = BACKDROP_PRESETS.find(item => item.id === mapped)
  return found ? found.id : BACKDROP_PRESETS[0].id
}

export function getThemePresetMeta(id?: string): ThemePresetMeta {
  return THEME_PRESETS.find(item => item.id === id) || THEME_PRESETS[0]
}

export function getBackdropPresetMeta(id?: string): BackdropPresetMeta {
  const resolvedId = resolveBackdropPresetId(id)
  return BACKDROP_PRESETS.find(item => item.id === resolvedId) || BACKDROP_PRESETS[0]
}

export function getBackdropPresetCss(id?: string): string {
  const found = getBackdropPresetMeta(id)
  return found.css || ''
}

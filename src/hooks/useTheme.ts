import type { GlobalThemeOverrides } from 'naive-ui'
import { computed, watch } from 'vue'
import { darkTheme, useOsTheme } from 'naive-ui'
import { useAppStore, usePanelState } from '@/store'
import { getThemePresetMeta } from '@/utils/themes'

const APPLE_FONT_SANS = '-apple-system, BlinkMacSystemFont, \'SF Pro Display\', \'SF Pro Text\', \'PingFang SC\', \'Hiragino Sans GB\', \'Microsoft YaHei\', \'Plus Jakarta Sans\', \'Segoe UI\', sans-serif'
const APPLE_FONT_MONO = '\'SF Mono\', \'JetBrains Mono\', ui-monospace, Menlo, monospace'

interface DarkPresetPalette {
  primary: string
  primaryHover: string
  primaryPressed: string
  accentSoft: string
  cardBg: string
  sheetBg: string
  popoverBg: string
  tooltipBg: string
  border: string
}

const DARK_PRESET_PALETTES: Record<string, DarkPresetPalette> = {
  'liquid-glass': {
    primary: '#60c8ff',
    primaryHover: '#84d5ff',
    primaryPressed: '#3ab4f5',
    accentSoft: 'rgba(96, 200, 255, 0.24)',
    cardBg: 'rgba(20, 32, 48, 0.78)',
    sheetBg: 'rgba(18, 25, 36, 0.88)',
    popoverBg: 'rgba(18, 25, 36, 0.90)',
    tooltipBg: 'rgba(14, 24, 38, 0.92)',
    border: 'rgba(255, 255, 255, 0.16)',
  },
  'obsidian': {
    primary: '#38bdf8',
    primaryHover: '#7dd3fc',
    primaryPressed: '#0284c7',
    accentSoft: 'rgba(56, 189, 248, 0.22)',
    cardBg: 'rgba(20, 24, 32, 0.84)',
    sheetBg: 'rgba(16, 20, 28, 0.90)',
    popoverBg: 'rgba(20, 24, 34, 0.92)',
    tooltipBg: 'rgba(14, 17, 24, 0.94)',
    border: 'rgba(255, 255, 255, 0.12)',
  },
  'warm-dusk': {
    primary: '#f3b574',
    primaryHover: '#f7c896',
    primaryPressed: '#e59a50',
    accentSoft: 'rgba(243, 181, 116, 0.24)',
    cardBg: 'rgba(38, 27, 22, 0.82)',
    sheetBg: 'rgba(30, 22, 19, 0.90)',
    popoverBg: 'rgba(38, 27, 22, 0.92)',
    tooltipBg: 'rgba(28, 20, 16, 0.94)',
    border: 'rgba(255, 234, 214, 0.18)',
  },
}

export function useTheme() {
  const appStore = useAppStore()
  const panelState = usePanelState()
  const OsTheme = useOsTheme()

  const activePreset = computed(() => {
    return getThemePresetMeta(panelState.panelConfig.themePreset || 'liquid-glass')
  })

  const isDark = computed(() => {
    // 主题预设显式决定明暗基调，若处于登录页等可回退 appStore.theme
    if (panelState.panelConfig.themePreset)
      return !activePreset.value.isLight
    if (appStore.theme === 'auto')
      return OsTheme.value === 'dark'
    return appStore.theme === 'dark'
  })

  const theme = computed(() => {
    return isDark.value ? darkTheme : undefined
  })

  const themeOverrides = computed<GlobalThemeOverrides>(() => {
    const preset = activePreset.value
    if (isDark.value) {
      const p = DARK_PRESET_PALETTES[preset.id] || DARK_PRESET_PALETTES['liquid-glass']
      return {
        common: {
          fontFamily: APPLE_FONT_SANS,
          fontFamilyMono: APPLE_FONT_MONO,
          primaryColor: p.primary,
          primaryColorHover: p.primaryHover,
          primaryColorPressed: p.primaryPressed,
          primaryColorSuppl: p.primary,
          borderRadius: '12px',
          borderRadiusSmall: '8px',
          cardColor: p.cardBg,
          modalColor: p.sheetBg,
          popoverColor: p.popoverBg,
        },
        Card: {
          borderRadius: '18px',
          borderColor: p.border,
          colorModal: p.sheetBg,
          closeBorderRadius: '999px',
        },
        Button: {
          borderRadiusMedium: '10px',
          borderRadiusSmall: '8px',
          borderRadiusLarge: '12px',
        },
        Input: {
          borderRadius: '10px',
        },
        Switch: {
          railColor: 'rgba(255, 255, 255, 0.20)',
          railColorActive: p.primary,
          buttonColor: '#ffffff',
          buttonBoxShadow: '0 2px 6px rgba(0, 0, 0, 0.28), 0 0 0 0.5px rgba(0, 0, 0, 0.08)',
          railBorderRadiusSmall: '999px',
          railBorderRadiusMedium: '999px',
          railBorderRadiusLarge: '999px',
          buttonBorderRadiusSmall: '999px',
          buttonBorderRadiusMedium: '999px',
          buttonBorderRadiusLarge: '999px',
          boxShadowFocus: `0 0 0 2px ${p.accentSoft}`,
        },
        Slider: {
          railColor: 'rgba(255, 255, 255, 0.18)',
          railColorHover: 'rgba(255, 255, 255, 0.26)',
          fillColor: p.primary,
          fillColorHover: p.primaryHover,
          handleColor: '#ffffff',
          handleSize: '16px',
          railHeight: '4px',
          handleBoxShadow: '0 2px 8px rgba(0, 0, 0, 0.36), 0 0 0 0.5px rgba(255, 255, 255, 0.24)',
          handleBoxShadowHover: '0 3px 12px rgba(0, 0, 0, 0.44), 0 0 0 1px rgba(255, 255, 255, 0.36)',
          handleBoxShadowActive: `0 2px 10px rgba(0, 0, 0, 0.46), 0 0 0 4px ${p.accentSoft}`,
          handleBoxShadowFocus: `0 2px 10px rgba(0, 0, 0, 0.46), 0 0 0 4px ${p.accentSoft}`,
          indicatorColor: p.tooltipBg,
          indicatorTextColor: 'rgba(255, 255, 255, 0.96)',
          indicatorBorderRadius: '8px',
        },
        Modal: {
          color: p.sheetBg,
          textColor: 'rgba(248, 250, 255, 0.96)',
          boxShadow: '0 32px 72px -18px rgba(4, 12, 24, 0.56), 0 8px 24px rgba(4, 12, 24, 0.22)',
        },
        Dialog: {
          borderRadius: '22px',
          border: `1px solid ${p.border}`,
          color: p.sheetBg,
          closeBorderRadius: '999px',
        },
        Dropdown: {
          borderRadius: '16px',
          padding: '6px',
          color: p.popoverBg,
          optionColorHover: 'rgba(255, 255, 255, 0.10)',
          optionColorActive: p.accentSoft,
          dividerColor: 'rgba(255, 255, 255, 0.10)',
        },
        Popover: {
          borderRadius: '16px',
          color: p.popoverBg,
          dividerColor: 'rgba(255, 255, 255, 0.10)',
          boxShadow: '0 20px 48px -12px rgba(4, 12, 24, 0.46), 0 4px 12px rgba(4, 12, 24, 0.18)',
        },
        Tooltip: {
          borderRadius: '10px',
          color: p.tooltipBg,
          textColor: 'rgba(255, 255, 255, 0.96)',
          padding: '6px 10px',
          boxShadow: '0 10px 26px -6px rgba(4, 12, 24, 0.42)',
        },
        Drawer: {
          borderRadius: '20px',
          color: p.sheetBg,
          headerBorderBottom: `1px solid ${p.border}`,
          footerBorderTop: `1px solid ${p.border}`,
          closeBorderRadius: '999px',
          boxShadow: '0 24px 64px -14px rgba(4, 12, 24, 0.52)',
        },
      }
    }

    const lightBorder = 'rgba(15, 23, 42, 0.10)'
    const lightSheet = 'rgba(252, 253, 255, 0.94)'
    const lightPopover = 'rgba(252, 253, 255, 0.94)'
    return {
      common: {
        fontFamily: APPLE_FONT_SANS,
        fontFamilyMono: APPLE_FONT_MONO,
        primaryColor: '#0284c7',
        primaryColorHover: '#0369a1',
        primaryColorPressed: '#075985',
        primaryColorSuppl: '#0284c7',
        borderRadius: '12px',
        borderRadiusSmall: '8px',
        cardColor: 'rgba(250, 251, 254, 0.82)',
        modalColor: lightSheet,
        popoverColor: lightPopover,
      },
      Card: {
        borderRadius: '18px',
        borderColor: lightBorder,
        colorModal: lightSheet,
        closeBorderRadius: '999px',
      },
      Button: {
        borderRadiusMedium: '10px',
        borderRadiusSmall: '8px',
        borderRadiusLarge: '12px',
      },
      Input: {
        borderRadius: '10px',
      },
      Switch: {
        railColor: 'rgba(15, 23, 42, 0.16)',
        railColorActive: '#0284c7',
        buttonColor: '#ffffff',
        buttonBoxShadow: '0 2px 5px rgba(15, 23, 42, 0.18), 0 0 0 0.5px rgba(15, 23, 42, 0.06)',
        railBorderRadiusSmall: '999px',
        railBorderRadiusMedium: '999px',
        railBorderRadiusLarge: '999px',
        buttonBorderRadiusSmall: '999px',
        buttonBorderRadiusMedium: '999px',
        buttonBorderRadiusLarge: '999px',
        boxShadowFocus: '0 0 0 2px rgba(2, 132, 199, 0.22)',
      },
      Slider: {
        railColor: 'rgba(15, 23, 42, 0.12)',
        railColorHover: 'rgba(15, 23, 42, 0.18)',
        fillColor: '#0284c7',
        fillColorHover: '#0369a1',
        handleColor: '#ffffff',
        handleSize: '16px',
        railHeight: '4px',
        handleBoxShadow: '0 2px 6px rgba(15, 23, 42, 0.18), 0 0 0 0.5px rgba(15, 23, 42, 0.10)',
        handleBoxShadowHover: '0 3px 10px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(15, 23, 42, 0.12)',
        handleBoxShadowActive: '0 2px 8px rgba(15, 23, 42, 0.20), 0 0 0 4px rgba(2, 132, 199, 0.18)',
        handleBoxShadowFocus: '0 2px 8px rgba(15, 23, 42, 0.20), 0 0 0 4px rgba(2, 132, 199, 0.18)',
        indicatorColor: 'rgba(250, 251, 254, 0.96)',
        indicatorTextColor: 'rgba(15, 23, 42, 0.94)',
        indicatorBorderRadius: '8px',
      },
      Modal: {
        color: lightSheet,
        textColor: 'rgba(15, 23, 42, 0.94)',
        boxShadow: '0 28px 64px -16px rgba(15, 23, 42, 0.18), 0 6px 18px rgba(15, 23, 42, 0.08)',
      },
      Dialog: {
        borderRadius: '22px',
        border: `1px solid ${lightBorder}`,
        color: lightSheet,
        closeBorderRadius: '999px',
      },
      Dropdown: {
        borderRadius: '16px',
        padding: '6px',
        color: lightPopover,
        optionColorHover: 'rgba(15, 23, 42, 0.06)',
        optionColorActive: 'rgba(2, 132, 199, 0.12)',
        dividerColor: 'rgba(15, 23, 42, 0.08)',
      },
      Popover: {
        borderRadius: '16px',
        color: lightPopover,
        dividerColor: 'rgba(15, 23, 42, 0.08)',
        boxShadow: '0 18px 42px -12px rgba(15, 23, 42, 0.16), 0 4px 12px rgba(15, 23, 42, 0.06)',
      },
      Tooltip: {
        borderRadius: '10px',
        color: 'rgba(250, 251, 254, 0.94)',
        textColor: 'rgba(15, 23, 42, 0.94)',
        padding: '6px 10px',
        boxShadow: '0 10px 24px -6px rgba(15, 23, 42, 0.14)',
      },
      Drawer: {
        borderRadius: '20px',
        color: lightSheet,
        headerBorderBottom: `1px solid ${lightBorder}`,
        footerBorderTop: `1px solid ${lightBorder}`,
        closeBorderRadius: '999px',
        boxShadow: '0 24px 56px -14px rgba(15, 23, 42, 0.18)',
      },
    }
  })

  watch(
    () => {
      const cfg = panelState.panelConfig
      const iconSize = Math.min(88, Math.max(36, Math.round(Number(cfg.iconSize) || activePreset.value.defaultIconSize || 48)))
      return [
        isDark.value,
        activePreset.value.id,
        cfg.glassFrostStyle || 'crystal',
        cfg.cardGlassBlur ?? activePreset.value.defaultGlassBlur,
        cfg.glassOpacity ?? activePreset.value.defaultGlassOpacity,
        cfg.cardRadius ?? activePreset.value.defaultCardRadius,
        iconSize,
      ] as const
    },
    ([dark, presetId, frostStyle, blurPx, frostAlpha, radiusPx, iconSize]) => {
      const root = document.documentElement
      root.setAttribute('data-sp-theme', presetId)
      root.setAttribute('data-sp-frost', frostStyle)
      root.style.setProperty('--sp-blur', `${blurPx}px`)
      root.style.setProperty('--sp-frost-alpha', `${frostAlpha}`)
      root.style.setProperty('--sp-radius-card', `${radiusPx}px`)
      root.style.setProperty('--sp-icon-size', `${iconSize}px`)
      root.style.setProperty('--sp-icon-radius', `${Math.round(iconSize * 0.27)}px`)
      root.style.setProperty('--sp-icon-cell-min', `${Math.max(66, iconSize + 28)}px`)
      root.style.setProperty('--sp-icon-cell-min-bento', `${Math.max(64, iconSize + 22)}px`)
      root.style.setProperty('--sp-info-icon-box', `${Math.round(iconSize * 0.67)}px`)
      if (dark)
        root.classList.add('dark')
      else
        root.classList.remove('dark')
    },
    { immediate: true },
  )

  return { theme, themeOverrides, isDark, activePreset }
}

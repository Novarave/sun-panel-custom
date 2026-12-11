import { ss } from '@/utils/storage'
import { PanelPanelConfigStyleEnum, PanelStateNetworkModeEnum } from '@/enums'
import defaultBackground from '@/assets/wallpapers/bondhus_lake.webp'
const LOCAL_NAME = 'panelStorage'

const defaultFooterHtml = '<div class="flex justify-center text-slate-300" style="margin-top:100px">Powered By <a href="https://github.com/hslr-s/sun-panel" target="_blank" class="ml-[5px]">Sun-Panel</a></div>'

export function defaultStatePanelConfig(): Panel.panelConfig {
  return {
    backgroundImageSrc: defaultBackground,
    backgroundBlur: 0,
    backgroundMaskNumber: 0.08,
    iconStyle: PanelPanelConfigStyleEnum.icon,
    iconTextColor: '#ffffff',
    iconTextInfoHideDescription: false,
    iconTextIconHideTitle: false,
    logoShow: true,
    logoText: 'Sun-Panel',
    logoImageSrc: '',
    clockShow: true,
    clockShowSecond: false,
    searchBoxShow: true,
    searchBoxSearchIcon: true,
    searchBoxBackground: 'rgba(255,255,255,0.18)',
    searchBoxBorderColor: 'rgba(255,255,255,0.36)',
    searchBoxTextColor: '#ffffff',
    marginBottom: 4,
    marginTop: 1,
    maxWidth: 1480,
    maxWidthUnit: 'px',
    marginX: 6,
    footerHtml: defaultFooterHtml,
    systemMonitorShow: false,
    systemMonitorShowTitle: true,
    systemMonitorPublicVisitModeShow: false,
    netModeChangeButtonShow: true,
    netModeChangeAuto: false,
    netModeChangeAutoMaxPingMs: 200,
    themePreset: 'liquid-glass',
    backdropPreset: 'bondhus-lake',
    probeWidgetShow: true,
    serviceHealthWidgetShow: true,
    groupNavBarShow: true,
    cardGlassBlur: 40,
    cardDensity: 'icon',
    cardRadius: 16,
    iconSize: 48,
    glassOpacity: 0.22,
    glassFrostStyle: 'crystal',
    groupTrayGlass: true,
    smartSideBySide: true,
    bentoCockpitShow: true,
    bottomDockShow: true,
    groupTraySizes: {},
  }
}

export function defaultState(): Panel.State {
  return {
    rightSiderCollapsed: false,
    leftSiderCollapsed: false,
    networkMode: PanelStateNetworkModeEnum.wan,
    panelConfig: { ...defaultStatePanelConfig() },
    itemGroupCardCacheData: [],
  }
}

export function getLocalState(): Panel.State {
  const localState = ss.get(LOCAL_NAME)
  const base = defaultState()
  if (!localState)
    return base
  return {
    ...base,
    ...localState,
    panelConfig: {
      ...defaultStatePanelConfig(),
      ...(localState.panelConfig || {}),
    },
  }
}

export function setLocalState(state: Panel.State) {
  ss.set(LOCAL_NAME, state)
}

export function removeLocalState() {
  ss.remove(LOCAL_NAME)
}

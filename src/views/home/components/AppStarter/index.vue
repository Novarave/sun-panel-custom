<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { NLayout, NLayoutContent, NLayoutSider, NSpace } from 'naive-ui'
import { getAppList } from '../common'
import { EditItem } from '@/views/home/components'
import { useAuthStore } from '@/store'
import { AppLoader, SModal, SvgIcon } from '@/components/common'
import { t } from '@/locales'
import { type SystemApp, systemApps } from '@/utils/cmn/builtInApps'
import { PanelCardType, PanelItemIconTypeEnum, PanelItemOpenMethodEnum } from '@/enums'
import { useTriggerUpdateItemData } from '@/hooks/useTriggerUpdateItemData'

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'update:visible', visible: boolean): void
}>()

const componentName = ref('UserInfo')
const collapsed = ref(false)
const screenWidth = ref(0)
const isSmallScreen = ref(false)
const defaultTitle = t('appLauncher.title')
const title = ref('')
const height = ref('600px')
const maxWidth = ref('1000px')

const editItemInfoShow = ref(false)
const editItemInfo = ref<Panel.Info | null>({
  icon: {
    itemType: PanelItemIconTypeEnum.url,
    src: '',
  },
  title: '',
  cardType: PanelCardType.BuiltInApp,
  openMethod: PanelItemOpenMethodEnum.currentTab,
  url: '',
})

const apps = ref<SystemApp[]>(systemApps)

const authStore = useAuthStore()

const show = computed({
  get: () => props.visible,
  set: (visible: boolean) => {
    emit('update:visible', visible)
  },
})

function handleClickApp(item: SystemApp) {
  componentName.value = item.componentName
  if (isSmallScreen.value)
    collapsed.value = true
}

function getScreenWidth() {
  return window.innerWidth
}

function handleResize() {
  screenWidth.value = getScreenWidth()
  if (screenWidth.value < 640) {
    collapsed.value = true
    isSmallScreen.value = true
  }
  else {
    collapsed.value = false
    isSmallScreen.value = false
  }
}
function handleClickAppAdd(app: SystemApp) {
  editItemInfo.value = {
    icon: {
      itemType: PanelItemIconTypeEnum.online,
      text: app.icon,
    },
    title: app.name,
    cardType: PanelCardType.BuiltInApp,
    openMethod: PanelItemOpenMethodEnum.currentTab,
    url: '',
    description: t('iconItem.builtinApp'),
    expandParam: {
      systemAppName: app.componentName,
    },
  }
  editItemInfoShow.value = true
}
function handleEditSuccess() {
  useTriggerUpdateItemData().triggerUpdate()
  editItemInfoShow.value = false
}

// function handleMaxMinButton() {
//   height.value = 'calc(100vh - 70px)'
//   maxWidth.value = '100vw'
// }

// 触发更新菜单
watch(() => props.visible, (newValue) => {
  if (newValue) {
    apps.value = getAppList(apps.value, authStore.userInfo?.role || 0)
  }
}, { immediate: true })

onMounted(() => {
  window.addEventListener('resize', handleResize)
  handleResize()
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
})
</script>

<template>
  <div>
    <SModal
      v-model:show="show"
      class="sp-settings-modal"
      :style="{ maxWidth }"
      size="small"
      move
    >
      <!-- <template #header-extra>
        <NButton size="small" @click="handleMaxMinButton">
          最大化
        </NButton>
      </template> -->
      <template #header>
        <div class="sp-settings-header select-none">
          <button
            type="button"
            class="sp-settings-toggle-btn"
            :title="collapsed ? '展开侧边栏' : '收起侧边栏'"
            @click="collapsed = !collapsed"
          >
            <SvgIcon
              class="sp-settings-toggle-icon"
              :icon="collapsed ? 'tabler-layout-sidebar-right-collapse-filled' : 'tabler-layout-sidebar-left-collapse-filled'"
            />
          </button>
          <span class="sp-settings-title" @click="collapsed = !collapsed">
            {{ title === '' ? defaultTitle : title }}
          </span>
        </div>
      </template>
      <div class="w-full h-full app-starter-modal-content">
        <NSpace vertical size="large" style="height: 100%;width: 100%;">
          <NLayout has-sider class="sp-settings-layout">
            <NLayoutSider
              v-model:collapsed="collapsed"
              collapse-mode="width"
              :collapsed-width="0"
              :width="isSmallScreen ? '100%' : 240"
              style="height: 100%;"
              content-style="overflow: hidden"
            >
              <div class="sp-settings-sider-wrap w-full h-full">
                <div
                  class="sp-settings-sidebar sp-scroll overflow-auto"
                  :style="{
                    width: isSmallScreen ? '100%' : '226px',
                    minWidth: '200px',
                    height,
                  }"
                >
                  <div
                    v-for="(item, index) in apps"
                    :key="index"
                    class="sp-settings-nav-item"
                    :class="{ 'is-active': componentName === item.componentName }"
                    @click="handleClickApp(item)"
                  >
                    <div class="sp-settings-nav-main">
                      <span class="sp-settings-nav-icon">
                        <SvgIcon :icon="item.icon" />
                      </span>
                      <span class="sp-settings-nav-label">{{ item.name }}</span>
                    </div>
                    <!-- 更多按钮 -->
                    <button
                      v-if="componentName === item.componentName"
                      type="button"
                      class="sp-settings-add-btn"
                      @click.stop="handleClickAppAdd(item)"
                    >
                      <SvgIcon icon="fluent--square-add-16-regular" style="width: 16px;height: 16px;" />
                    </button>
                  </div>
                </div>
              </div>
            </NLayoutSider>
            <NLayoutContent :content-style="{ height }">
              <div
                class="sp-settings-content sp-scroll overflow-auto sm:min-w-[300px] min-w-0 h-full"
                :class="(isSmallScreen && !collapsed) ? 'opacity-0 pointer-events-none' : 'opacity-100'"
              >
                <AppLoader :component-name="componentName" class="h-full" />
              </div>
            </NLayoutContent>
          </NLayout>
        </NSpace>
      </div>
    </SModal>

    <EditItem v-model:visible="editItemInfoShow" :item-info="editItemInfo" is-out-add @done="handleEditSuccess" />
  </div>
</template>

<style scoped>
.sp-settings-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sp-settings-toggle-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid var(--sp-hairline, var(--sp-border));
  background: var(--sp-surface-subtle);
  color: var(--sp-accent, var(--n-color-target));
  cursor: pointer;
  transition:
    background-color 180ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 180ms ease,
    transform 150ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.sp-settings-toggle-btn:hover {
  background: var(--sp-surface-hover);
  border-color: var(--sp-border-hover);
}

.sp-settings-toggle-btn:active {
  transform: scale(0.93);
}

.sp-settings-toggle-icon {
  font-size: 18px;
  transition: transform 240ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.sp-settings-title {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--sp-text-primary);
  cursor: pointer;
}

.sp-settings-layout {
  border-radius: 14px;
}

.sp-settings-sider-wrap {
  background: transparent;
  padding-right: 12px;
}

.sp-settings-sidebar {
  padding: 8px;
  border-radius: 14px;
  background: var(--sp-inner-card-bg, var(--sp-surface-subtle));
  border: 1px solid var(--sp-hairline, var(--sp-border));
}

.sp-settings-nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  margin-bottom: 3px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-text-secondary);
  cursor: pointer;
  user-select: none;
  transition:
    background-color 160ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 160ms ease,
    color 160ms ease,
    transform 140ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.sp-settings-nav-item:last-child {
  margin-bottom: 0;
}

.sp-settings-nav-item:hover {
  background: var(--sp-surface-subtle);
  color: var(--sp-text-primary);
}

.sp-settings-nav-item:active {
  transform: scale(0.985);
}

.sp-settings-nav-item.is-active {
  background: var(--sp-accent-soft);
  background: color-mix(in srgb, var(--sp-accent) 18%, var(--sp-surface-subtle, transparent));
  border-color: var(--sp-hairline, var(--sp-border));
  border-color: color-mix(in srgb, var(--sp-accent) 32%, transparent);
  color: var(--sp-text-primary);
}

.sp-settings-nav-main {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  flex: 1;
}

.sp-settings-nav-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  font-size: 16px;
  flex-shrink: 0;
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, transparent);
  color: var(--sp-text-secondary);
  transition:
    background-color 180ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    color 180ms ease,
    border-color 180ms ease;
}

.sp-settings-nav-item.is-active .sp-settings-nav-icon {
  background: var(--sp-accent);
  color: #ffffff;
  border-color: transparent;
}

.sp-settings-nav-label {
  font-size: 13px;
  font-weight: 500;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sp-settings-nav-item.is-active .sp-settings-nav-label {
  font-weight: 600;
}

.sp-settings-add-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-left: auto;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--sp-text-secondary);
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background-color 160ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    color 160ms ease,
    transform 140ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

.sp-settings-add-btn:hover {
  background: var(--sp-surface-subtle);
  color: var(--sp-accent, var(--n-color-target));
}

.sp-settings-add-btn:active {
  transform: scale(0.92);
}

.sp-settings-content {
  border-radius: 14px;
  background: var(--sp-inner-card-bg, var(--sp-surface-subtle));
  border: 1px solid var(--sp-hairline, var(--sp-border));
  transition: opacity 240ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1));
}

@media (max-width: 639px) {
  .sp-settings-sider-wrap {
    padding-right: 0;
  }
}
</style>

<style>
.sp-settings-modal.n-card {
  border-radius: 20px !important;
  background: var(--sp-mat-sheet, var(--sp-surface-modal)) !important;
  border: 1px solid var(--sp-mat-sheet-border, var(--sp-hairline, var(--sp-border))) !important;
  box-shadow:
    var(--sp-highlight-top),
    0 32px 84px -18px rgba(0, 0, 0, 0.5),
    0 8px 24px -6px rgba(0, 0, 0, 0.22) !important;
  backdrop-filter: blur(calc(var(--sp-blur, 36px) + 12px)) saturate(var(--sp-saturate, 200%));
  -webkit-backdrop-filter: blur(calc(var(--sp-blur, 36px) + 12px)) saturate(var(--sp-saturate, 200%));
  overflow: hidden;
}

[data-sp-theme='ivory-paper'] .sp-settings-modal.n-card {
  box-shadow:
    var(--sp-highlight-top),
    0 28px 64px -16px rgba(15, 23, 42, 0.18),
    0 6px 18px -4px rgba(15, 23, 42, 0.08) !important;
}

.sp-settings-modal.n-card > .n-card-header {
  padding: 13px 18px !important;
  border-bottom: 1px solid var(--sp-hairline, var(--sp-border));
}

.sp-settings-modal.n-card > .n-card__content {
  padding: 14px 16px 16px !important;
}

.app-starter-modal-content .n-layout,
.app-starter-modal-content .n-layout-sider,
.app-starter-modal-content .n-layout-content {
  background-color: transparent !important;
}
</style>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NEllipsis, NTooltip } from 'naive-ui'
import type { PanelPanelConfigStyleEnum } from '@/enums'
import { ItemCard, ItemIcon } from '@/components/common'
import { defaultItemCardBackgroundColor } from '@/utils/defaultData'
import { extractCardHealthConfig, useCardHealth } from '@/hooks/useCardHealth'
import { usePanelState } from '@/store'

interface Prop {
  itemInfo: Panel.ItemInfo
  backgroundColor?: string
  iconTextColor?: string
  iconTextInfoHideDescription: boolean
  iconTextIconHideTitle: boolean
  cardStyle: PanelPanelConfigStyleEnum
  sortStatus: boolean
}
const props = defineProps<Prop>()

const panelState = usePanelState()
const iconSize = computed(() => Math.min(88, Math.max(36, Math.round(Number(panelState.panelConfig.iconSize) || 48))))
const infoIconBoxSize = computed(() => Math.round(iconSize.value * 0.67))
const infoIconInnerSize = computed(() => Math.max(20, Math.round(infoIconBoxSize.value * 0.82)))

const { getStatus } = useCardHealth()
const healthConfig = computed(() => extractCardHealthConfig(props.itemInfo))
const healthStatus = computed(() => getStatus(props.itemInfo))

const defaultBackground = defaultItemCardBackgroundColor
const isDefaultBg = computed(() => {
  const bg = (props.backgroundColor || '').trim().toLowerCase()
  return !bg || bg === defaultBackground.toLowerCase()
})

const calculateLuminance = (color: string) => {
  const hex = color.replace(/^#/, '')
  if (hex.length < 6)
    return 0
  const r = parseInt(hex.substring(0, 2), 16)
  const g = parseInt(hex.substring(2, 4), 16)
  const b = parseInt(hex.substring(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

const textColor = ref('')

function autoColor() {
  if (isDefaultBg.value)
    return 'var(--sp-text-primary)'
  const luminance = calculateLuminance(props.backgroundColor || '')
  return luminance > 0.58 ? '#181c24' : '#ffffff'
}

const resolvedTextColor = computed(() => {
  const raw = (props.iconTextColor || '').trim().toLowerCase()
  if (raw && raw !== '#fff' && raw !== '#ffffff' && raw !== '#ffffffff' && raw !== 'white' && !raw.startsWith('rgba(255,255,255') && !raw.startsWith('rgba(255, 255, 255'))
    return props.iconTextColor
  return textColor.value || 'var(--sp-text-primary)'
})

const resolvedDescColor = computed(() => {
  if (isDefaultBg.value)
    return 'var(--sp-text-muted)'
  return textColor.value === '#181c24' ? 'rgba(24,28,36,0.62)' : 'rgba(255,255,255,0.66)'
})

watch(() => props.backgroundColor, () => {
  textColor.value = autoColor()
})

onMounted(() => {
  textColor.value = autoColor()
})
</script>

<template>
  <div class="app-icon w-full">
    <ItemCard
      :card-type-style="cardStyle"
      :background-color="backgroundColor"
      :icon-text-icon-hide-title="iconTextIconHideTitle"
      :icon-text-color="iconTextColor"
      :icon-text="itemInfo?.title"
    >
      <template #small>
        <div
          class="app-icon-small-icon relative overflow-hidden flex items-center justify-center"
          :style="{ width: `${iconSize}px`, height: `${iconSize}px` }"
          :title="itemInfo?.description || itemInfo?.title"
        >
          <ItemIcon :item-icon="itemInfo?.icon" :size="iconSize" :color="textColor" :fallback-text="itemInfo?.title" />

          <!-- 高密图标模式右上角微状态呼吸点 -->
          <NTooltip v-if="healthConfig && healthStatus" trigger="hover">
            <template #trigger>
              <span
                class="small-health-dot sp-dot"
                :class="healthStatus.status === 'up' ? 'sp-dot-up sp-dot-live' : healthStatus.status === 'degraded' ? 'sp-dot-degraded' : 'sp-dot-down'"
              />
            </template>
            <div class="text-xs sp-mono leading-5">
              <div>{{ healthStatus.status === 'up' ? '在线' : healthStatus.status === 'degraded' ? '预警' : '异常' }} · {{ healthStatus.latencyMs }}ms</div>
              <div v-if="healthStatus.message">
                {{ healthStatus.message }}
              </div>
              <div v-if="healthStatus.sslDaysLeft >= 0">
                SSL 剩余 {{ healthStatus.sslDaysLeft }} 天 ({{ healthStatus.sslExpiresAt }})
              </div>
            </div>
          </NTooltip>
        </div>
      </template>

      <template #info>
        <!-- 精致轻盈图标框 -->
        <div
          class="icon-frame flex-shrink-0 flex items-center justify-center overflow-hidden mr-2"
          :style="{ width: `${infoIconBoxSize}px`, height: `${infoIconBoxSize}px`, borderRadius: `${Math.max(7, Math.round(infoIconBoxSize * 0.28))}px` }"
        >
          <ItemIcon
            :item-icon="itemInfo?.icon"
            :size="infoIconInnerSize"
            class="overflow-hidden"
            :style="{ borderRadius: `${Math.max(5, Math.round(infoIconInnerSize * 0.27))}px` }"
            :color="textColor"
            :fallback-text="itemInfo?.title"
          />
        </div>

        <!-- 文字 + 轻盈微状态指示 -->
        <div class="flex-1 min-w-0" :style="{ color: resolvedTextColor }">
          <div class="flex items-center justify-between gap-1.5">
            <div class="font-medium text-[13px] leading-tight min-w-0 flex-1">
              <NEllipsis>
                {{ itemInfo?.title }}
              </NEllipsis>
            </div>

            <!-- 极简呼吸圆点 + 轻量延迟数字（不再用厚重色块） -->
            <NTooltip v-if="healthConfig" trigger="hover">
              <template #trigger>
                <span class="card-health-lite sp-mono" :class="healthStatus ? `is-${healthStatus.status}` : 'is-pending'">
                  <span
                    class="sp-dot !w-[5.5px] !h-[5.5px]"
                    :class="healthStatus
                      ? (healthStatus.status === 'up' ? 'sp-dot-up sp-dot-live' : healthStatus.status === 'degraded' ? 'sp-dot-degraded' : 'sp-dot-down')
                      : 'sp-dot-pending'"
                  />
                  <span v-if="healthStatus" class="health-ms">
                    {{ healthStatus.status === 'down' ? 'OFF' : `${healthStatus.latencyMs}ms` }}
                  </span>
                </span>
              </template>
              <div v-if="healthStatus" class="text-xs sp-mono leading-5">
                <div>状态：{{ healthStatus.status === 'up' ? '运行正常' : healthStatus.status === 'degraded' ? '存在预警' : '无法访问' }}</div>
                <div>耗时：{{ healthStatus.latencyMs }}ms · {{ healthStatus.checkedAt }}</div>
                <div v-if="healthStatus.message">
                  详情：{{ healthStatus.message }}
                </div>
                <div v-if="healthStatus.sslDaysLeft >= 0">
                  SSL 证书：剩余 {{ healthStatus.sslDaysLeft }} 天 ({{ healthStatus.sslExpiresAt }})
                </div>
              </div>
              <div v-else class="text-xs">
                正在检测服务状态...
              </div>
            </NTooltip>
          </div>

          <div
            v-if="!iconTextInfoHideDescription"
            class="mt-0.5 flex items-center justify-between gap-1.5"
            :style="{ color: resolvedDescColor }"
          >
            <NEllipsis :line-clamp="1" class="text-[11px] leading-tight flex-1">
              {{ itemInfo?.description || (itemInfo?.url ? itemInfo.url.replace(/^https?:\/\//, '').replace(/\/$/, '') : '') }}
            </NEllipsis>
            <span
              v-if="healthStatus && healthStatus.sslDaysLeft >= 0 && healthStatus.sslDaysLeft <= 14"
              class="ssl-warn-dot sp-mono"
              :title="`SSL 证书仅剩 ${healthStatus.sslDaysLeft} 天`"
            >
              {{ healthStatus.sslDaysLeft }}d
            </span>
          </div>
        </div>
      </template>
    </ItemCard>
  </div>
</template>

<style scoped>
.icon-frame {
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-hairline, var(--sp-border));
  box-shadow: inset 0 0.5px 0 rgba(255, 255, 255, 0.24);
  transition:
    transform 220ms var(--sp-ease-apple, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 180ms ease;
}

.app-icon:hover .icon-frame {
  transform: scale(1.055);
  border-color: var(--sp-border-hover);
}

.app-icon:active .icon-frame {
  transform: scale(0.96);
}

.small-health-dot {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 6.5px;
  height: 6.5px;
  border: 1px solid rgba(255, 255, 255, 0.5);
}

.card-health-lite {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  line-height: 1;
  flex-shrink: 0;
  opacity: 0.92;
}

.card-health-lite.is-up .health-ms {
  color: var(--sp-text-muted);
}

.card-health-lite.is-degraded .health-ms {
  color: var(--sp-warn);
}

.card-health-lite.is-down .health-ms {
  color: var(--sp-danger);
}

.ssl-warn-dot {
  font-size: 10px;
  padding: 0.5px 4px;
  border-radius: 4px;
  background: var(--sp-warn-soft);
  color: var(--sp-warn);
  flex-shrink: 0;
}
</style>

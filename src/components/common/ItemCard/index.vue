<script setup lang="ts">
import { computed } from 'vue'
import { PanelPanelConfigStyleEnum } from '@/enums'

interface Prop {
  cardTypeStyle: PanelPanelConfigStyleEnum
  class?: string
  backgroundColor?: string
  iconTextIconHideTitle?: boolean // 隐藏小图标标题
  iconTextColor?: string // 小图标文字颜色
  iconText?: string // 小图标文字
}

const props = withDefaults(defineProps<Prop>(), {})

const defaultBackgrounds = new Set(['', '#2a2a2a6b', '#2A2A2A6B'])

const customBgStyle = computed(() => {
  const bg = (props.backgroundColor || '').trim()
  if (!bg || defaultBackgrounds.has(bg)) {
    return {}
  }
  return {
    backgroundColor: bg,
  }
})

const resolvedLabelColor = computed(() => {
  const raw = (props.iconTextColor || '').trim().toLowerCase()
  if (!raw || raw === 'white' || raw.startsWith('rgb(255') || raw.startsWith('rgba(255')) {
    return 'var(--sp-text-primary)'
  }
  const hex = raw.replace(/^#/, '')
  if (/^[0-9a-f]{3}$/.test(hex)) {
    const r = parseInt(hex[0] + hex[0], 16)
    const g = parseInt(hex[1] + hex[1], 16)
    const b = parseInt(hex[2] + hex[2], 16)
    if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.72)
      return 'var(--sp-text-primary)'
  }
  else if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.72)
      return 'var(--sp-text-primary)'
  }
  return props.iconTextColor
})
</script>

<template>
  <div class="item-card w-full">
    <!-- 精致轻盈横卡 -->
    <div
      v-if="cardTypeStyle === PanelPanelConfigStyleEnum.info"
      class="item-card-info sp-glass-card sp-glass-card-interactive w-full flex items-center"
      :class="props.class"
      :style="customBgStyle"
    >
      <slot name="info" />
    </div>

    <!-- Apple macOS Launchpad 全出血圆角方图标（跟随全局 --sp-icon-size 动态缩放） -->
    <div
      v-if="cardTypeStyle === PanelPanelConfigStyleEnum.icon"
      class="item-card-small sp-item-card-small flex flex-col items-center"
    >
      <div
        class="item-card-small-icon overflow-hidden sunpanel mx-auto flex items-center justify-center"
        :class="props.class"
        :style="customBgStyle"
      >
        <slot name="small" />
      </div>

      <div
        v-if="!iconTextIconHideTitle"
        class="item-card-small-title text-center cursor-pointer mt-[6px] text-[11px] leading-tight font-medium truncate"
        :style="{ color: resolvedLabelColor }"
      >
        {{ iconText }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.item-card-info {
  min-height: max(48px, calc(var(--sp-info-icon-box, 32px) + 16px));
  padding: 6px 10px;
}

.item-card-small {
  padding: 4px 2px 3px;
  border-radius: 14px;
}

.item-card-small-icon {
  position: relative;
  width: var(--sp-icon-size, 48px);
  height: var(--sp-icon-size, 48px);
  border-radius: var(--sp-icon-radius, 13px);
  background: linear-gradient(155deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.10));
  box-shadow:
    inset 0 0.75px 0 rgba(255, 255, 255, 0.56),
    inset 0 0 0 0.5px rgba(255, 255, 255, 0.22),
    0 8px 18px -5px rgba(3, 10, 20, 0.34),
    0 2px 5px rgba(3, 10, 20, 0.16);
  transition:
    transform 240ms var(--sp-ease-spring, cubic-bezier(0.22, 1.12, 0.36, 1)),
    box-shadow 220ms var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
}

.item-card-small:hover .item-card-small-icon {
  will-change: transform;
  transform: translateY(-2.5px) scale(1.065);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.72),
    inset 0 0 0 0.5px rgba(255, 255, 255, 0.34),
    0 12px 24px -6px rgba(3, 10, 20, 0.42),
    0 4px 10px rgba(3, 10, 20, 0.20);
}

.item-card-small:active .item-card-small-icon {
  will-change: transform;
  transform: scale(0.96);
  transition:
    transform var(--sp-dur-micro, 160ms) var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1)),
    box-shadow var(--sp-dur-micro, 160ms) var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
}

.item-card-small-title {
  max-width: min(100%, max(78px, calc(var(--sp-icon-size, 48px) + 28px)));
  letter-spacing: -0.01em;
  text-shadow: var(--sp-text-shadow);
  transition: opacity var(--sp-dur-micro, 160ms) var(--sp-ease-apple, cubic-bezier(0.28, 0.11, 0.32, 1));
}
</style>

<style>
[data-sp-theme='ivory-paper'] .sp-item-card-small.item-card-small .item-card-small-icon {
  background-color: rgba(255, 255, 255, 0.88);
  background-image: none;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.98),
    inset 0 0 0 0.5px rgba(15, 23, 42, 0.08),
    0 8px 18px -6px rgba(15, 23, 42, 0.14),
    0 2px 5px rgba(15, 23, 42, 0.06);
}

[data-sp-theme='ivory-paper'] .sp-item-card-small.item-card-small:hover .item-card-small-icon {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 1),
    inset 0 0 0 0.5px rgba(15, 23, 42, 0.12),
    0 12px 24px -6px rgba(15, 23, 42, 0.18),
    0 4px 10px rgba(15, 23, 42, 0.08);
}
</style>

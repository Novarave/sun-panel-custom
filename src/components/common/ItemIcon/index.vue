<script setup lang="ts">
import { NAvatar } from 'naive-ui'
import { computed, ref, watch, withDefaults } from 'vue'
import { SvgIconOnline } from '@/components/common'

interface Prop {
  itemIcon?: Panel.ItemIcon | null
  size?: number // 默认70
  forceBackground?: string // 强制背景色
  color?: string
  fallbackText?: string
}

const props = withDefaults(defineProps<Prop>(), { size: 70, fallbackText: '' })
const defaultBackground = 'transparent'
const imgFailed = ref(false)

watch(() => props.itemIcon?.src, () => {
  imgFailed.value = false
})

const defaultStyle = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
}))

const iconExt = computed(() => {
  return props.itemIcon?.src?.split('.').pop()?.toLowerCase()
})

const shortGlyph = computed(() => {
  const txt = (props.itemIcon?.text || props.fallbackText || '•').trim()
  if (!txt)
    return '•'
  if (/^[\u4E00-\u9FA5]/.test(txt))
    return txt.slice(0, 1)
  return txt.slice(0, 2).toUpperCase()
})

const fallbackBg = computed(() => {
  const palette = [
    'linear-gradient(155deg,#38a1ff,#007aff)',
    'linear-gradient(155deg,#5ac8fa,#0284c7)',
    'linear-gradient(155deg,#34d399,#059669)',
    'linear-gradient(155deg,#ffb340,#ff8a00)',
    'linear-gradient(155deg,#818cf8,#5856d6)',
    'linear-gradient(155deg,#ff6482,#ff2d55)',
    'linear-gradient(155deg,#2dd4bf,#0d9488)',
    'linear-gradient(155deg,#c084fc,#af52de)',
  ]
  const seed = props.fallbackText || props.itemIcon?.text || 'sun'
  let hash = 0
  for (let i = 0; i < seed.length; i++)
    hash = ((hash << 5) - hash) + seed.charCodeAt(i)
  return palette[Math.abs(hash) % palette.length]
})
</script>

<template>
  <div class="item-icon flex items-center justify-center" :style="defaultStyle">
    <slot>
      <template v-if="itemIcon && itemIcon.itemType === 1">
        <NAvatar :size="props.size" :style="{ backgroundColor: defaultBackground, color: props.color }">
          {{ itemIcon.text || shortGlyph }}
        </NAvatar>
      </template>

      <template v-else-if="itemIcon && itemIcon.itemType === 2 && itemIcon.src && !imgFailed">
        <div
          v-if="iconExt === 'svg'"
          :style="defaultStyle"
          class="flex justify-center items-center p-[6px] bg-white/[0.94]"
        >
          <img :src="itemIcon.src" class="w-full h-full object-contain" draggable="false" @error="imgFailed = true">
        </div>
        <img
          v-else
          :src="itemIcon.src"
          :style="defaultStyle"
          class="w-full h-full object-cover block"
          loading="lazy"
          draggable="false"
          @error="imgFailed = true"
        >
      </template>

      <template v-else-if="itemIcon && itemIcon.itemType === 3">
        <NAvatar :size="props.size" :style="{ backgroundColor: defaultBackground, color: props.color }">
          <SvgIconOnline :style="{ fontSize: `${Math.round(props.size * 0.66)}px` }" :icon="itemIcon.text" />
        </NAvatar>
      </template>

      <template v-else>
        <div
          class="w-full h-full flex items-center justify-center font-semibold text-white select-none tracking-tight"
          :style="{ background: fallbackBg, fontSize: `${Math.max(12, Math.round(props.size * 0.38))}px` }"
        >
          {{ shortGlyph }}
        </div>
      </template>
    </slot>
  </div>
</template>

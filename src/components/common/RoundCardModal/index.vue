<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { NModal } from 'naive-ui'
const props = defineProps<{
  title?: string
  show: boolean
  size?: 'medium' | 'small' | 'large' | 'huge' | undefined
}>()

const emit = defineEmits<Emit>()
interface Emit {
  (e: 'update:show', show: boolean): void
//   (e: 'done', item: Panel.Info): void// 创建完成
}

const attrs = useAttrs()

const modalClass = computed(() => ['sp-round-card-modal', attrs.class])
const modalStyle = computed(() => [{ borderRadius: '22px' }, attrs.style as any])

// 更新值父组件传来的值
const showModal = computed({
  get: () => props.show,
  set: (show: boolean) => {
    emit('update:show', show)
  },
})
</script>

<template>
  <NModal
    v-model:show="showModal"
    preset="card"
    :size="size"
    :class="modalClass"
    :style="modalStyle"
    :title="title"
  >
    <template v-if="$slots.cover" #cover>
      <slot name="cover" />
    </template>
    <template v-if="$slots.header" #header>
      <slot name="header" />
    </template>
    <template v-if="$slots['header-extra']" #header-extra>
      <slot name="header-extra" />
    </template>
    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
    <template v-if="$slots.action" #action>
      <slot name="action" />
    </template>
    <slot />
  </NModal>
</template>

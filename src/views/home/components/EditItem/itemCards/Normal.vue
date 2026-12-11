<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  NButton, NFlex, NFormItem, NGrid, NGridItem,
  NInput, NInputNumber, NRadioButton, NRadioGroup, NSelect, NSwitch, useMessage,
} from 'naive-ui'
import type { FormRules } from 'naive-ui'
import IconEditor from '../IconEditor.vue'
import UrlAddressInput from './components/UrlAddressInput.vue'
import { t } from '@/locales'
import { STip } from '@/components/common'
import type { ServiceCheckResult } from '@/api/serviceMonitor'
import { checkServiceMonitorNow } from '@/api/serviceMonitor'

const props = defineProps<{
  itemInfo: Panel.Info
  rules: FormRules
}>()
const emit = defineEmits<{

  (e: 'update:itemInfo', info?: Panel.Info): void
  (e: 'update:rules', info?: FormRules): void
}>()

const ms = useMessage()
const model = ref(props.itemInfo)
const testingHealth = ref(false)
const healthTestResult = ref<ServiceCheckResult | null>(null)

function ensureHealthParam() {
  if (!model.value.expandParam || typeof model.value.expandParam !== 'object') {
    model.value.expandParam = {}
  }
  if (!model.value.expandParam.healthCheck) {
    model.value.expandParam.healthCheck = {
      enabled: false,
      checkType: 'http',
      target: '',
      port: 443,
      checkSsl: true,
    }
  }
}

ensureHealthParam()

const healthConfig = computed(() => {
  ensureHealthParam()
  return model.value.expandParam.healthCheck
})

// 打开方式
const options = [
  {
    default: true,
    label: t('iconItem.currentPageOpen'),
    value: 1,
  },
  {
    label: t('iconItem.newWindowOpen'),
    value: 2,
  },
  {
    label: t('iconItem.currentPageLayerOpen'),
    value: 3,
  },
]

const rulesExtends: FormRules = {
  url: [
    {
      required: true,
      trigger: 'blur',
      type: 'string',
      message: t('form.required'),
    },
  ],
}

watch(model.value, () => {
  emit('update:itemInfo', model.value)
})

watch(
  () => props.itemInfo,
  (val) => {
    model.value = val
    ensureHealthParam()
    healthTestResult.value = null
  },
)

watch(
  () => props.rules,
  () => {
    const newRules = { ...props.rules, ...rulesExtends }
    if (JSON.stringify(newRules) !== JSON.stringify(props.rules)) {
      emit('update:rules', newRules)
    }
  },
  { immediate: true },
)

async function handleTestCardHealth() {
  const hc = healthConfig.value
  const target = (hc.target || model.value.url || '').trim()
  if (!target) {
    ms.warning('请先填写默认地址或自定义监测目标')
    return
  }
  testingHealth.value = true
  healthTestResult.value = null
  try {
    const { data } = await checkServiceMonitorNow({
      checkType: hc.checkType || 'http',
      target,
      port: hc.checkType === 'tcp' ? (hc.port || 443) : 0,
      checkSsl: hc.checkSsl !== false,
      timeoutSec: 5,
    })
    healthTestResult.value = data as ServiceCheckResult
  }
  catch (e: any) {
    ms.error(e?.message || '试测失败')
  }
  finally {
    testingHealth.value = false
  }
}
</script>

<template>
  <div>
    <NFormItem path="icon">
      <template #label>
        <NFlex align="center">
          <span class="font-bold">
            {{ $t('iconItem.icon.iconStyle') }}
          </span>
          <STip class="cursor-pointer">
            <p>{{ t('iconItem.icon.iconSizeTip') }}</p>
            <p>{{ t('iconItem.icon.iconOnlineTip') }}</p>
          </STip>
        </NFlex>
      </template>
      <IconEditor v-model:item-icon="model.icon" />
    </NFormItem>

    <NGrid cols="2" :x-gap="10" item-responsive>
      <NGridItem span="2 500:1">
        <NFormItem path="title">
          <template #label>
            <span class="font-bold">
              {{ $t('common.title') }}
            </span>
          </template>
          <NInput v-model:value="model.title" type="text" show-count :maxlength="20" clearable />
        </NFormItem>
      </NGridItem>
      <NGridItem span="2 500:1">
        <NFormItem path="description">
          <template #label>
            <span class="font-bold">
              {{ $t('common.description') }}
            </span>
          </template>
          <NInput v-model:value="model.description" type="text" show-count :maxlength="100" clearable />
        </NFormItem>
      </NGridItem>
    </NGrid>

    <NFormItem path="url">
      <template #label>
        <span class="font-bold">
          {{ $t('iconItem.defaultUrl') }}
        </span>
      </template>
      <div class="w-full">
        <UrlAddressInput v-model:url="model.url" v-model:icon-info="model.icon" placeholder="http(s)://" />
      </div>
    </NFormItem>

    <NFormItem path="lanUrl">
      <template #label>
        <span class="font-bold">
          {{ $t('iconItem.lanUrl') }}
        </span>
      </template>
      <div class="w-full">
        <UrlAddressInput v-model:url="model.lanUrl" v-model:icon-info="model.icon" :placeholder="$t('iconItem.lanUrlInputPlaceholder')" />
      </div>
    </NFormItem>

    <NFormItem path="openMethod">
      <template #label>
        <span class="font-bold">
          {{ $t('iconItem.openMethod') }}
        </span>
      </template>
      <NSelect v-model:value="model.openMethod" :options="options" />
    </NFormItem>

    <!-- 卡片内嵌服务健康监测配置 -->
    <div class="health-config-box">
      <div class="flex items-center justify-between">
        <div>
          <div class="font-bold text-xs">
            卡片内嵌健康监测（在线状态 + 延迟 ms + SSL 到期提醒）
          </div>
          <div class="text-[11px] opacity-65 mt-0.5">
            开启后将在卡片右上角实时展示服务连通状态与响应耗时
          </div>
        </div>
        <NSwitch v-model:value="healthConfig.enabled" size="small" />
      </div>

      <div v-if="healthConfig.enabled" class="mt-3 space-y-2.5">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <NRadioGroup v-model:value="healthConfig.checkType" size="small">
            <NRadioButton value="http">
              HTTP / HTTPS
            </NRadioButton>
            <NRadioButton value="tcp">
              TCP 端口 (如 443)
            </NRadioButton>
          </NRadioGroup>

          <label class="flex items-center gap-1.5 text-xs cursor-pointer">
            <NSwitch v-model:value="healthConfig.checkSsl" size="small" />
            <span>检测 SSL 证书</span>
          </label>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <NInput
            v-model:value="healthConfig.target"
            size="small"
            :class="healthConfig.checkType === 'tcp' ? 'sm:col-span-2' : 'sm:col-span-3'"
            :placeholder="healthConfig.checkType === 'tcp' ? '留空默认解析上方地址，或填 domain.com:443' : '留空默认检测上方 URL'"
          />
          <NInputNumber
            v-if="healthConfig.checkType === 'tcp'"
            v-model:value="healthConfig.port"
            size="small"
            :min="1"
            :max="65535"
            placeholder="443"
          />
        </div>

        <div class="flex items-center justify-between gap-2">
          <NButton size="tiny" secondary :loading="testingHealth" @click="handleTestCardHealth">
            立即试测连通性
          </NButton>
          <span v-if="healthTestResult" class="text-xs sp-mono" :style="{ color: healthTestResult.status === 'up' ? 'var(--sp-ok)' : healthTestResult.status === 'degraded' ? 'var(--sp-warn)' : 'var(--sp-danger)' }">
            {{ healthTestResult.status === 'up' ? '✓ 正常' : healthTestResult.status === 'degraded' ? '⚠ 预警' : '✕ 异常' }} · {{ healthTestResult.latencyMs }}ms · {{ healthTestResult.message }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.health-config-box {
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(148, 163, 184, 0.08);
  border: 1px solid rgba(148, 163, 184, 0.18);
}
</style>

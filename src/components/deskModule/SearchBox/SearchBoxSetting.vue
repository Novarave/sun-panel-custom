<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type {
  FormInst,
  FormItemRule,
  FormRules,
  UploadFileInfo,
} from 'naive-ui'
import {
  NAvatar, NButton, NCard, NFlex,
  NForm, NFormItem, NInput, NModal, NUpload,
  useDialog,
} from 'naive-ui'
import { t } from '@/locales'
import { useAppStore, useAuthStore } from '@/store'
import { apiRespErrMsg, message } from '@/utils/cmn/apiMessage'
import { randomCode } from '@/utils/cmn'
import { isSafeHttpUrl, isSafeIconSrc, useSearchEngines } from '@/hooks/useSearchEngines'

const props = withDefaults(defineProps<{
  visible?: boolean
}>(), {
  visible: undefined,
})

const emit = defineEmits<{
  (e: 'update:visible', val: boolean): void
  (e: 'updated'): void
}>()

const dialog = useDialog()
const formRef = ref<FormInst | null>(null)
const appStore = useAppStore()
const authStore = useAuthStore()
const {
  BUILTIN_SEARCH_ENGINES,
  customEngines,
  saveCustomEngines,
  loadCloudSearchConfig,
} = useSearchEngines()

const editModalShow = ref(false)
const editModalIndex = ref(0)

const modelDefault: DeskModule.SearchBox.SearchEngine = {
  iconSrc: '',
  title: '',
  url: '',
  key: '',
}
const editModalModel = ref<DeskModule.SearchBox.SearchEngine>({ ...modelDefault })
const editModalTitle = ref('')
const editModalIsEdit = ref(false)

const isModalMode = computed(() => props.visible !== undefined)
const isEnglish = computed(() => appStore.language === 'en-US')

const modalShow = computed({
  get: () => Boolean(props.visible),
  set: (val: boolean) => emit('update:visible', val),
})

const rules: FormRules = {
  title: {
    required: true,
    whitespace: true,
    message: t('form.required'),
    trigger: ['input', 'blur'],
  },
  iconSrc: {
    trigger: ['input', 'blur'],
    validator(_rule: FormItemRule, value: string) {
      const trimmed = (value || '').trim()
      if (!trimmed)
        return true
      if (!isSafeIconSrc(trimmed)) {
        return new Error(
          isEnglish.value
            ? 'Icon URL must be http(s)://, site path (/...), or data:image/'
            : '图标地址仅支持 http(s)://、站内路径（/...）或 data:image/',
        )
      }
      return true
    },
  },
  url: [
    {
      required: true,
      whitespace: true,
      message: t('form.required'),
      trigger: ['input', 'blur'],
    },
    {
      trigger: ['input', 'blur'],
      validator(_rule: FormItemRule, value: string) {
        const trimmed = (value || '').trim()
        if (!trimmed)
          return true
        if (!isSafeHttpUrl(trimmed)) {
          return new Error(
            isEnglish.value
              ? 'Please enter a valid URL starting with http:// or https://'
              : '请输入有效的 http:// 或 https:// 搜索引擎地址',
          )
        }
        return true
      },
    },
  ],
}

function notifyPersistError(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error)
    apiRespErrMsg(error)
  else
    message.error(t('common.saveFail'))
}

function getBadgeText(title: string): string {
  const clean = (title || '').trim()
  if (!clean)
    return 'W'
  if (/^[\u4E00-\u9FA5]/.test(clean))
    return clean.slice(0, 1)
  return clean.slice(0, 2).toUpperCase()
}

function handleAdd() {
  editModalModel.value = { ...modelDefault }
  editModalTitle.value = t('common.add')
  editModalIsEdit.value = false
  editModalIndex.value = 0
  editModalShow.value = true
}

function handleEdit(item: DeskModule.SearchBox.SearchEngine, index: number) {
  editModalModel.value = { ...item }
  editModalTitle.value = t('common.edit')
  editModalIsEdit.value = true
  editModalIndex.value = index
  editModalShow.value = true
}

function handleUploadBackgroundFinish({
  file,
  event,
}: {
  file: UploadFileInfo
  event?: ProgressEvent
}) {
  try {
    const rawResp = (event?.target as XMLHttpRequest | null)?.response
    const res = typeof rawResp === 'string' ? JSON.parse(rawResp) : rawResp
    const imageUrl = res?.data?.imageUrl
    if (res?.code === 0 && typeof imageUrl === 'string' && isSafeIconSrc(imageUrl))
      editModalModel.value.iconSrc = imageUrl
    else if (res && typeof res === 'object' && 'code' in res)
      apiRespErrMsg(res)
    else
      message.error(t('common.uploadFail'))
  }
  catch {
    message.error(t('common.uploadFail'))
  }

  return file
}

function save(e: MouseEvent) {
  e.preventDefault()

  // 生成唯一的key值
  if (!editModalModel.value.key || editModalModel.value.key === '')
    editModalModel.value.key = randomCode(15)

  formRef.value?.validate(async (errors) => {
    if (!errors) {
      const nextList = customEngines.value.map(item => ({ ...item }))
      const nextItem: DeskModule.SearchBox.SearchEngine = {
        key: editModalModel.value.key,
        title: editModalModel.value.title.trim(),
        url: editModalModel.value.url.trim(),
        iconSrc: (editModalModel.value.iconSrc || '').trim(),
      }

      if (editModalIsEdit.value && editModalIndex.value >= 0 && editModalIndex.value < nextList.length)
        nextList[editModalIndex.value] = nextItem
      else
        nextList.push(nextItem)

      try {
        await saveCustomEngines(nextList)
        emit('updated')
        editModalShow.value = false
      }
      catch (error) {
        notifyPersistError(error)
      }
    }
  })
}

function deleteByIndex(index: number) {
  dialog.warning({
    title: t('common.warning'),
    content: t('common.deleteConfirm'),
    positiveText: t('common.confirm'),
    negativeText: t('common.cancel'),
    onPositiveClick: async () => {
      const nextList = customEngines.value.filter((_, idx) => idx !== index)
      try {
        await saveCustomEngines(nextList)
        emit('updated')
        editModalShow.value = false
      }
      catch (error) {
        notifyPersistError(error)
      }
    },
  })
}

watch(() => props.visible, (show) => {
  if (show)
    loadCloudSearchConfig(true)
})

onMounted(() => {
  if (!isModalMode.value || props.visible)
    loadCloudSearchConfig(true)
})
</script>

<template>
  <!-- 作为独立 Modal 使用（v-model:visible） -->
  <NModal
    v-if="isModalMode"
    v-model:show="modalShow"
    preset="card"
    size="small"
    style="width: 600px; max-width: calc(100vw - 32px); border-radius: 1rem;"
    :title="t('deskModule.searchBox.searchEngineManage')"
  >
    <div>
      <NFlex align="center" justify="space-between">
        <NButton size="small" type="success" @click="handleAdd">
          {{ t('common.add') }}
        </NButton>
        <span class="text-xs opacity-65">
          {{ t('deskModule.searchBox.urlKeywordhint') }}
        </span>
      </NFlex>

      <div class="max-h-[460px] overflow-auto mt-4">
        <NCard
          v-for="item in BUILTIN_SEARCH_ENGINES"
          :key="item.id"
          size="small"
          style="margin: 4px 0"
          embedded
        >
          <div class="flex items-center gap-2">
            <NAvatar v-if="item.iconSrc" :src="item.iconSrc" style="background-color: transparent;" :size="20" />
            <div v-else class="w-[20px] h-[20px] rounded flex items-center justify-center text-[10px] font-bold bg-slate-500/20">
              {{ item.badge || getBadgeText(item.title) }}
            </div>
            <div class="w-[82px] font-medium truncate">
              {{ item.title }}
            </div>
            <div class="flex-1 min-w-0 truncate text-xs opacity-75">
              {{ item.url }}
            </div>
            <span v-if="item.shortcut" class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-500/15 opacity-75">
              {{ item.shortcut }} ␣
            </span>
          </div>
        </NCard>

        <NCard
          v-for="(item, index) in customEngines"
          :key="item.key || index"
          size="small"
          style="margin: 4px 0;"
          embedded
        >
          <div class="flex items-center gap-2">
            <NAvatar v-if="item.iconSrc" :src="item.iconSrc" style="background-color: transparent;" :size="20" />
            <div v-else class="w-[20px] h-[20px] rounded flex items-center justify-center text-[10px] font-bold bg-slate-500/20">
              {{ getBadgeText(item.title) }}
            </div>
            <div class="w-[82px] font-medium truncate">
              {{ item.title }}
            </div>
            <div class="flex-1 min-w-0 truncate text-xs opacity-75">
              {{ item.url }}
            </div>
            <div class="ml-auto flex shrink-0 justify-end">
              <NButton size="tiny" style="margin-right: 2px;" type="success" quaternary @click="handleEdit(item, index)">
                {{ t('common.edit') }}
              </NButton>
              <NButton size="tiny" type="error" quaternary @click="deleteByIndex(index)">
                {{ t('common.delete') }}
              </NButton>
            </div>
          </div>
        </NCard>
      </div>
    </div>
  </NModal>

  <!-- 兼容旧版 SearchBox 内嵌调用 -->
  <div v-else>
    <NFlex align="center" justify="space-between">
      <NButton style="margin-right: 2px;" size="small" type="success" @click="handleAdd">
        {{ t('common.add') }}
      </NButton>
      <span class="text-xs opacity-65">
        {{ t('deskModule.searchBox.urlKeywordhint') }}
      </span>
    </NFlex>

    <!-- list -->
    <div class="h-[500px] overflow-auto mt-5">
      <!-- 默认的搜索引擎，不可删除和修改 -->
      <NCard
        v-for="item in BUILTIN_SEARCH_ENGINES"
        :key="item.id"
        size="small"
        style="margin: 4px 0"
        embedded
      >
        <div class="flex items-center gap-2">
          <NAvatar v-if="item.iconSrc" :src="item.iconSrc" style="background-color: transparent;" :size="20" />
          <div v-else class="w-[20px] h-[20px] rounded flex items-center justify-center text-[10px] font-bold bg-slate-500/20">
            {{ item.badge || getBadgeText(item.title) }}
          </div>
          <div class="w-[82px] font-medium truncate">
            {{ item.title }}
          </div>
          <div class="flex-1 min-w-0 truncate text-xs opacity-75">
            {{ item.url }}
          </div>
          <span v-if="item.shortcut" class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-500/15 opacity-75">
            {{ item.shortcut }} ␣
          </span>
        </div>
      </NCard>

      <!-- 用户自定义的搜索引擎 -->
      <NCard
        v-for="(item, index) in customEngines"
        :key="item.key || index"
        size="small"
        style="margin: 4px 0;"
        embedded
      >
        <div class="flex items-center gap-2">
          <NAvatar v-if="item.iconSrc" :src="item.iconSrc" style="background-color: transparent;" :size="20" />
          <div v-else class="w-[20px] h-[20px] rounded flex items-center justify-center text-[10px] font-bold bg-slate-500/20">
            {{ getBadgeText(item.title) }}
          </div>
          <div class="w-[82px] font-medium truncate">
            {{ item.title }}
          </div>
          <div class="flex-1 min-w-0 truncate text-xs opacity-75">
            {{ item.url }}
          </div>

          <div class="ml-auto flex shrink-0 justify-end">
            <NButton size="tiny" style="margin-right: 2px;" type="success" quaternary @click="handleEdit(item, index)">
              {{ t('common.edit') }}
            </NButton>
            <NButton size="tiny" type="error" quaternary @click="deleteByIndex(index)">
              {{ t('common.delete') }}
            </NButton>
          </div>
        </div>
      </NCard>
    </div>
  </div>

  <!-- 添加/编辑窗口 -->
  <NModal
    v-model:show="editModalShow"
    preset="card"
    size="small"
    style="width: 500px; max-width: calc(100vw - 32px); border-radius: 1rem;"
    :title="editModalTitle"
  >
    <NForm
      ref="formRef"
      :model="editModalModel"
      label-placement="left"
      label-width="auto"
      require-mark-placement="right-hanging"
      size="small"
      :rules="rules"
    >
      <NFormItem :label="t('common.icon')" path="iconSrc">
        <div class="w-full">
          <div class="mb-2 flex items-center">
            <NAvatar v-if="editModalModel.iconSrc" :src="editModalModel.iconSrc" :size="44" style="background-color: transparent;" />
            <div v-else class="w-[44px] h-[44px] rounded-lg flex items-center justify-center text-sm font-bold bg-slate-500/20">
              {{ getBadgeText(editModalModel.title) }}
            </div>
            <div class="ml-4">
              <NUpload
                action="/api/file/uploadImg"
                name="imgfile"
                :headers="{
                  token: authStore.token as string,
                }"
                :show-file-list="false"
                @finish="handleUploadBackgroundFinish"
              >
                <NButton type="info" size="tiny">
                  {{ t('deskModule.searchBox.uploadImage') }}
                </NButton>
              </NUpload>
            </div>
          </div>
          <div class="text-xs my-1 opacity-75">
            {{ t('deskModule.searchBox.iconUploadHint') }}
          </div>
          <NInput v-model:value="editModalModel.iconSrc" placeholder="Icon URL (Optional)" />
        </div>
      </NFormItem>

      <NFormItem :label="t('common.title')" path="title">
        <NInput v-model:value="editModalModel.title" placeholder="DuckDuckGo / Perplexity / Bilibili..." />
      </NFormItem>

      <NFormItem label="URL" path="url">
        <div class="w-full">
          <NInput v-model:value="editModalModel.url" placeholder="https://duckduckgo.com/?q=%s" />
          <div class="text-xs mt-1 opacity-75">
            {{ t('deskModule.searchBox.urlKeywordhint') }}
          </div>
        </div>
      </NFormItem>
    </NForm>

    <template #footer>
      <NFlex justify="end">
        <NButton type="success" @click="save">
          {{ t('common.save') }}
        </NButton>
      </NFlex>
    </template>
  </NModal>
</template>

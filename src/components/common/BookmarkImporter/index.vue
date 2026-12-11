<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton, NCheckbox, NModal, NProgress, NSwitch, NTag, useMessage } from 'naive-ui'
import type { BookmarkParseSummary, ParsedBookmarkFolder } from '@/utils/bookmarkImport'
import { parseNetscapeBookmarksHtml } from '@/utils/bookmarkImport'
import { edit as editGroup, getList as getGroupList } from '@/api/panel/itemIconGroup'
import { addMultiple as addMultipleIcons } from '@/api/panel/itemIcon'
import { PanelCardType, PanelItemIconTypeEnum } from '@/enums'

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'update:visible', val: boolean): void
  (e: 'done'): void
}>()

const ms = useMessage()

const show = computed({
  get: () => props.visible,
  set: val => emit('update:visible', val),
})

const parsed = ref<BookmarkParseSummary | null>(null)
const mergeExistingGroups = ref(true)
const enableHealthCheck = ref(false)
const importing = ref(false)
const progress = ref(0)
const fileInputRef = ref<HTMLInputElement | null>(null)
const isDragging = ref(false)

const selectedCount = computed(() => {
  if (!parsed.value)
    return 0
  return parsed.value.folders.reduce((acc, f) => {
    return acc + f.items.filter(i => i.selected).length
  }, 0)
})

const selectedFolderCount = computed(() => {
  if (!parsed.value)
    return 0
  return parsed.value.folders.filter(f => f.items.some(i => i.selected)).length
})

function triggerPickFile() {
  fileInputRef.value?.click()
}

function handleFileInput(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (file)
    readHtmlFile(file)
  input.value = ''
}

function handleDrop(e: DragEvent) {
  isDragging.value = false
  const file = e.dataTransfer?.files?.[0]
  if (file)
    readHtmlFile(file)
}

function readHtmlFile(file: File) {
  const reader = new FileReader()
  reader.onload = () => {
    const html = String(reader.result || '')
    const result = parseNetscapeBookmarksHtml(html)
    if (result.totalCount === 0) {
      ms.warning('未在该文件中解析到有效的 HTTP/HTTPS 书签')
      return
    }
    parsed.value = result
    ms.success(`解析完成：共 ${result.folders.length} 个文件夹、${result.totalCount} 条书签`)
  }
  reader.readAsText(file)
}

function toggleFolder(folder: ParsedBookmarkFolder, checked: boolean) {
  folder.selected = checked
  folder.items.forEach(item => (item.selected = checked))
}

function selectAll(checked: boolean) {
  parsed.value?.folders.forEach(f => toggleFolder(f, checked))
}

function resetParsed() {
  parsed.value = null
  progress.value = 0
}

async function startImport() {
  if (!parsed.value || selectedCount.value === 0) {
    ms.warning('请至少勾选一条书签')
    return
  }

  importing.value = true
  progress.value = 5
  try {
    // 读取已有分组用于按名称合并
    const existingGroupMap = new Map<string, number>()
    if (mergeExistingGroups.value) {
      const { code, data } = await getGroupList<Common.ListResponse<Panel.ItemGroupInfo[]>>()
      if (code === 0 && data?.list) {
        data.list.forEach((g) => {
          if (g.title && g.id)
            existingGroupMap.set(g.title.trim().toLowerCase(), g.id)
        })
      }
    }

    const activeFolders = parsed.value.folders.filter(f => f.items.some(i => i.selected))
    let importedItems = 0
    const totalToImport = selectedCount.value

    for (let fIdx = 0; fIdx < activeFolders.length; fIdx++) {
      const folder = activeFolders[fIdx]
      const chosen = folder.items.filter(i => i.selected)
      let groupId = mergeExistingGroups.value
        ? existingGroupMap.get(folder.title.trim().toLowerCase())
        : undefined

      if (!groupId) {
        const res = await editGroup<Panel.ItemGroupInfo>({
          title: folder.title,
          sort: 100 + fIdx,
          cardStyle: {
            style: 0,
            textColor: '#ffffff',
            textInfoHideDescription: false,
            textIconHideTitle: false,
          },
        })
        if (res.code !== 0 || !res.data?.id) {
          throw new Error(res.msg || `创建分组「${folder.title}」失败`)
        }
        groupId = res.data.id
      }

      const batchSize = 40
      for (let i = 0; i < chosen.length; i += batchSize) {
        const chunk = chosen.slice(i, i + batchSize)
        const payload: Panel.ItemInfo[] = chunk.map((bm, idx) => {
          const iconObj: Panel.ItemIcon = bm.icon
            ? { itemType: PanelItemIconTypeEnum.url, src: bm.icon }
            : { itemType: PanelItemIconTypeEnum.text, text: bm.title.slice(0, 2).toUpperCase() }

          return {
            title: bm.title,
            url: bm.url,
            lanUrl: '',
            description: new URL(bm.url).hostname.replace(/^www\./, ''),
            icon: iconObj,
            openMethod: 2,
            sort: i + idx + 1,
            cardType: PanelCardType.Normal,
            itemIconGroupId: groupId,
            expandParam: enableHealthCheck.value
              ? { healthCheck: { enabled: true, checkType: 'http', target: bm.url, checkSsl: true } }
              : {},
          }
        })

        const addRes = await addMultipleIcons(payload)
        if (addRes.code !== 0)
          throw new Error(addRes.msg || '批量写入书签失败')

        importedItems += chunk.length
        progress.value = Math.min(98, Math.round((importedItems / totalToImport) * 95) + 5)
      }
    }

    progress.value = 100
    ms.success(`成功导入 ${importedItems} 条书签到 ${activeFolders.length} 个分组`)
    show.value = false
    resetParsed()
    emit('done')
  }
  catch (e: any) {
    ms.error(e?.message || '导入过程发生错误')
  }
  finally {
    importing.value = false
  }
}
</script>

<template>
  <NModal v-model:show="show" preset="card" style="width: 640px; max-width: 95vw;" title="导入 Chrome / Edge 浏览器书签">
    <div v-if="!parsed" class="space-y-4">
      <div
        class="drop-zone"
        :class="{ 'is-drag': isDragging }"
        @click="triggerPickFile"
        @dragover.prevent="isDragging = true"
        @dragleave="isDragging = false"
        @drop.prevent="handleDrop"
      >
        <input ref="fileInputRef" type="file" accept=".html,.htm" class="hidden" @change="handleFileInput">
        <div class="drop-title">
          拖拽浏览器导出的书签 HTML 文件到此处，或点击选择
        </div>
        <div class="drop-desc">
          Chrome / Edge：书签管理器 (Ctrl+Shift+O) → 右上角菜单 → 导出书签 (.html)
        </div>
      </div>
    </div>

    <div v-else class="space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <div class="flex items-center gap-2 text-xs">
          <NTag type="info" size="small" round>
            已选 {{ selectedCount }} / {{ parsed.totalCount }} 条
          </NTag>
          <NTag size="small" round>
            {{ selectedFolderCount }} 个分组
          </NTag>
          <span v-if="parsed.duplicateCount > 0" class="opacity-65">
            已自动去重 {{ parsed.duplicateCount }} 条
          </span>
        </div>

        <div class="flex items-center gap-2">
          <NButton size="tiny" quaternary @click="selectAll(true)">
            全选
          </NButton>
          <NButton size="tiny" quaternary @click="selectAll(false)">
            全不选
          </NButton>
          <NButton size="tiny" secondary @click="resetParsed">
            重新选择文件
          </NButton>
        </div>
      </div>

      <div class="folder-list sp-scroll">
        <div v-for="folder in parsed.folders" :key="folder.title" class="folder-box">
          <div class="folder-head">
            <NCheckbox
              :checked="folder.items.every(i => i.selected)"
              :indeterminate="folder.items.some(i => i.selected) && !folder.items.every(i => i.selected)"
              @update:checked="(val: boolean) => toggleFolder(folder, val)"
            >
              <span class="font-semibold text-sm">{{ folder.title }}</span>
            </NCheckbox>
            <span class="text-xs opacity-60 sp-mono">
              {{ folder.items.filter(i => i.selected).length }} / {{ folder.items.length }}
            </span>
          </div>

          <div class="folder-items">
            <div v-for="bm in folder.items" :key="bm.url" class="bm-row">
              <NCheckbox v-model:checked="bm.selected" size="small" />
              <img v-if="bm.icon" :src="bm.icon" class="w-4 h-4 rounded flex-shrink-0" alt="">
              <span class="bm-title">{{ bm.title }}</span>
              <span class="bm-url sp-mono">{{ bm.url }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="flex items-center justify-between flex-wrap gap-3 pt-1">
        <div class="flex items-center gap-4 text-xs">
          <label class="flex items-center gap-2 cursor-pointer">
            <NSwitch v-model:value="mergeExistingGroups" size="small" />
            <span>同名分组自动合并</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <NSwitch v-model:value="enableHealthCheck" size="small" />
            <span>默认开启站点状态监测</span>
          </label>
        </div>
      </div>

      <NProgress v-if="importing" type="line" :percentage="progress" processing />

      <div class="flex justify-end gap-2 pt-2">
        <NButton size="small" :disabled="importing" @click="show = false">
          取消
        </NButton>
        <NButton size="small" type="primary" :loading="importing" :disabled="selectedCount === 0" @click="startImport">
          导入所选 ({{ selectedCount }})
        </NButton>
      </div>
    </div>
  </NModal>
</template>

<style scoped>
.drop-zone {
  border: 1.5px dashed rgba(148, 163, 184, 0.42);
  border-radius: 16px;
  padding: 40px 24px;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}

.drop-zone:hover,
.drop-zone.is-drag {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
}

.drop-title {
  font-size: 14px;
  font-weight: 600;
}

.drop-desc {
  font-size: 12px;
  opacity: 0.65;
  margin-top: 8px;
}

.folder-list {
  max-height: 340px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 4px;
}

.folder-box {
  border-radius: 12px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(148, 163, 184, 0.06);
  padding: 10px 12px;
}

.folder-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.folder-items {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-left: 6px;
}

.bm-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  min-width: 0;
}

.bm-title {
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  max-width: 170px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bm-url {
  font-size: 11px;
  opacity: 0.55;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}
</style>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  hideSecond?: boolean
  brandName?: string
}>()

const { locale } = useI18n({ useScope: 'global' })

const isZh = computed(() => String(locale.value || '').toLowerCase().startsWith('zh'))

const ZH_DAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

interface CurrentDate {
  hm: string
  sec: string
  date: string
  week: string
  greeting: string
}

const currentDate = ref<CurrentDate>({
  hm: '--:--',
  sec: '',
  date: '--',
  week: '',
  greeting: '',
})

function updateCurrentDate() {
  const now = new Date()
  const hoursNum = now.getHours()
  const hours = String(hoursNum).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const seconds = String(now.getSeconds()).padStart(2, '0')

  currentDate.value.hm = `${hours}:${minutes}`
  currentDate.value.sec = props.hideSecond ? '' : seconds

  const day = now.getDate()
  const monthIdx = now.getMonth()
  const dayOfWeek = now.getDay()

  if (isZh.value) {
    currentDate.value.date = `${monthIdx + 1}月${day}日`
    currentDate.value.week = ZH_DAYS[dayOfWeek]

    if (hoursNum < 6)
      currentDate.value.greeting = '夜深了'
    else if (hoursNum < 12)
      currentDate.value.greeting = '早安'
    else if (hoursNum < 14)
      currentDate.value.greeting = '午安'
    else if (hoursNum < 18)
      currentDate.value.greeting = '下午好'
    else
      currentDate.value.greeting = '晚上好'
  }
  else {
    currentDate.value.date = `${EN_DAYS[dayOfWeek]}, ${EN_MONTHS[monthIdx]} ${day}`
    currentDate.value.week = ''

    if (hoursNum < 6)
      currentDate.value.greeting = 'Good Night'
    else if (hoursNum < 12)
      currentDate.value.greeting = 'Good Morning'
    else if (hoursNum < 18)
      currentDate.value.greeting = 'Good Afternoon'
    else
      currentDate.value.greeting = 'Good Evening'
  }
}

const intervalId = setInterval(updateCurrentDate, 1000)

watch(() => props.hideSecond, updateCurrentDate)
watch(locale, updateCurrentDate)

onMounted(() => {
  updateCurrentDate()
})

onBeforeUnmount(() => {
  clearInterval(intervalId)
})
</script>

<template>
  <div class="clock-modern">
    <h1 class="clock-time sp-tabular">
      <span>{{ currentDate.hm }}</span><span v-if="!props.hideSecond && currentDate.sec" class="clock-sec">:{{ currentDate.sec }}</span>
    </h1>
    <div class="clock-meta">
      <span class="clock-date">{{ currentDate.date }}</span>
      <span v-if="currentDate.week" class="clock-week">{{ currentDate.week }}</span>
      <span class="clock-dot">·</span>
      <span class="clock-greeting">{{ currentDate.greeting }}</span>
      <template v-if="props.brandName">
        <span class="clock-dot">·</span>
        <span class="clock-brand">{{ props.brandName }}</span>
      </template>
    </div>
  </div>
</template>

<style scoped>
.clock-modern {
  display: flex;
  flex-direction: column;
  align-items: center;
  color: var(--sp-text-primary);
  text-shadow: var(--sp-clock-shadow, 0 4px 24px rgba(0, 0, 0, 0.28));
  user-select: none;
}

.clock-time {
  margin: 0;
  font-family: var(--sp-font-sans, -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif);
  font-size: clamp(2.85rem, 4.7vw, 3.95rem);
  font-weight: 300;
  letter-spacing: -0.04em;
  line-height: 0.96;
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum' 1, 'ss01' 1;
  display: inline-flex;
  align-items: baseline;
}

.clock-sec {
  font-size: 0.44em;
  font-weight: 300;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  opacity: 0.54;
  margin-left: 3px;
}

.clock-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 8px;
  font-family: var(--sp-font-sans, -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif);
  font-size: 13px;
  font-weight: 450;
  color: var(--sp-text-secondary);
  letter-spacing: 0.02em;
  text-shadow: var(--sp-text-shadow, none);
}

.clock-date {
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}

.clock-week,
.clock-greeting {
  opacity: 0.9;
}

.clock-brand {
  font-weight: 500;
  color: var(--sp-text-primary);
  opacity: 0.92;
}

.clock-dot {
  opacity: 0.38;
}
</style>

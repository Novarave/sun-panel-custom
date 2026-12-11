<script setup lang="ts">
import { NButton, NCard, NForm, NFormItem, NInput, NSelect, NSwitch, useMessage, useOsTheme } from 'naive-ui'
import type { InputInst } from 'naive-ui'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { Captcha, SvgIcon } from '@/components/common'
import { login } from '@/api'
import { useAccountManagerStore, useAppStore, useAuthStore, usePanelState } from '@/store'
import { router } from '@/router'
import { t } from '@/locales'
import { languageOptions } from '@/utils/defaultData'
import type { Language } from '@/store/modules/app/helper'
import { getSiteStting } from '@/api/openness'
import { apiRespErrMsg, setTitle } from '@/utils/cmn'
import { defaultSetting } from '@/store/modules/app/helper'

const route = useRoute()
// const userStore = useUserStore()
const authStore = useAuthStore()
const appStore = useAppStore()
const panelState = usePanelState()
const accountManagerStore = useAccountManagerStore()
const osTheme = useOsTheme()
const ms = useMessage()
const loading = ref(false)
const defaultUsername = ref<string>(route.query.username as string || '')
const inputpasswordRef = ref<InputInst | null>(null)
const isDark = computed(() => {
  if (appStore.theme === 'auto')
    return osTheme.value === 'dark'
  else
    return appStore.theme === 'dark'
})
const languageValue = ref<Language>(appStore.language)
const siteSetting = ref<GlobalSetting.SiteSetting>(defaultSetting().siteSetting)
const captchaRef = ref()

const form = ref<Login.LoginReqest>({
  username: defaultUsername.value,
  password: '',
})

const loginPost = async () => {
  loading.value = true
  try {
    const res = await login<Login.LoginResponse>(form.value)
    if (res.code === 0) {
      authStore.setToken(res.data.token)
      authStore.setUserInfo(res.data)
      panelState.reset() // 重置面板配置

      // 添加到账号管理器
      accountManagerStore.addAccount({
        username: res.data.username || form.value.username,
        name: res.data.name || '',
        id: res.data.id || 0,
        cToken: res.data.token,
        loginStatus: true,
      })

      setTimeout(() => {
        ms.success(`Hi ${res.data.name},${t('login.welcomeMessage')}`)
        loading.value = false
        router.push({ path: '/' })
      }, 500)
    }
    else {
      loading.value = false
    }
  }
  catch (error) {
    if (appStore.siteSetting.isEnableLoginCaptcha)
      captchaRef.value.refresh()

    apiRespErrMsg(error)
    loading.value = false
  }
}

function handleEnterDown(e: any) {
  // 修复Mac safari浏览器中文输入法回车触发
  if (e.keyCode === 229)
    return
  if (e.key === 'Enter' && !e.isComposing) {
    // 点击登录按钮触发
    loginPost()
  }
}

function handleChangeLanuage(value: Language) {
  languageValue.value = value
  appStore.setLanguage(value)
  history.go(0)
}

async function getConfig() {
  try {
    const { data } = await getSiteStting<GlobalSetting.SiteSetting>()
    const dcfg = defaultSetting().siteSetting
    if (data.title === '')
      data.title = dcfg.title
    if (data.loginBackgroundUrl === '')
      data.loginBackgroundUrl = dcfg.loginBackgroundUrl

    appStore.setSiteSetting(data)
    siteSetting.value = data
    setTitle(data.title)
  }
  catch (error) {
    apiRespErrMsg(error)
  }
}

function handleTheme(value: boolean) {
  appStore.setTheme(value ? 'dark' : 'light')
}

onMounted(() => {
  setTitle(appStore.siteSetting.title)
  getConfig()
  if (defaultUsername.value !== '') {
    form.value.username = defaultUsername.value
    inputpasswordRef.value?.focus()
  }

  // 如果已经登录并且不是在添加账号登录页面，跳转到首页
  if (route.query.type !== 'addLogin' && (authStore.token !== null && authStore.token !== '')) {
    router.push({ path: '/' })
  }
})
</script>

<template>
  <div>
    <div class="background" :style="{ backgroundImage: `url('${appStore.siteSetting.loginBackgroundUrl}')` }" />
    <div class="login-container">
      <NCard class="login-card" style="border-radius: 20px;">
        <div class="mb-5 flex items-center justify-end">
          <div class="w-full">
            <NSwitch v-model:value="isDark" @update:value="handleTheme">
              <template #checked-icon>
                <SvgIcon icon="mingcute:moon-fog-line" />
              </template>
              <SvgIcon icon="tabler-sun-filled" />
              <template #unchecked-icon>
                <SvgIcon icon="mingcute:sun-fog-line" />
              </template>
            </NSwitch>
          </div>
          <div class="mr-1">
            <SvgIcon
              icon="flowbite-language-outline"
              style="width: 22px;height: 22px;"
              class="language-text-style"
            />
          </div>
          <div class="min-w-[100px]">
            <NSelect
              v-model:value="languageValue" size="small" :options="languageOptions"
              @update-value="handleChangeLanuage"
            />
          </div>
        </div>

        <div class="login-title">
          <!-- <NGradientText :size="30" type="success" class="!font-bold"> -->
          {{ appStore.siteSetting.title }}
          <!-- </NGradientText> -->
        </div>
        <NForm :model="form" label-width="100px" @keydown.enter="handleEnterDown">
          <NFormItem>
            <NInput v-model:value="form.username" :placeholder="$t('login.usernamePlaceholder')">
              <template #prefix>
                <SvgIcon icon="ph:user-bold" />
              </template>
            </NInput>
          </NFormItem>

          <NFormItem>
            <NInput ref="inputpasswordRef" v-model:value="form.password" type="password" :placeholder="$t('login.passwordPlaceholder')">
              <template #prefix>
                <SvgIcon icon="mdi:password-outline" />
              </template>
            </NInput>
          </NFormItem>

          <NFormItem v-if="appStore.siteSetting.isEnableLoginCaptcha">
            <div class="w-[130px] h-[40px] mr-[20px] rounded border flex cursor-pointer">
              <Captcha ref="captchaRef" src="/api/captcha/getImage" />
            </div>
            <NInput v-model:value="form.vcode" size="large" type="text" clearable :placeholder="t('login.captchaCodePlaceholder')" />
          </NFormItem>

          <NFormItem style="margin-top: 10px">
            <NButton :loading="loading" class="login-button" @click="loginPost">
              {{ $t('login.loginButton') }}
            </NButton>
          </NFormItem>

          <div class="copyright flex justify-center text-current">
            Powered By <a
              href="https://github.com/hslr-s/sun-panel" target="_blank"
              class="ml-[5px]"
            >Sun-Panel</a>
          </div>
        </NForm>
      </NCard>
    </div>
  </div>
</template>

<style scoped>
.background {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  background:
    radial-gradient(ellipse 80% 58% at 15% 12%, rgba(88, 152, 204, 0.44) 0%, transparent 60%),
    radial-gradient(ellipse 68% 52% at 85% 22%, rgba(176, 156, 134, 0.28) 0%, transparent 56%),
    linear-gradient(155deg, #0e1a26 0%, #1a2d40 48%, #101b26 100%);
  background-size: cover;
  background-position: center;
}

.login-container {
  position: relative;
  z-index: 2;
  padding: 20px;
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100vh;
}

.login-title {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.025em;
  text-align: center;
  margin: 12px 0 24px;
}

.login-button {
  width: 100%;
  height: 40px;
  border-radius: 12px;
  font-weight: 600 !important;
  background: var(--sp-accent, #38bdf8);
  color: #0b131d;
  border: none;
}

.login-button:hover {
  opacity: 0.92;
}

.login-card {
  width: 100%;
  max-width: 410px;
  border-radius: 24px !important;
  background: rgba(255, 255, 255, 0.82) !important;
  border: 1px solid rgba(255, 255, 255, 0.45) !important;
  box-shadow: 0 24px 60px -12px rgba(4, 10, 20, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.7);
  backdrop-filter: blur(26px) saturate(165%);
  -webkit-backdrop-filter: blur(26px) saturate(165%);
}

.dark .login-card {
  background: rgba(18, 28, 40, 0.62) !important;
  border: 1px solid rgba(255, 255, 255, 0.18) !important;
  box-shadow: 0 28px 64px -12px rgba(2, 8, 16, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}

.language-text-style {
  color: var(--n-text-color);
}
</style>

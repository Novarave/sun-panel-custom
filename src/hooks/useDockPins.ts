import { ref } from 'vue'

const STORAGE_KEY = 'sp_floating_dock_pins_v1'

function readStoredPins(): number[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw)
      return []
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed))
      return parsed.filter(id => typeof id === 'number')
  }
  catch {
    // ignore storage parse error
  }
  return []
}

const pinnedItemIds = ref<number[]>(readStoredPins())

function savePins() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pinnedItemIds.value))
  }
  catch {
    // ignore quota error
  }
}

export function useDockPins() {
  function isPinned(id?: number): boolean {
    if (!id)
      return false
    return pinnedItemIds.value.includes(id)
  }

  function togglePin(id?: number): boolean {
    if (!id)
      return false
    const idx = pinnedItemIds.value.indexOf(id)
    if (idx >= 0) {
      pinnedItemIds.value.splice(idx, 1)
      savePins()
      return false
    }
    if (pinnedItemIds.value.length >= 10)
      pinnedItemIds.value.shift()
    pinnedItemIds.value.push(id)
    savePins()
    return true
  }

  function clearPins() {
    pinnedItemIds.value = []
    savePins()
  }

  return {
    pinnedItemIds,
    isPinned,
    togglePin,
    clearPins,
  }
}

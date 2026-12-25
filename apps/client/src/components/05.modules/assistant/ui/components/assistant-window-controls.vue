<script setup lang="ts">
import windowClose from '@iconify-icons/mdi/window-close'
import windowMaximize from '@iconify-icons/mdi/window-maximize'
import windowMinimize from '@iconify-icons/mdi/window-minimize'
import windowRestore from '@iconify-icons/mdi/window-restore'
import { Icon } from '@iconify/vue'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEventListener } from '@vueuse/core'
import { computed, onMounted, ref } from 'vue'

const appWindow = getCurrentWindow()
const isMaximized = ref(false)
const maximizeLabel = computed(() => isMaximized.value ? 'Восстановить размер окна' : 'Развернуть окно')

async function syncMaximized() {
  isMaximized.value = await appWindow.isMaximized()
}

async function toggleMaximized() {
  await appWindow.toggleMaximize()
  await syncMaximized()
}

onMounted(syncMaximized)
useEventListener('resize', syncMaximized)
</script>

<template>
  <div class="window-controls" role="group" aria-label="Управление окном" data-tauri-drag-region="false">
    <button type="button" aria-label="Свернуть окно" title="Свернуть окно" @click="appWindow.minimize()">
      <Icon :icon="windowMinimize" aria-hidden="true" />
    </button>
    <button type="button" :aria-label="maximizeLabel" :title="maximizeLabel" @click="toggleMaximized">
      <Icon :icon="isMaximized ? windowRestore : windowMaximize" aria-hidden="true" />
    </button>
    <button type="button" class="close" aria-label="Закрыть окно" title="Закрыть окно" @click="appWindow.close()">
      <Icon :icon="windowClose" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped lang="scss">
.window-controls {
  display: flex;
  align-items: center;
  gap: 2px;
  padding-inline-start: 0.5rem;
  border-inline-start: 1px solid var(--border-secondary-color);

  button {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--fg-primary-color);
    font-size: 16px;
    cursor: pointer;

    &:hover {
      background: var(--bg-hover-color);
    }

    &:active {
      background: var(--bg-pressed-color);
    }

    &:focus-visible {
      outline: 2px solid var(--border-focus-color);
      outline-offset: -2px;
    }
  }

  .close:hover,
  .close:active {
    background: var(--bg-error-color);
    color: var(--fg-error-color);
  }
}
</style>

<script setup lang="ts">
import type { Component } from 'vue'
import AssistantLogsView from '~/views/assistant-logs.vue'

type Tab = 'logs'
const activeTab = ref<Tab>('logs')

const views: Record<Tab, Component> = {
  logs: AssistantLogsView,
}
</script>

<template>
  <div class="layout">
    <main class="main-content">
      <Transition
        name="fade"
        mode="out-in"
      >
        <KeepAlive>
          <component :is="views[activeTab]" />
        </KeepAlive>
      </Transition>
    </main>
  </div>
</template>

<style scoped lang="scss">
.layout {
  display: flex;
  height: 100vh;
  background: var(--bg-primary-color);
  color: var(--fg-primary-color);
  overflow: hidden;
}

.main-content {
  flex-grow: 1;
  position: relative;
  overflow: hidden;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

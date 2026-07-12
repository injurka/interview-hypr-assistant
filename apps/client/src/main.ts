import { addCollection } from '@iconify/vue'
import { createApp } from 'vue'
import app from './app.vue'

import '~/assets/scss/global.scss'
import '~/assets/scss/normalize.scss'

document.documentElement.setAttribute('data-theme', 'light')

// 1. Создаем экземпляр приложения
const vueApp = createApp(app)

// 2. Создаем и подключаем Pinia
const pinia = createPinia()
vueApp.use(pinia)

// 3. Монтируем приложение
vueApp.mount('#app')

import('~/assets/icons-bundle.json').then((module) => {
  addCollection(module.default)
})

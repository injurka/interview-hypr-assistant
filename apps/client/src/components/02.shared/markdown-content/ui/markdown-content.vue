<!-- eslint-disable e18e/prefer-static-regex -->
<script setup lang="ts">
import type MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import mermaid from 'mermaid'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useTextDetection } from '../composables/use-text-detection'
import { createMarkdownRenderer } from '../lib'
import InteractiveTooltip from './interactive-tooltip.vue'

interface TextInterceptor {
  isValidChar: (char: string) => boolean
  isValidText?: (text: string) => boolean
  tooltipComponent: any
}

interface Props {
  content: string
  imageBasePath?: string
  textInterceptors?: TextInterceptor[]
}

const props = withDefaults(defineProps<Props>(), {
  imageBasePath: '',
  textInterceptors: () => [],
})

const emit = defineEmits<{
  (e: 'ready'): void
  (e: 'linkClick', href: string): void
}>()

// Track the theme reactively via mutation observer on document.documentElement
const theme = ref(typeof document !== 'undefined' ? (document.documentElement.getAttribute('data-theme') || 'light') : 'light')
let themeObserver: MutationObserver | null = null

if (typeof window !== 'undefined' && window.MutationObserver) {
  themeObserver = new MutationObserver(() => {
    theme.value = document.documentElement.getAttribute('data-theme') || 'light'
  })
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
}

const { getWordFromEvent } = useTextDetection()

const renderedContent = ref<string>('')
const safeContent = computed(() => DOMPurify.sanitize(renderedContent.value, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form'] }))
const mdInstance = ref<MarkdownIt | null>(null)
const isLoading = ref<boolean>(true)
const currentImages = ref<string[]>([])
const tooltipRef = ref<InstanceType<typeof InteractiveTooltip> | null>(null)
const markdownBodyRef = ref<HTMLElement | null>(null)

const shikiTheme = computed(() => {
  return theme.value === 'light' ? 'catppuccin-latte' : 'catppuccin-mocha'
})

function applyMermaidTheme() {
  mermaid.initialize({
    startOnLoad: false,
    theme: theme.value === 'light' ? 'default' : 'dark',
    securityLevel: 'strict',
    fontFamily: '\'Inter\', sans-serif',
  })
}

async function initRenderer() {
  try {
    mdInstance.value = await createMarkdownRenderer({
      imageBasePath: props.imageBasePath,
      shikiTheme: shikiTheme.value,
      onHighlightNeeded: () => {
        if (mdInstance.value && props.content) {
          const cleanContent = props.content.replace(/^---[\s\S]*?---\n*/, '')
          let html = mdInstance.value.render(cleanContent)
          html = html.replace(/<img([^>]*)src="([^"]*)"/g, '<img$1data-src="$2"')
          renderedContent.value = html
        }
      },
    })
  }
  catch (error) {
    console.error('Failed to create markdown renderer:', error)
  }
  finally {
    isLoading.value = false
  }
}

async function postProcessMarkdown() {
  if (!markdownBodyRef.value)
    return

  try {
    const mermaidNodes = markdownBodyRef.value.querySelectorAll('.mermaid')
    if (mermaidNodes.length > 0) {
      applyMermaidTheme()
      await mermaid.run({
        nodes: Array.from(mermaidNodes) as HTMLElement[],
        suppressErrors: true,
      })
    }
  }
  catch (e) {
    console.warn('Mermaid rendering failed', e)
  }

  // Resolve images (no vault in project, just resolve relative paths)
  const images = markdownBodyRef.value.querySelectorAll('img[data-src]') as NodeListOf<HTMLImageElement>
  for (const img of images) {
    const originalSrc = img.getAttribute('data-src')

    if (originalSrc && !originalSrc.startsWith('http') && !originalSrc.startsWith('data:')) {
      const decodedSrc = decodeURIComponent(originalSrc)
      const imagePath = decodedSrc.startsWith('/') ? decodedSrc : `/${decodedSrc}`
      img.src = `${props.imageBasePath}${imagePath}`.replace(/\/+/g, '/')
    }
    else if (originalSrc) {
      img.src = originalSrc
    }
  }
}

watch(
  [() => props.content, mdInstance],
  async ([newContent, md]) => {
    if (md && newContent) {
      const cleanContent = newContent.replace(/^---[\s\S]*?---\n*/, '')
      let html = md.render(cleanContent)
      html = html.replace(/<img([^>]*)src="([^"]*)"/g, '<img$1data-src="$2"')
      renderedContent.value = html

      await nextTick()
      if (markdownBodyRef.value) {
        await postProcessMarkdown()
        setTimeout(emit, 500, 'ready')
      }
    }
    else {
      renderedContent.value = ''
    }
  },
)

watch(
  () => markdownBodyRef.value,
  async (el) => {
    if (el && renderedContent.value) {
      await postProcessMarkdown()
      setTimeout(emit, 500, 'ready')
    }
  },
)

watch(shikiTheme, async () => {
  await initRenderer()
})

watch(theme, () => {
  applyMermaidTheme()
  if (mdInstance.value && props.content) {
    const cleanContent = props.content.replace(/^---[\s\S]*?---\n*/, '')
    const html = mdInstance.value.render(cleanContent)
    renderedContent.value = html.replace(/<img([^>]*)src="([^"]*)"/g, '<img$1data-src="$2"')
  }
})

function openImageViewer() {
  // eslint-disable-next-line no-console
  console.log('Open image viewer with:', currentImages.value)
}

function handleSelection(event: MouseEvent) {
  const selection = window.getSelection()
  const selectedText = selection?.toString().trim()

  if (!selectedText) {
    return
  }

  const matchedComponents: any[] = []

  for (const interceptor of props.textInterceptors) {
    const isValid = interceptor.isValidText
      ? interceptor.isValidText(selectedText)
      : selectedText.split('').some(interceptor.isValidChar)

    if (isValid) {
      matchedComponents.push(interceptor.tooltipComponent)
    }
  }

  if (matchedComponents.length > 0) {
    tooltipRef.value?.open(event.clientX, event.clientY, selectedText, matchedComponents)
  }
}

function handleContentClick(event: MouseEvent) {
  const target = event.target as HTMLElement

  const selection = window.getSelection()
  if (selection && selection.toString().trim().length > 0) {
    return
  }

  const matchedComponents: any[] = []
  let detectedWord = ''

  for (const interceptor of props.textInterceptors) {
    const word = getWordFromEvent(event, interceptor.isValidChar)
    if (word) {
      matchedComponents.push(interceptor.tooltipComponent)
      if (word.length > detectedWord.length) {
        detectedWord = word
      }
    }
  }

  if (matchedComponents.length > 0 && detectedWord) {
    tooltipRef.value?.open(event.clientX, event.clientY, detectedWord, matchedComponents)
    event.preventDefault()
    event.stopPropagation()
    return
  }

  tooltipRef.value?.close()

  const link = target.closest('a')
  if (link && link.getAttribute('href')?.startsWith('/')) {
    event.preventDefault()
    const href = link.getAttribute('href')
    if (href) {
      emit('linkClick', href)
    }
    return
  }

  if (target.tagName === 'IMG') {
    const img = target as HTMLImageElement
    if (target.closest('.callout-content') || target.closest('.markdown-body')) {
      event.stopPropagation()
      const container = event.currentTarget as HTMLElement
      const allImages = Array.from(container.querySelectorAll('img')) as HTMLImageElement[]
      const imageUrls = allImages.map(el => el.src)
      const clickedUrl = img.src
      currentImages.value = [clickedUrl, ...imageUrls.filter(url => url !== clickedUrl)]
      openImageViewer()
    }
  }
}

onMounted(() => {
  initRenderer()
})

onBeforeUnmount(() => {
  if (themeObserver) {
    themeObserver.disconnect()
  }
})
</script>

<template>
  <div class="markdown-wrapper">
    <InteractiveTooltip ref="tooltipRef" />

    <Transition name="fade" mode="out-in">
      <div v-if="isLoading" class="markdown-loader">
        <div class="spinner" />
        <span>Loading renderer...</span>
      </div>
      <div
        v-else
        ref="markdownBodyRef"
        class="markdown-body"
        @click="handleContentClick"
        @mouseup="handleSelection"
        v-html="safeContent"
      />
    </Transition>
  </div>
</template>

<style lang="scss">
@keyframes markdown-appear {
  from {
    opacity: 0;
    transform: translateY(15px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.markdown-loader {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--fg-secondary-color);
  padding: 1.5rem;

  .spinner {
    width: 20px;
    height: 20px;
    border: 2px solid currentColor;
    border-top-color: transparent;
    border-radius: 50%;
    animation: markdown-spin 0.8s linear infinite;
  }
}

@keyframes markdown-spin {
  to {
    transform: rotate(360deg);
  }
}

.markdown-body {
  animation: markdown-appear 0.4s cubic-bezier(0.25, 1, 0.5, 1) forwards;
  line-height: 1.7;
  color: var(--fg-primary-color);
  font-size: 1.05rem;

  h1,
  h2,
  h3,
  h4,
  h5,
  h6 {
    margin-top: 1.25rem;
    margin-bottom: 0.5rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--fg-primary-color);

    a {
      border-bottom: none;
      &:hover {
        background-color: transparent;
        border-bottom-color: transparent;
      }
    }
  }
  h1 {
    font-size: 2rem;
    border-bottom: 1px solid var(--border-secondary-color);
    padding-bottom: 0.5rem;
  }
  h2 {
    font-size: 1.5rem;
    border: none;
    border-left: 4px solid var(--fg-accent-color);
    background: linear-gradient(90deg, rgba(var(--bg-accent-color-rgb), 0.5) 0%, transparent 100%);
    padding: 0.5rem 1rem;
    border-radius: 0 8px 8px 0;
  }
  h3 {
    font-size: 1.25rem;
    border: none;
    padding-bottom: 0.1rem;
    width: fit-content;
    padding-right: 20px;
  }
  p {
    margin-top: 0.25rem;
    margin-bottom: 0.5rem;
  }
  p + ul {
    padding-top: 0;
  }
  strong {
    color: var(--fg-primary-color);
    font-weight: 700;
  }
  a {
    color: var(--fg-accent-color);
    font-weight: 500;
    text-decoration: none;
    border-bottom: 1px solid rgba(var(--fg-accent-color-rgb), 0.4);
    transition: all 0.2s ease-in-out;
    &:hover {
      background-color: rgba(var(--fg-accent-color-rgb), 0.1);
      border-bottom-color: var(--fg-accent-color);
    }
  }
  em {
    color: var(--fg-accent-color);
    font-style: italic;
  }
  code:not(pre > code) {
    background-color: rgba(var(--fg-accent-color-rgb), 0.1);
    border: 1px solid rgba(var(--fg-accent-color-rgb), 0.2);
    color: var(--fg-accent-color);
    padding: 0.1em 0.4em;
    margin: 0 0.1em;
    font-size: 0.9em;
    border-radius: 6px;
    font-family: 'Maple Mono CN', 'JetBrains Mono', monospace;
    font-weight: 600;
    vertical-align: baseline;
    display: inline-block;
  }
  .shiki {
    padding: 8px;
    border-radius: 8px;
    overflow-x: auto;
    max-width: 100%;

    code {
      display: block;
      width: max-content;
      min-width: 100%;
    }
  }
  pre:not(.shiki) {
    background: var(--bg-tertiary-color);
    padding: 0.75rem;
    border-radius: 8px;
    overflow-x: auto;
    code {
      font-family: 'Maple Mono CN', 'JetBrains Mono', monospace;
      background: transparent;
      padding: 0;
      color: inherit;
      border: none;
    }
  }
  ul,
  ol {
    padding-left: 2rem;
    margin: 0;
    padding-top: 0;
    padding-bottom: 0;

    > li {
      ul {
        padding-top: 0;
        padding-bottom: 0;
        margin: 0;
      }
    }
  }
  ul > li {
    list-style-type: disc;
    margin-bottom: 0.25rem;
    &::marker {
      color: var(--fg-accent-color);
    }
  }
  blockquote {
    border-left: 4px solid var(--fg-accent-color);
    background-color: var(--bg-secondary-color);
    padding: 0.75rem 1rem;
    border-radius: 0 8px 8px 0;
    margin: 1rem 0;
    font-style: italic;
    color: var(--fg-secondary-color);

    p {
      margin: 0;
    }
  }
  img {
    border-radius: 8px;
    max-width: 100%;
    height: auto;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    margin: 0.75rem 0;
  }
  .table-container {
    display: block;
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    margin: 1.25rem 0;
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--border-secondary-color);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.95rem;
  }
  th {
    background-color: var(--bg-tertiary-color);
    text-align: left;
    padding: 12px 16px;
    font-weight: 600;
    border-bottom: 2px solid var(--border-secondary-color);
  }
  td {
    padding: 12px 16px;
    border-bottom: 1px solid var(--border-secondary-color);
  }
  tr:last-child td {
    border-bottom: none;
  }
  tr:hover td {
    background-color: var(--bg-hover-color);
  }

  /* Callouts */
  --co-bg-opacity: 0.08;
  --co-border-width: 4px;
  --co-radius: 8px;
  --co-note: 68, 138, 255;
  --co-info: 68, 138, 255;
  --co-tip: 0, 191, 165;
  --co-success: 76, 175, 80;
  --co-warning: 255, 152, 0;
  --co-danger: 229, 57, 53;
  --co-quote: 158, 158, 158;

  .callout {
    margin: 1rem 0;
    border-radius: var(--co-radius);
    background-color: rgba(var(--callout-color), var(--co-bg-opacity));
    border-left: var(--co-border-width) solid rgb(var(--callout-color));
    overflow: hidden;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.03);
    --callout-color: var(--co-note);
  }
  .callout-title {
    padding: 12px 16px;
    display: flex;
    align-items: center;
    gap: 12px;
    font-weight: 600;
    color: rgb(var(--callout-color));
    background-color: rgba(var(--callout-color), 0.12);
    font-size: 1rem;
    border-bottom: 1px solid rgba(var(--callout-color), 0.1);
  }
  .callout-content {
    padding: 16px;
    p:empty {
      display: none;
    }
    p:has(br:only-child) {
      display: none;
    }
    p {
      margin: 6px 0;
    }
    p:last-child {
      margin-bottom: 0;
    }
    p:first-child {
      margin-top: 0;
    }
    ul {
      margin: 0;
      padding-top: 0;
      padding-bottom: 0;
    }
  }
  .callout-title-icon {
    display: flex;
    align-items: center;
    width: 20px;
    height: 20px;
    fill: currentColor;
  }
}
details.callout {
  & > summary.callout-title {
    cursor: pointer;
    list-style: none;
  }
  & > summary.callout-title::-webkit-details-marker {
    display: none;
    .callout-fold {
      margin-left: auto;
      transform: rotate(0deg);
      transition: transform 0.2s;
      opacity: 0.7;
    }
    &[open] .callout-fold {
      transform: rotate(90deg);
    }
  }
  & .callout[data-callout='abstract'],
  & .callout[data-callout='summary'],
  & .callout[data-callout='tldr'] {
    --callout-color: var(--co-tip);
  }
  & .callout[data-callout='info'] {
    --callout-color: var(--co-info);
  }
  & .callout[data-callout='todo'] {
    --callout-color: var(--co-note);
  }
  & .callout[data-callout='tip'],
  & .callout[data-callout='hint'],
  & .callout[data-callout='important'] {
    --callout-color: var(--co-tip);
  }
  & .callout[data-callout='success'],
  & .callout[data-callout='check'],
  & .callout[data-callout='done'] {
    --callout-color: var(--co-success);
  }
  & .callout[data-callout='question'],
  & .callout[data-callout='help'],
  & .callout[data-callout='faq'] {
    --callout-color: var(--co-warning);
  }
  & .callout[data-callout='warning'],
  & .callout[data-callout='caution'],
  & .callout[data-callout='attention'] {
    --callout-color: var(--co-warning);
  }
  & .callout[data-callout='failure'],
  & .callout[data-callout='fail'],
  & .callout[data-callout='missing'],
  & .callout[data-callout='danger'],
  & .callout[data-callout='error'] {
    --callout-color: var(--co-danger);
  }
  & .callout[data-callout='bug'] {
    --callout-color: var(--co-danger);
  }
  & .callout[data-callout='example'] {
    --callout-color: 124, 77, 255;
  }
  & .callout[data-callout='quote'],
  & .callout[data-callout='cite'] {
    --callout-color: var(--co-quote);
  }

  .mermaid {
    display: flex;
    justify-content: center;
    background: var(--bg-tertiary-color);
    padding: 1rem;
    border-radius: 8px;
    margin: 1rem 0;
    overflow-x: auto;

    svg {
      max-width: 100%;
      height: auto;
    }
  }
}
</style>

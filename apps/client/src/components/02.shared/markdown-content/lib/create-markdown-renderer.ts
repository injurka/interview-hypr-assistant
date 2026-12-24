import type { Highlighter } from 'shiki'
import MarkdownIt from 'markdown-it'
import MarkdownItAttrs from 'markdown-it-attrs'
import MarkdownItCollapsible from 'markdown-it-collapsible'
// @ts-expect-error no dts
import MarkdownItObsidianCallouts from 'markdown-it-obsidian-callouts'
import { createHighlighter } from 'shiki'
import { markdownItWikiImages } from './markdownIt-wiki-images'
import { markdownItWikiLinks } from './markdownIt-wiki-links'

interface CreateMarkdownRendererParams {
  imageBasePath: string
  shikiTheme: string
  onHighlightNeeded: () => void
}

let highlighterPromise: Promise<Highlighter> | null = null
const loadingLangs = new Set<string>()

async function getHighlighter(): Promise<Highlighter> {
  if (highlighterPromise)
    return highlighterPromise

  highlighterPromise = createHighlighter({
    themes: ['catppuccin-mocha', 'catppuccin-macchiato', 'catppuccin-frappe', 'catppuccin-latte'],
    langs: [],
  })

  return highlighterPromise
}

/**
 * Плагин для очистки автоматических <br> и <p> внутри HTML-блоков с отступами.
 * Из-за отключенного правила 'code', отформатированный HTML воспринимается как абзацы,
 * а настройка breaks: true вставляет <br> при каждом переносе строки.
 */
function cleanHtmlBreaksPlugin(md: MarkdownIt) {
  md.core.ruler.push('clean_html_breaks', (state) => {
    const blockTags = ['div', 'p', 'ul', 'ol', 'li', 'table', 'tr', 'td', 'th', 'tbody', 'thead', 'section', 'article', 'header', 'footer', 'nav', 'aside', 'figure', 'figcaption', 'details', 'summary']
    // eslint-disable-next-line regexp/no-super-linear-backtracking, regexp/no-useless-lazy
    const blockTagRegex = new RegExp(`^<\\/?(?:${blockTags.join('|')})(?:\\s+[^>]*?)?>`, 'i')

    for (const [i, token] of state.tokens.entries()) {
      if (token.type === 'inline' && token.children && token.children.length > 0) {
        const children = token.children

        const visible = (child: typeof children[number]) => child.type !== 'text' || child.content.trim() !== ''
        const firstToken = children.find(visible)
        const lastToken = [...children].reverse().find(visible)

        const isFullHtmlBlock = firstToken && firstToken.type === 'html_inline' && blockTagRegex.test(firstToken.content.trim())
          && lastToken && lastToken.type === 'html_inline' && blockTagRegex.test(lastToken.content.trim())

        if (isFullHtmlBlock) {
          for (const child of children) {
            if (child.type === 'softbreak') {
              child.type = 'text'
              child.content = '\n'
            }
          }

          const open = state.tokens[i - 1]
          const close = state.tokens[i + 1]
          if (open?.type === 'paragraph_open')
            open.hidden = true
          if (close?.type === 'paragraph_close')
            close.hidden = true
          continue
        }

        for (const [j, child] of children.entries()) {
          if (child.type === 'softbreak') {
            let prevHtml = false
            for (let k = j - 1; k >= 0; k--) {
              const prev = children[k]!
              if (prev.type === 'html_inline') {
                if (blockTagRegex.test(prev.content.trim()))
                  prevHtml = true
                break
              }
              if (prev.type !== 'text' || prev.content.trim() !== '')
                break
            }

            let nextHtml = false
            for (let k = j + 1; k < children.length; k++) {
              const next = children[k]!
              if (next.type === 'html_inline') {
                if (blockTagRegex.test(next.content.trim()))
                  nextHtml = true
                break
              }
              if (next.type !== 'text' || next.content.trim() !== '')
                break
            }

            if (prevHtml || nextHtml) {
              child.type = 'text'
              child.content = '\n'
            }
          }
        }
      }
    }
  })
}

export async function createMarkdownRenderer(params: CreateMarkdownRendererParams): Promise<MarkdownIt> {
  const { imageBasePath, shikiTheme, onHighlightNeeded } = params
  const highlighter = await getHighlighter()

  const md = new MarkdownIt({
    html: true,
    breaks: true,
    linkify: true,
    typographer: true,
    highlight: (str: string, lang: string): string => {
      if (!lang)
        return `<pre class="shiki-fallback"><code>${md.utils.escapeHtml(str)}</code></pre>`

      if (lang === 'mermaid') {
        return `<pre class="mermaid" style="all:unset; display:flex; justify-content:center; margin: 1.5rem 0; overflow-x:auto;">${md.utils.escapeHtml(str)}</pre>`
      }

      const loadedLangs = highlighter.getLoadedLanguages()

      // Защита от бесконечного цикла, если язык (или алиас) не возвращается в getLoadedLanguages()
      if (!loadedLangs.includes(lang) && !loadingLangs.has(lang)) {
        loadingLangs.add(lang)
        highlighter.loadLanguage(lang as any).then(() => {
          onHighlightNeeded()
        }).catch((err: any) => {
          console.warn(`[Shiki] Не удалось загрузить язык: ${lang}`, err)
        })
        return `<pre class="shiki-loading"><code>${md.utils.escapeHtml(str)}</code></pre>`
      }

      try {
        return highlighter.codeToHtml(str, { lang, theme: shikiTheme })
      }
      catch (error) {
        console.error(`Shiki highlighting error for lang ${lang}:`, error)
        return `<pre class="shiki-fallback"><code>${md.utils.escapeHtml(str)}</code></pre>`
      }
    },
  })

  md.disable('code')

  md.renderer.rules.table_open = (tokens, idx, options, _env, self) => {
    return `<div class="table-container">${self.renderToken(tokens, idx, options)}`
  }
  md.renderer.rules.table_close = (tokens, idx, options, _env, self) => {
    return `${self.renderToken(tokens, idx, options)}</div>`
  }

  md.use(cleanHtmlBreaksPlugin)
    .use(markdownItWikiImages, { baseURL: imageBasePath, defaultAlt: '' })
    .use(markdownItWikiLinks)
    .use(MarkdownItObsidianCallouts)
    .use(MarkdownItAttrs)
    .use(MarkdownItCollapsible)

  return md
}

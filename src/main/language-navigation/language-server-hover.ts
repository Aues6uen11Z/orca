import type { LanguageNavigationResult } from '../../shared/language-navigation/language-navigation-contract'
import { asLanguageServerRecord } from './lsp-stdio-connection'

type Hover = Extract<LanguageNavigationResult, { kind: 'ok' }>['hover']

/** Hover contents arrive as plain text, a MarkupContent record or MarkedString parts. */
function hoverMarkdown(contents: unknown): string {
  if (typeof contents === 'string') {
    return contents
  }
  const record = asLanguageServerRecord(contents)
  if (record?.kind === 'markdown' && typeof record.value === 'string') {
    return record.value
  }
  return (Array.isArray(contents) ? contents : contents ? [contents] : [])
    .flatMap((part) => {
      if (typeof part === 'string') {
        return [part]
      }
      const item = asLanguageServerRecord(part)
      if (typeof item?.value !== 'string') {
        return []
      }
      return [
        typeof item.language === 'string'
          ? `\`\`\`${item.language}\n${item.value}\n\`\`\``
          : item.value
      ]
    })
    .join('\n\n')
}

function point(value: unknown): { line: number; character: number } | undefined {
  const record = asLanguageServerRecord(value)
  return typeof record?.line === 'number' && typeof record.character === 'number'
    ? { line: record.line, character: record.character }
    : undefined
}

export function normalizeLanguageServerHover(result: unknown): Hover {
  const hover = asLanguageServerRecord(result)
  if (!hover) {
    return null
  }
  const start = point(asLanguageServerRecord(hover.range)?.start)
  const end = point(asLanguageServerRecord(hover.range)?.end)
  return {
    markdown: hoverMarkdown(hover.contents).slice(0, 64 * 1024),
    ...(start && end ? { range: { start, end } } : {})
  }
}

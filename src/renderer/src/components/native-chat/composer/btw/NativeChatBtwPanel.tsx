import { useState } from 'react'
import { ChevronDown, ChevronUp, Loader2, X } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatMarkdown } from '../../markdown/NativeChatMarkdown'
import { NativeChatCodeBlock } from '../../markdown/code/NativeChatCodeBlock'
import type { NativeChatBtwEntry } from './use-native-chat-btw'

/** The chat's side questions: the newest in full above the composer, the earlier ones on request. */
export function NativeChatBtwPanel({
  entries,
  onDismiss
}: {
  entries: readonly NativeChatBtwEntry[]
  onDismiss: (id: number) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const [showEarlier, setShowEarlier] = useState(false)
  const latest = entries.at(-1)
  if (!latest) {
    return null
  }
  const earlier = entries.slice(0, -1)
  return (
    <div
      data-native-chat-btw-panel
      className="absolute bottom-1 right-2 z-20 flex max-h-[50vh] w-[min(28rem,calc(100%-1rem))] flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-md"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2 text-xs font-medium">
        <span className="flex-1">
          {t('components.native-chat.btw.title', 'Side question')}
          {earlier.length > 0 ? (
            <button
              type="button"
              className="ml-2 text-muted-foreground hover:text-foreground"
              aria-expanded={showEarlier}
              onClick={() => setShowEarlier((current) => !current)}
            >
              {t('components.native-chat.btw.earlier', '{{count}} earlier', {
                count: earlier.length
              })}
              {showEarlier ? (
                <ChevronDown className="ml-1 inline size-3" />
              ) : (
                <ChevronUp className="ml-1 inline size-3" />
              )}
            </button>
          ) : null}
        </span>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground"
          aria-label={t('components.native-chat.btw.dismiss', 'Close')}
          onClick={() => onDismiss(latest.id)}
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="scrollbar-sleek overflow-y-auto px-3 py-2 text-sm">
        {showEarlier
          ? earlier.map((entry) => <NativeChatBtwExchange key={entry.id} entry={entry} />)
          : null}
        <NativeChatBtwExchange key={latest.id} entry={latest} />
      </div>
    </div>
  )
}

function NativeChatBtwExchange({ entry }: { entry: NativeChatBtwEntry }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="py-1.5">
      <div className="text-xs font-medium text-muted-foreground">{entry.question}</div>
      {entry.answer !== null ? (
        <NativeChatMarkdown
          rowKey={`btw:${entry.id}`}
          content={entry.answer}
          variant="document"
          renderCodeBlock={NativeChatCodeBlock}
          className="text-sm text-chat-foreground"
        />
      ) : entry.refused !== null ? (
        <div className="text-destructive">{entry.refused}</div>
      ) : (
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          {t('components.native-chat.btw.asking', 'Asking…')}
        </div>
      )}
    </div>
  )
}

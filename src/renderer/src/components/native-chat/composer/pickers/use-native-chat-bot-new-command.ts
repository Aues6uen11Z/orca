import { useCallback, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { translate } from '@/i18n/i18n'
import type { NativeChatPickerItem } from '#shared/native-chat/input/composer/native-chat-picker-items'
import {
  NATIVE_CHAT_BOT_NEW_COMMAND,
  parseNativeChatBotNewDraft
} from '#shared/native-chat/input/commands/native-chat-bot-new-command'
import type { NativeChatStructuredComposerTransport } from '../submit/native-chat-structured-composer-transport'
import type { NativeChatPickerState } from './use-native-chat-picker-state'
import {
  clearNativeChatComposerDraftIfUnchanged,
  readNativeChatComposerDraft
} from '../../../../store/native-chat/drafts/native-chat-composer-draft-store'
import { structuredAgentSessionDraftScopeKey } from '../../../../store/native-chat/drafts/native-chat-draft-scope'
import {
  writeNativeChatComposerText,
  type NativeChatComposerInput
} from '../editor/native-chat-composer-input'

export type NativeChatBotNewCommand = {
  matchesDraft: (draft: string) => boolean
  consume: (draft: string) => boolean
  interceptPick: <TItem extends NativeChatPickerItem>(
    pick: (item: TItem) => void
  ) => (item: TItem) => void
}

/** In a bot chat, `/new` resets its Home Chat and opens the new one; it never reaches the agent. */
export function useNativeChatBotNewCommand(args: {
  structuredTransport:
    | Pick<
        NativeChatStructuredComposerTransport,
        'newHomeChat' | 'sessionId' | 'capturePresentation'
      >
    | undefined
  picker: Pick<NativeChatPickerState, 'isPickedSkill' | 'autocomplete' | 'clearSkillOrigin'>
  editor: {
    textareaRef: RefObject<NativeChatComposerInput | null>
    setDraft: (value: string) => void
    setCaret: Dispatch<SetStateAction<number>>
    setActiveSuggestion: Dispatch<SetStateAction<number>>
  }
  setNotice: (text: string | null, errorText?: string) => void
}): NativeChatBotNewCommand {
  const { structuredTransport, picker, editor, setNotice } = args
  const { autocomplete, clearSkillOrigin, isPickedSkill } = picker
  const { textareaRef, setDraft, setCaret, setActiveSuggestion } = editor
  const newHomeChat = structuredTransport?.newHomeChat
  const pending = useRef(false)
  const matchesDraft = useCallback(
    (draft: string) =>
      newHomeChat !== undefined &&
      !isPickedSkill(draft) &&
      parseNativeChatBotNewDraft(draft) !== null,
    [isPickedSkill, newHomeChat]
  )
  const clear = useCallback(() => {
    setDraft('')
    setCaret(0)
    setActiveSuggestion(0)
    const input = textareaRef.current
    if (input) {
      writeNativeChatComposerText(input, '', 0)
    }
  }, [setActiveSuggestion, setCaret, setDraft, textareaRef])
  const consume = useCallback(
    (draft: string): boolean => {
      if (!structuredTransport || !newHomeChat || !matchesDraft(draft)) {
        return false
      }
      const parsed = parseNativeChatBotNewDraft(draft)
      if (!parsed) {
        return false
      }
      if (parsed.hasText) {
        setNotice(
          translate(
            'components.native-chat.botNewCommand.commandTakesNoText',
            'Send /new on its own, then write in the new chat.'
          )
        )
        return true
      }
      if (pending.current) {
        return true
      }
      pending.current = true
      setNotice(null)
      const draftScopeKey = structuredAgentSessionDraftScopeKey(structuredTransport.sessionId)
      const submitted = readNativeChatComposerDraft(draftScopeKey)
      const isCurrent = structuredTransport.capturePresentation()
      void newHomeChat
        .run()
        .then((error) => {
          if (error !== null) {
            if (isCurrent()) {
              setNotice(error)
            }
            return
          }
          if (isCurrent() && clearNativeChatComposerDraftIfUnchanged(draftScopeKey, submitted)) {
            clear()
          }
        })
        .finally(() => {
          pending.current = false
        })
      return true
    },
    [clear, matchesDraft, newHomeChat, setNotice, structuredTransport]
  )
  const interceptPick = useCallback(
    <TItem extends NativeChatPickerItem>(pick: (item: TItem) => void) =>
      (item: TItem) => {
        const leading = autocomplete.mode === 'slash' && autocomplete.dispatchable === true
        if (
          leading &&
          newHomeChat &&
          item.kind === 'command' &&
          item.orcaOwned &&
          item.name === NATIVE_CHAT_BOT_NEW_COMMAND
        ) {
          clearSkillOrigin()
          const rest = (textareaRef.current?.value ?? '').replace(/^\/\S*/, '')
          consume(`/${NATIVE_CHAT_BOT_NEW_COMMAND}${rest}`)
          return
        }
        pick(item)
      },
    [autocomplete, clearSkillOrigin, consume, newHomeChat, textareaRef]
  )
  return { matchesDraft, consume, interceptPick }
}

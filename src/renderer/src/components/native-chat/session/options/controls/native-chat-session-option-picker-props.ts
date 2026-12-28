import type { Ref } from 'react'
import type {
  SessionOptionsSurface,
  SessionOptionDescriptor
} from '#shared/native-chat/input/native-chat-session-options'
import type { NativeChatOptionPickerRequest } from './native-chat-option-picker-request'
import type { NativeChatHarnessSwitchControl } from '../structured/use-native-chat-harness-switch'

export type NativeChatSessionOptionPickersProps = {
  stepEffortRef?: Ref<(direction: 1 | -1) => boolean>
  surface: SessionOptionsSurface | null
  snapshot: SessionOptionDescriptor[]
  isWorking: boolean
  pickerRequest?: NativeChatOptionPickerRequest | null
  /** Where focus lands after a visit that changed something; see `useNativeChatPickerFocusReturn`. */
  focusComposer?: () => void
  /** Present on structured chats that can switch harnesses in place. */
  harnessSwitch?: NativeChatHarnessSwitchControl | null
  /** Fixtures only: open the popover on initial mount. */
  defaultOpen?: boolean
  /** The chat's agent: Trae's model list shows each model's load and quota. */
  agent?: string
}

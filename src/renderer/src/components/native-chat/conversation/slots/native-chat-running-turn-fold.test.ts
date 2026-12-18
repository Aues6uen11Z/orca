import { expect, it } from 'vitest'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { buildNativeChatTranscript } from './native-chat-transcript-slots'

it('folds running work behind its turn status and keeps the reply visible', () => {
  const messages: NativeChatMessage[] = [
    {
      id: 'prompt',
      role: 'user',
      source: 'transcript',
      timestamp: null,
      blocks: [{ type: 'text', text: 'Read the README' }]
    },
    {
      id: 'work',
      role: 'assistant',
      source: 'transcript',
      timestamp: null,
      blocks: [{ type: 'tool-call', name: 'Read', input: { file_path: 'README.md' } }]
    },
    {
      id: 'answer',
      role: 'assistant',
      source: 'transcript',
      timestamp: null,
      blocks: [{ type: 'text', text: 'This workspace has one package.' }]
    }
  ]
  const project = (foldRunningTurnProcess: boolean, expandedTurnKeys = new Set<string>()) => {
    const { slots } = buildNativeChatTranscript({
      messages,
      turnKeys: ['running', 'running', 'running'],
      liveTurnKey: 'running',
      receipts: new Map(),
      turnStatuses: {
        active: { startedAt: 1, workedSeconds: null, thinking: false },
        completedByTurn: {}
      },
      turnDiffs: new Map(),
      expandedTurnKeys,
      foldRunningTurnProcess,
      isWorking: true,
      lifecycleWorking: true
    })
    return slots.flatMap((slot) =>
      slot.kind === 'message' && slot.drawsMessage ? [slot.message.id] : []
    )
  }

  expect(project(true)).toEqual(['prompt', 'answer'])
  expect(project(true, new Set(['running']))).toEqual(['prompt', 'work', 'answer'])
  expect(project(false)).toEqual(['prompt', 'work', 'answer'])
})

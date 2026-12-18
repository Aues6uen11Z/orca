import { defineFixture } from '../../../../../component-fixtures/component-fixture'
import { useState } from 'react'
import { NativeChatSessionOptionPickers } from './NativeChatSessionOptionPickers'
import { NativeChatComposerActions } from '../../../composer/controls/NativeChatComposerActions'
import type { SessionOptionDescriptor } from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import type { AgentPickerEntry } from '../../../../../../../shared/agent-launch/picker/agent-launch-picker'
import {
  applyStructuredAgentSessionOptions,
  commitStructuredAgentSessionOption,
  createStructuredAgentSessionOptionState
} from '../../../../../../../shared/agent-session/options/structured-agent-session-options'
import { structuredAgentSessionOptionSnapshot } from '../../../../../../../shared/agent-session/options/view/structured-agent-session-option-snapshot'
import type { AgentSessionContextMode } from '../../../../../../../shared/agent-session/options/model-catalog/agent-session-context-mode'

const choices = [
  {
    value: 'GPT-6.1-Sol',
    label: 'GPT-6.1-Sol',
    description: '7.5x · Model load: 52% · Daily quota: 15% left (85% used); resets 06:00'
  },
  {
    value: 'GPT-6-Astra',
    label: 'GPT-6-Astra',
    description: '45.0x · Model load: 352% · Weekly quota: 70% left (30% used); resets 00:00'
  },
  { value: 'Seed-Code', label: 'Seed-Code' }
]

const traeEntry: AgentPickerEntry = {
  agent: 'trae',
  label: 'Trae',
  rows: [],
  surfaces: ['chat'],
  defaultSurface: 'chat',
  terminal: {},
  structured: { model: 'GPT-6.1-Sol' },
  catalogRead: 'settled',
  catalog: {
    origin: 'probe',
    fetchedAt: 1,
    models: choices.map((choice) => ({
      id: choice.value,
      label: choice.label,
      description: choice.description,
      isDefault: choice.value === 'GPT-6.1-Sol',
      efforts: []
    }))
  }
}

function modelSnapshot(currentValue: string): SessionOptionDescriptor[] {
  return [
    {
      id: 'model',
      category: 'model',
      label: 'Model',
      transport: 'agent-session',
      settable: true,
      valueSource: 'reported',
      kind: { type: 'select', currentValue, choices }
    }
  ]
}

function Models(): React.JSX.Element {
  const [current, setCurrent] = useState('GPT-6.1-Sol')
  const snapshot = modelSnapshot(current)
  return (
    <div className="native-chat-appearance flex min-h-[420px] flex-col justify-end bg-chat-pane p-4">
      <NativeChatComposerActions
        agent="trae"
        attachDisabled
        dictationDisabled
        sendDisabled
        isWorking={false}
        isDictating={false}
        isDictationHoldMode={false}
        onAttach={() => {}}
        onDictationToggle={() => {}}
        onDictationHoldStart={() => {}}
        onDictationHoldEnd={() => {}}
        onSend={() => {}}
        sessionOptionsSnapshot={snapshot}
        sessionOptionsSurface={{
          getSnapshot: () => snapshot,
          subscribe: () => () => {},
          invokeAction: async () => ({ snapshot }),
          setOption: async (_id, value) => {
            setCurrent(String(value))
            return { snapshot: modelSnapshot(String(value)) }
          }
        }}
        harnessSwitch={{
          activeAgent: 'trae',
          selectedAgent: 'trae',
          switching: false,
          pendingSwitch: null,
          entries: [traeEntry],
          switchTo: async () => true
        }}
      />
    </div>
  )
}

export const models = defineFixture({
  width: 520,
  render: () => <Models />,
  interact: (frame) => {
    const trigger = [...frame.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('GPT-6.1-Sol')
    )
    if (!trigger) {
      throw new Error('Trae model picker trigger missing')
    }
    trigger.click()
  }
})

export const narrow = defineFixture({
  width: 320,
  render: models.render,
  interact: models.interact
})
export const medium = defineFixture({
  width: 390,
  render: models.render,
  interact: models.interact
})
export const wide = defineFixture({ width: 720, render: models.render, interact: models.interact })

const longOptionsSnapshot = (): SessionOptionDescriptor[] => [
  ...modelSnapshot('GPT-6.1-Sol'),
  {
    id: 'effort',
    category: 'thought_level',
    label: 'Reasoning effort',
    transport: 'agent-session',
    settable: true,
    valueSource: 'reported',
    kind: {
      type: 'select',
      currentValue: 'quota',
      choices: [
        { value: 'high', label: 'High' },
        {
          value: 'quota',
          label: '7.5x · Model load: 113% · Daily quota: 50% left (50% used); resets 06:00'
        }
      ]
    }
  }
]

export const longOptions = defineFixture({
  width: 520,
  render: () => (
    <div className="native-chat-appearance p-4">
      <NativeChatSessionOptionPickers
        snapshot={longOptionsSnapshot()}
        isWorking={false}
        surface={{
          getSnapshot: longOptionsSnapshot,
          subscribe: () => () => {},
          invokeAction: async () => ({ snapshot: longOptionsSnapshot() }),
          setOption: async () => ({ snapshot: longOptionsSnapshot() })
        }}
      />
    </div>
  )
})

const contextEntry = {
  ...traeEntry,
  structured: {},
  catalog: {
    origin: 'probe',
    fetchedAt: 1,
    models: [
      {
        id: 'large',
        label: 'Large model',
        isDefault: true,
        defaultEffort: 'high',
        efforts: [
          { value: 'low', label: 'Low' },
          { value: 'medium', label: 'Medium' },
          { value: 'high', label: 'High' }
        ],
        supportsMaxMode: true
      },
      {
        id: 'small',
        label: 'Standard model',
        isDefault: false,
        efforts: [],
        supportsMaxMode: false
      },
      {
        id: 'single',
        label: 'Fixed effort model',
        isDefault: false,
        efforts: [{ value: 'high', label: 'High' }],
        supportsMaxMode: false
      }
    ]
  }
} satisfies AgentPickerEntry

function ContextPicker({
  mode,
  currentEffort = 'high',
  initialModel = 'large'
}: {
  mode: AgentSessionContextMode
  currentEffort?: string
  initialModel?: 'large' | 'small' | 'single'
}) {
  const [state, setState] = useState(() => {
    const seed = { models: [], modelApply: {} }
    return applyStructuredAgentSessionOptions(
      createStructuredAgentSessionOptionState('trae', seed),
      seed,
      {
        models: contextEntry.catalog.models,
        current: {
          model: initialModel,
          effort: currentEffort,
          contextMode: mode,
          confirmed: ['contextMode']
        }
      }
    )
  })
  const snapshot = structuredAgentSessionOptionSnapshot(state)
  return (
    <div className="native-chat-appearance p-4">
      <NativeChatSessionOptionPickers
        agent="trae"
        snapshot={snapshot}
        isWorking={false}
        harnessSwitch={{
          activeAgent: 'trae',
          selectedAgent: 'trae',
          switching: false,
          pendingSwitch: null,
          entries: [contextEntry],
          switchTo: async () => true
        }}
        surface={{
          getSnapshot: () => snapshot,
          subscribe: () => () => {},
          invokeAction: async () => ({ snapshot }),
          setOption: async (id, value) => {
            const next = commitStructuredAgentSessionOption(state, id, String(value))
            setState(next)
            return { snapshot: structuredAgentSessionOptionSnapshot(next) }
          }
        }}
      />
    </div>
  )
}

export const standardContext = defineFixture({
  width: 520,
  render: () => <ContextPicker mode="standard" />,
  interact: (frame) => frame.querySelector<HTMLButtonElement>('button')?.click()
})

export const maxContext = defineFixture({
  width: 520,
  render: () => <ContextPicker mode="max" />,
  interact: standardContext.interact
})

export const narrowContext = defineFixture({
  width: 320,
  render: maxContext.render,
  interact: maxContext.interact
})

export const unlistedEffort = defineFixture({
  width: 520,
  render: () => <ContextPicker mode="standard" currentEffort="xhigh" />,
  interact: standardContext.interact
})

export const fixedOptions = defineFixture({
  width: 320,
  render: () => <ContextPicker mode="standard" currentEffort="xhigh" initialModel="small" />,
  interact: standardContext.interact
})

export const singleEffort = defineFixture({
  width: 520,
  render: () => <ContextPicker mode="standard" currentEffort="xhigh" initialModel="single" />,
  interact: standardContext.interact
})

export const switchToFixed = defineFixture({
  width: 520,
  render: maxContext.render,
  interact: async (frame) => {
    frame.querySelector<HTMLButtonElement>('button')?.click()
    const view = frame.ownerDocument.defaultView
    if (!view) {
      throw new Error('Fixture has no window')
    }
    await new Promise<void>((resolve) => view.requestAnimationFrame(() => resolve()))
    const choice = [...frame.ownerDocument.querySelectorAll<HTMLElement>('[cmdk-item]')].find(
      (item) => item.textContent?.includes('Standard model')
    )
    if (!choice) {
      throw new Error('Standard model choice did not open')
    }
    choice.click()
    await new Promise<void>((resolve) => view.requestAnimationFrame(() => resolve()))
  }
})

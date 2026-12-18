import { expect, it } from 'vitest'
import { readTraexModelCatalog } from './traex-model-catalog'
import {
  applyStructuredAgentSessionOptions,
  createStructuredAgentSessionOptionState
} from '../../shared/agent-session/options/structured-agent-session-options'
import { structuredAgentSessionOptionSnapshot } from '../../shared/agent-session/options/view/structured-agent-session-option-snapshot'

const model = {
  id: 'load-model',
  model: 'GPT-6.1-Sol',
  displayName: 'GPT-6.1-Sol',
  isDefault: true,
  hidden: false,
  supportedReasoningEfforts: [],
  businessMetadata: {
    load: { load_percent: 352 },
    agent_plan_multiplier: '7.5x',
    internal_daily_quota_key: 'daily-model'
  }
}

it('preserves live load and quota values through catalog parsing and the chat option snapshot', async () => {
  const catalog = await readTraexModelCatalog({
    request: async (method) => {
      if (method === 'model/list') {
        return { data: [model, { ...model, id: 'hidden-model', hidden: true }] }
      }
      if (method === 'model/internalUsage/read') {
        return { dailyUsage: [{ quotaKey: 'daily-model', usagePercent: 85 }] }
      }
      return { rateLimits: { secondary: { usedPercent: 30 } } }
    }
  })
  expect(catalog.models).toHaveLength(1)
  expect(catalog.models[0].description).toBe(
    'Model load: 352%. Model multiplier: 7.5x. Daily quota: 15% left (85% used). Weekly quota: 70% left (30% used).'
  )
  const seed = { models: [], modelApply: {} }
  const state = applyStructuredAgentSessionOptions(
    createStructuredAgentSessionOptionState('trae', seed),
    seed,
    { models: catalog.models, current: { model: 'load-model' } }
  )
  const snapshot = structuredAgentSessionOptionSnapshot(state)
  const descriptor = snapshot.find((option) => option.id === 'model')
  expect(descriptor?.kind.type).toBe('select')
  if (descriptor?.kind.type !== 'select') {
    throw new Error('Model descriptor is not selectable')
  }
  expect(JSON.parse(JSON.stringify(descriptor.kind.choices))).toEqual([
    expect.objectContaining({
      value: 'load-model',
      description:
        'Model load: 352%. Model multiplier: 7.5x. Daily quota: 15% left (85% used). Weekly quota: 70% left (30% used).'
    })
  ])
})

it('keeps catalog metadata when optional quota endpoints are unavailable', async () => {
  const catalog = await readTraexModelCatalog({
    request: async (method) => {
      if (method !== 'model/list') {
        throw new Error('Optional endpoint unavailable')
      }
      return {
        data: [
          {
            ...model,
            businessMetadata: {
              load: { load_percent: 0 },
              agent_plan_multiplier: '1.0x',
              is_internal_usage_limit: true,
              internal_daily_usage: { usage_percent: 25 },
              internal_usage: { usage_percent: 70 }
            }
          }
        ]
      }
    }
  })
  expect(catalog.models[0].description).toBe(
    'Model load: 0%. Model multiplier: 1.0x. Daily quota: 75% left (25% used). Weekly quota: 30% left (70% used).'
  )
})

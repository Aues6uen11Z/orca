import { expect, it } from 'vitest'
import { botStartOptions } from './bot-start-options'

it('uses a channel model on a new chat without carrying options from another model', () => {
  const bot = {
    agent: 'trae' as const,
    launch: { model: 'bot-model', options: { effort: 'high', contextMode: 'max' } }
  }
  const settings = () => ({})
  expect(botStartOptions(settings, bot, true, 'channel-model')).toEqual({ model: 'channel-model' })
  expect(botStartOptions(settings, bot, true, 'bot-model')).toEqual({
    model: 'bot-model',
    effort: 'high',
    contextMode: 'max'
  })
})

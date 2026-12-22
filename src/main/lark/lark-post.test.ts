import { expect, it } from 'vitest'
import { LarkApiError, type LarkRestClient } from './lark-rest-client'
import { LarkPostFailed, LarkPostRefused, larkPostPlaces, postLarkMessage } from './lark-post'

const chats = [
  { chatId: 'oc_alpha', name: 'Release' },
  { chatId: 'oc_beta', name: 'Ops' },
  { chatId: 'oc_gamma', name: 'Ops' }
]

function client(overrides: Partial<LarkRestClient> = {}): LarkRestClient {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements the only LarkRestClient methods used here
  return {
    listChats: async () => ({ items: chats, hasMore: false }),
    getBotInfo: async () => ({ openId: 'ou_bot', appName: 'Scout', activateStatus: 1 }),
    sendMessage: async () => ({ messageId: 'om_sent' }),
    ...overrides
  } as unknown as LarkRestClient
}

it('posts to a group the bot is in under one uuid per post and place, and lists its places', async () => {
  const sends: { receiveId: string; receiveIdType: string; uuid?: string }[] = []
  const api = client({
    sendMessage: async (input) => {
      sends.push(input)
      return { messageId: `om_${input.receiveId}` }
    }
  })
  const posted = await postLarkMessage(api, 'cli_app', 'ou_owner', 'Release', '**hi**', 'post-1')
  expect(posted).toEqual({ place: 'oc_alpha', label: 'Release', messageId: 'om_oc_alpha' })
  await postLarkMessage(api, 'cli_app', 'ou_owner', 'oc_alpha', 'again', 'post-1')
  await postLarkMessage(api, 'cli_app', 'ou_owner', 'oc_beta', 'other', 'post-1')
  expect(sends.map((send) => send.receiveId)).toEqual(['oc_alpha', 'oc_alpha', 'oc_beta'])
  expect(sends[1]!.uuid).toBe(sends[0]!.uuid)
  expect(sends[2]!.uuid).not.toBe(sends[0]!.uuid)
  await expect(postLarkMessage(api, 'cli_app', 'ou_owner', 'Ops', 'hi', 'p')).rejects.toMatchObject(
    { reason: 'ambiguous' }
  )
  await expect(
    postLarkMessage(api, 'cli_app', 'ou_owner', 'oc_elsewhere', 'hi', 'p')
  ).rejects.toBeInstanceOf(LarkPostRefused)
  expect(await larkPostPlaces(api, 'cli_app')).toEqual({
    bot: { name: 'Scout', appId: 'cli_app' },
    chats: [
      { chat_id: 'oc_alpha', name: 'Release' },
      { chat_id: 'oc_beta', name: 'Ops' },
      { chat_id: 'oc_gamma', name: 'Ops' }
    ]
  })
})

it('sends `me` to the owner privately and reports refused sends', async () => {
  const sends: { receiveId: string; receiveIdType: string }[] = []
  const api = client({
    sendMessage: async (input) => {
      sends.push(input)
      return { messageId: 'om_sent' }
    }
  })
  const posted = await postLarkMessage(api, 'cli_app', 'ou_owner', 'me', 'hi', 'p')
  expect(posted).toEqual({
    place: 'me',
    label: 'private chat with the owner',
    messageId: 'om_sent'
  })
  await postLarkMessage(api, 'cli_app', 'ou_owner', 'ou_other', 'hi', 'p')
  expect(sends).toEqual([
    {
      receiveIdType: 'open_id',
      receiveId: 'ou_owner',
      msgType: 'interactive',
      content: expect.anything(),
      uuid: expect.any(String)
    },
    {
      receiveIdType: 'open_id',
      receiveId: 'ou_other',
      msgType: 'interactive',
      content: expect.anything(),
      uuid: expect.any(String)
    }
  ])
  await expect(
    postLarkMessage(
      client({
        sendMessage: async () => {
          throw new LarkApiError({
            httpStatus: 400,
            code: 230002,
            apiMessage: 'bad',
            path: '/open-apis/im/v1/messages'
          })
        }
      }),
      'cli_app',
      'ou_owner',
      'oc_alpha',
      'hi',
      'p'
    )
  ).rejects.toMatchObject({ code: 230002 })
  await expect(
    postLarkMessage(
      client({
        sendMessage: async () => {
          throw new LarkApiError({
            httpStatus: 400,
            code: null,
            apiMessage: 'bad',
            path: '/open-apis/im/v1/messages'
          })
        }
      }),
      'cli_app',
      'ou_owner',
      'oc_alpha',
      'hi',
      'p'
    )
  ).rejects.toBeInstanceOf(LarkPostFailed)
})

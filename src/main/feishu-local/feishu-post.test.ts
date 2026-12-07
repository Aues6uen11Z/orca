import { expect, it, vi } from 'vitest'
import type { FeishuTransport } from './feishu-transport'
import { FeishuApiError } from './feishu-transport'
import { postFeishuMessage } from './feishu-post'

const groups = [
  { chat_id: 'oc_alpha', name: 'Release' },
  { chat_id: 'oc_beta', name: 'Ops' },
  { chat_id: 'oc_gamma', name: 'Ops' }
]

const feishu = (
  create: FeishuTransport['create']
): Pick<FeishuTransport, 'create' | 'request'> => ({
  request: vi.fn(async () => ({ data: { items: groups, has_more: false } })),
  create
})

it('posts only to a group the bot is in, under one uuid per post and place', async () => {
  const sends: [string, string][] = []
  const api = feishu(async (chat, _message, uuid) => {
    sends.push([chat, uuid])
    return `om_${chat}`
  })
  const posted = await postFeishuMessage(api, 'acct', 'ou_owner', 'Release', '**hi**', 'post-1')
  expect(posted).toEqual({
    place: 'oc_alpha',
    label: 'Release',
    messageId: 'om_oc_alpha'
  })
  await postFeishuMessage(api, 'acct', 'ou_owner', 'oc_alpha', 'again', 'post-1')
  await postFeishuMessage(api, 'acct', 'ou_owner', 'oc_beta', 'other', 'post-1')
  expect(sends.map(([chat]) => chat)).toEqual(['oc_alpha', 'oc_alpha', 'oc_beta'])
  const [first, retried, elsewhere] = sends.map(([, uuid]) => uuid)
  expect(retried).toBe(first)
  expect(elsewhere).not.toBe(first)
})

it('sends `me` to the owner privately, without looking through the groups', async () => {
  const sends: string[] = []
  const api = feishu(async (receive) => {
    sends.push(receive)
    return 'om_sent'
  })
  const posted = await postFeishuMessage(api, 'acct', 'ou_owner', 'me', 'hi', 'p')
  expect(posted).toEqual({
    place: 'me',
    label: 'private chat with the owner',
    messageId: 'om_sent'
  })
  await postFeishuMessage(api, 'acct', 'ou_owner', 'ou_other', 'hi', 'p')
  expect(sends).toEqual(['ou_owner', 'ou_other'])
  expect(api.request).not.toHaveBeenCalled()
})

it('refuses a group the bot is not in, or a name several groups have, without sending', async () => {
  const create = vi.fn(async () => 'om_sent')
  const api = feishu(create)
  await expect(
    postFeishuMessage(api, 'acct', 'ou_owner', 'oc_elsewhere', 'hi', 'p')
  ).rejects.toMatchObject({ reason: 'not_in_group' })
  await expect(postFeishuMessage(api, 'acct', 'ou_owner', 'Ops', 'hi', 'p')).rejects.toMatchObject({
    reason: 'ambiguous'
  })
  expect(create).not.toHaveBeenCalled()
})

it('reports a send Feishu refused with its code, and one it never answered with none', async () => {
  const refused = feishu(async () => {
    throw new FeishuApiError(230002, 'POST')
  })
  await expect(
    postFeishuMessage(refused, 'acct', 'ou_owner', 'oc_alpha', 'hi', 'p')
  ).rejects.toMatchObject({ code: 230002 })
  const unanswered = feishu(async () => {
    throw new FeishuApiError(null, 'POST')
  })
  await expect(
    postFeishuMessage(unanswered, 'acct', 'ou_owner', 'oc_alpha', 'hi', 'p')
  ).rejects.toMatchObject({ code: null })
})

import { createHash } from 'node:crypto'
import type { FeishuReply, FeishuTransport } from './feishu-transport'
export async function replyFeishu(
  api: Pick<FeishuTransport, 'reply'>,
  account: string,
  original: string,
  chat: string,
  message: FeishuReply,
  part: 'final' | 'file' | `file:${string}` | `card:${string}` | `command:${string}`
): Promise<string> {
  const uuid = createHash('sha256')
    .update(JSON.stringify(part === 'final' ? [account, original] : [account, original, part]))
    .digest('hex')
    .slice(0, 48)
  return api.reply(original, chat, message, uuid)
}

export const feishuMarkdown = (text: string): FeishuReply => ({
  type: 'post',
  content: { zh_cn: { title: '', content: [[{ tag: 'md', text }]] } }
})

export async function uploadFeishuFile(
  api: Pick<FeishuTransport, 'upload'>,
  name: string,
  bytes: Uint8Array | null
): Promise<string> {
  if (!bytes) {
    throw new Error('File content is unavailable')
  }
  return api.upload(name, bytes)
}

const IMAGE_NAME = /\.(?:png|jpe?g|gif|webp|bmp)$/i

/** A file Feishu shows as a picture rather than a download. */
export const isFeishuImageName = (name: string): boolean => IMAGE_NAME.test(name)

export async function uploadFeishuImage(
  api: Pick<FeishuTransport, 'uploadImage'>,
  name: string,
  bytes: Uint8Array | null
): Promise<string> {
  if (!bytes) {
    throw new Error('Image content is unavailable')
  }
  return api.uploadImage(name, bytes)
}

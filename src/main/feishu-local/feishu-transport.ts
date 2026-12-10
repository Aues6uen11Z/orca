import type { FeishuMessage } from './feishu-message'

export type FeishuReply = {
  inThread?: boolean
  type: 'text' | 'post' | 'file' | 'image' | 'interactive'
  content: unknown
}
export type FeishuTransport = {
  listen(
    ready: () => void,
    reconnecting: () => void,
    receive: (message: FeishuMessage) => Promise<void>,
    click: (event: unknown) => Promise<void>
  ): Promise<void>
  original(mid: string): Promise<unknown>
  download(mid: string, key: string, kind: 'image' | 'file', limit: number): Promise<Buffer>
  upload(name: string, bytes: Uint8Array): Promise<string>
  /** Uploads an image to send as one; resolves to its image key. */
  uploadImage(name: string, bytes: Uint8Array): Promise<string>
  reply(mid: string, chat: string, message: FeishuReply, uuid: string): Promise<string>
  /** A new message in a group the bot is in (oc_…) or a person's private chat (ou_…); Feishu drops a repeated uuid within an hour. */
  create(receive: string, message: FeishuReply, uuid: string): Promise<string>
  react(mid: string, emoji: string): Promise<string>
  unreact(mid: string, reaction: string): Promise<void>
  /** Resolves to the API's response body; any other code rejects with FeishuApiError. */
  request(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    params?: Record<string, unknown>,
    data?: unknown
  ): Promise<unknown>
}

/** A recalled original or a missing topic cannot accept another reply. */
export class FeishuReplyTargetGone extends Error {}
export class FeishuUploadPermissionError extends Error {}
export class FeishuApiError extends Error {
  constructor(
    readonly code: number | null,
    readonly operation: string
  ) {
    super(code === null ? `Feishu ${operation} failed` : `Feishu ${operation} failed (${code})`)
  }
}

export function feishuApiCode(error: unknown): number | null {
  return error instanceof FeishuApiError ? error.code : null
}

export function describeFeishuFailure(error: unknown): string {
  if (error instanceof FeishuApiError) {
    return `api ${error.operation} code ${error.code ?? 'none'}`
  }
  return error instanceof Error ? error.message : String(error)
}

import { createReadStream } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Client } from '@larksuiteoapi/node-sdk'
import { z } from 'zod'
import { sanitizeAgentSessionAttachmentName } from '../../shared/agent-session/agent-session-attachments'
import { FeishuApiError, FeishuUploadPermissionError } from './feishu-transport'

/** The SDK's multipart encoder gets the file part's filename from the stream path, so the bytes
 *  go through a file. A failed upload is reported with Feishu's code. */
export async function uploadFeishuAttachment(
  client: Client,
  signal: AbortSignal,
  quiet: (error: Error) => void,
  kind: 'file' | 'image',
  name: string,
  bytes: Uint8Array
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'orca-feishu-'))
  try {
    const path = join(dir, sanitizeAgentSessionAttachmentName(name))
    await writeFile(path, bytes, { mode: 0o600, signal })
    const file = createReadStream(path, { signal })
    const closed = new Promise<void>((resolve) => file.once('close', resolve))
    file.on('error', quiet)
    try {
      if (kind === 'image') {
        const result = await client.im.v1.image.create({
          data: { image_type: 'message', image: file }
        })
        return z.object({ image_key: z.string().regex(/^img_[a-zA-Z0-9_-]+$/) }).parse(result)
          .image_key
      }
      const result = await client.im.v1.file.create({
        data: { file_type: 'stream', file_name: name, file }
      })
      return z.object({ file_key: z.string().regex(/^file_[a-zA-Z0-9_-]+$/) }).parse(result)
        .file_key
    } catch (error) {
      if (uploadCode(error) === 99991672) {
        throw new FeishuUploadPermissionError()
      }
      throw new FeishuApiError(uploadCode(error), 'POST')
    } finally {
      file.destroy()
      await closed
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function uploadCode(error: unknown): number | null {
  return (
    z.object({ response: z.object({ data: z.object({ code: z.number() }) }) }).safeParse(error).data
      ?.response.data.code ?? null
  )
}

import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { SessionId } from './structured-agent-session-identifiers'

/** A side question on a chat: one question, answered once. */
export const BtwParams = lazyZodSchema(() =>
  z.object({
    sessionId: SessionId,
    question: z.string().trim().min(1).max(16_000)
  })
)

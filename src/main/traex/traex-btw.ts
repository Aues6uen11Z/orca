import { errorMessage } from '#shared/errors/error-message'
import { traexRecord, traexText } from './traex-protocol'
import type { AgentSessionBtwResult } from '#shared/agent-session/conversation-context/agent-session-btw'
import type { TraexSession } from './traex-session'

type Flight = {
  turnId: string
  text: string
  settle: (result: AgentSessionBtwResult) => void
}

/** The thread's side questions: one at a time, each a single answer without tools that never
 *  enters the thread's history, so it may be asked while a turn runs. */
export class TraexBtw {
  private starting = false
  private flight: Flight | null = null
  constructor(private readonly session: TraexSession) {}

  /** True for a notification of the side question in flight. */
  observe(method: string, value: unknown): boolean {
    const flight = this.flight
    if (!flight || !method.startsWith('turn/btw/')) {
      return false
    }
    const params = traexRecord(value)
    if (traexText(params.turnId) !== flight.turnId) {
      return false
    }
    if (method === 'turn/btw/delta') {
      flight.text += traexText(params.delta) ?? ''
    } else if (method === 'turn/btw/completed') {
      flight.settle({ answer: traexText(params.answer) ?? flight.text })
    } else if (method === 'turn/btw/failed') {
      const error = traexRecord(params.error)
      flight.settle({
        refused:
          traexText(params.message) ??
          traexText(error.message) ??
          'TRAE CLI could not answer the side question.'
      })
    }
    return true
  }

  async ask(question: string, signal?: AbortSignal): Promise<AgentSessionBtwResult> {
    if (this.starting || this.flight) {
      return { refused: 'A side question is already being answered.' }
    }
    const session = this.session
    const threadId = session.threadId
    if (session.ended || !threadId) {
      return { refused: 'Send a message in this chat before asking a side question.' }
    }
    let answer: Promise<AgentSessionBtwResult> | undefined
    this.starting = true
    try {
      await session.connection.request(
        'turn/btw',
        { threadId, question },
        {
          timeoutMs: null,
          onReply: (reply) => {
            const turnId = traexText(traexRecord(reply).turnId)
            // Side-question frames may follow the reply in the same stdout chunk.
            if (turnId) {
              answer = this.collect(threadId, turnId, signal)
            }
          }
        }
      )
    } catch (error) {
      return { refused: errorMessage(error) }
    } finally {
      this.starting = false
    }
    return answer ?? { refused: 'TRAE CLI did not start the side question.' }
  }

  private collect(
    threadId: string,
    turnId: string,
    signal: AbortSignal | undefined
  ): Promise<AgentSessionBtwResult> {
    return new Promise<AgentSessionBtwResult>((resolve) => {
      const settle = (result: AgentSessionBtwResult): void => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        if (this.flight === flight) {
          this.flight = null
        }
        resolve(result)
      }
      const flight: Flight = { turnId, text: '', settle }
      const onAbort = (): void => {
        void this.session.connection
          .request('turn/btw/cancel', { threadId, turnId })
          .catch(() => undefined)
        settle({ refused: 'The side question was cancelled.' })
      }
      const timer = setTimeout(
        () => settle({ refused: 'TRAE CLI did not answer the side question in time.' }),
        10 * 60_000
      ).unref()
      this.flight = flight
      signal?.addEventListener('abort', onAbort, { once: true })
      if (signal?.aborted) {
        onAbort()
      }
    })
  }

  /** The session ended under a question in flight. */
  end(reason: string): void {
    this.flight?.settle({ refused: reason })
  }
}

const sideQuestions = new WeakMap<TraexSession, TraexBtw>()

/** The session's side questions; one keeper per live TRAE CLI session. */
export function traexBtw(session: TraexSession): TraexBtw {
  let btw = sideQuestions.get(session)
  if (!btw) {
    btw = new TraexBtw(session)
    sideQuestions.set(session, btw)
  }
  return btw
}

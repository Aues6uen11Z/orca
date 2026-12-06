import { expect, it } from 'vitest'
import { readTraexThreadHistory, readTraexTurns } from './traex-thread-history'

function pagedConnection<T extends { id: string }>(
  turns: T[],
  onParams: (params: Record<string, unknown>) => void
) {
  return {
    request: async (_method: string, params: Record<string, unknown>) => {
      onParams(params)
      const from = Number(params.cursor ?? 0)
      const page = turns.slice(from, from + Number(params.limit))
      return {
        data: page,
        nextCursor: from + page.length < turns.length ? String(from + page.length) : null
      }
    }
  }
}

it('shrinks and grows history pages by the bytes the last page returned', async () => {
  const big = 'x'.repeat(1.5 * 1024 * 1024)
  const turns = [
    ...Array.from({ length: 25 }, (_, id) => ({
      id: `big-${id}`,
      status: 'completed',
      items: [{ id: `item-${id}`, type: 'commandExecution', output: big }]
    })),
    ...Array.from({ length: 125 }, (_, id) => ({ id: `small-${id}`, status: 'completed' }))
  ]
  const limits: unknown[] = []
  const connection = pagedConnection(turns, (params) => limits.push(params.limit))

  const read = await readTraexTurns(connection, 'thread', () => {})

  expect(limits).toEqual([20, 5, 5, 100, 100])
  expect(read.map((turn) => turn.id)).toEqual(turns.map((turn) => turn.id))
})

it('reads every turn as a summary and the newest in full until the byte budget is spent', async () => {
  const output = 'x'.repeat(1.5 * 1024 * 1024)
  const turns = Array.from({ length: 60 }, (_, id) => ({ id: `turn-${id}`, status: 'completed' }))
  const views: string[] = []
  const connection = {
    request: async (_method: string, params: Record<string, unknown>) => {
      const from = Number(params.cursor ?? 0)
      const view = String(params.itemsView)
      const direction = String(params.sortDirection)
      const limit = Number(params.limit)
      views.push(`${view}:${direction}:${limit}`)
      const ordered = direction === 'desc' ? turns.toReversed() : turns
      const page = ordered.slice(from, from + limit).map((turn) => ({
        ...turn,
        items: [
          {
            id: `${turn.id}-item`,
            type: 'commandExecution',
            ...(view === 'full' ? { output } : {})
          }
        ]
      }))
      return {
        data: page,
        nextCursor: from + page.length < turns.length ? String(from + page.length) : null
      }
    }
  }

  const read = await readTraexThreadHistory(connection, 'thread', () => {})

  expect(views.slice(0, 2)).toEqual(['summary:asc:20', 'summary:asc:100'])
  expect(views.slice(2)).toEqual([
    'full:desc:20',
    'full:desc:5',
    'full:desc:5',
    'full:desc:5',
    'full:desc:5',
    'full:desc:5'
  ])
  expect(read.map((turn) => turn.id)).toEqual(turns.map((turn) => turn.id))
  expect(read.filter((turn) => turn.summaryOnly).map((turn) => turn.id)).toEqual(
    turns.slice(0, 15).map((turn) => turn.id)
  )
  expect(read[0]!.items?.[0]).toEqual({ id: 'turn-0-item', type: 'commandExecution' })
  expect(read.at(-1)!.items?.[0]).toEqual({ id: 'turn-59-item', type: 'commandExecution', output })
})

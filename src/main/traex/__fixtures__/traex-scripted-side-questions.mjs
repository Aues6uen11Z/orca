export function answerTraexSideQuestion(id, params, threadId) {
  if (params.threadId !== threadId || params.question !== 'What is the context mode?') {
    return `${JSON.stringify({ id, error: { code: -32602, message: 'Invalid side question' } })}\n`
  }
  const turnId = 'side-turn'
  const frames = [
    { id, result: { turnId } },
    {
      method: 'turn/btw/delta',
      params: { threadId, turnId, delta: 'Context mode sets the context size.' }
    },
    { method: 'turn/btw/completed', params: { threadId, turnId } }
  ]
  return `${frames.map((frame) => JSON.stringify(frame)).join('\n')}\n`
}

import type { FeishuCardData } from './feishu-card-data'

type CardElement = Record<string, unknown>

export function prose(content: string): CardElement {
  return content.includes('![') || /<img\b/i.test(content)
    ? { tag: 'div', text: { tag: 'plain_text', content } }
    : { tag: 'markdown', content }
}
export function feishuResponseText(data: FeishuCardData): string {
  const response = data.response!
  const baseline =
    response.baseline?.turnItemId === response.native?.turnItemId ? response.baseline : undefined
  const previousMessages = [
    ...(response.history ?? []).filter((turn) => turn.turnItemId === response.native?.turnItemId),
    ...(baseline ? [baseline] : [])
  ].flatMap((turn) => turn.messages)
  const texts = [
    ...response.progress
      .filter(
        (entry) => !response.history?.some((turn) => turn.messages.some((m) => m.id === entry.id))
      )
      .map((entry) => entry.text),
    ...(response.native?.messages ?? []).flatMap((entry) => {
      const trimmed = entry.text.trim()
      // The journal's final prose concatenates the turn's assistant messages, preamble included.
      if (
        (response.final !== undefined && response.final.trim().includes(trimmed)) ||
        (entry === response.native?.messages.at(-1) && response.final?.startsWith(`${trimmed}\n\n`))
      ) {
        return []
      }
      const before = previousMessages.findLast((m) => m.id === entry.id)?.text
      const text =
        before && entry.text.startsWith(before) ? entry.text.slice(before.length) : entry.text
      return text.trim() ? [text] : []
    })
  ]
  if (response.final) {
    texts.push(response.final)
  }
  return [...new Set(texts)].join('\n\n')
}
/** A response card is posted once the turn settles; until then the message's reaction is the progress signal. */
export function feishuResponseSettled(data: FeishuCardData): boolean {
  const response = data.response
  return Boolean(
    response &&
    (response.phase === 'stopped' ||
      (response.final !== undefined && !response.workersRunning) ||
      response.supersededBy ||
      response.question?.pending)
  )
}
export function feishuResponseCard(data: FeishuCardData, streaming = false) {
  const response = data.response!
  const cancelled = response.phase === 'stopped'
  const complete = cancelled || (response.final !== undefined && !response.workersRunning)
  const superseded = Boolean(response.supersededBy)
  const waiting = Boolean(response.question?.pending) && !superseded
  const stopped = complete || superseded || waiting
  const text = feishuResponseText(data)
  const elements: CardElement[] = []
  const history = [
    ...new Set(
      (response.history ?? []).flatMap((turn) =>
        turn.messages.map((entry) => entry.text).filter((text) => text.trim())
      )
    )
  ].join('\n\n')
  if (history) {
    elements.push(prose(history))
  }
  if (stopped) {
    elements.push(
      prose(
        text ||
          (superseded
            ? '后续内容见最新提问下的回复'
            : waiting
              ? '请在选项卡片中回答'
              : cancelled
                ? '已停止'
                : response.phase === 'failed'
                  ? '处理失败'
                  : '已处理')
      )
    )
  } else {
    elements.push({
      ...prose(text || '等待 Agent 生成回复…'),
      element_id: 'answer'
    })
  }
  const question = response.question
  if (question?.inline && !superseded) {
    const questionElements: CardElement[] = [
      { tag: 'div', text: { tag: 'plain_text', content: question.text ?? '' } }
    ]
    if (question.note) {
      questionElements.push({ tag: 'div', text: { tag: 'plain_text', content: question.note } })
    }
    if (question.pending) {
      for (const [index, option] of (question.options ?? []).entries()) {
        questionElements.push({
          tag: 'button',
          text: { tag: 'plain_text', content: option.label },
          type: index === 0 ? 'primary_filled' : 'default',
          behaviors: [
            {
              type: 'callback',
              value: { orca: 'answer', option: option.id, question: question.id }
            }
          ]
        })
      }
    }
    if (response.continuation && !question.pending) {
      elements.splice(-1, 0, ...questionElements)
    } else {
      elements.push(...questionElements)
    }
  }
  return {
    schema: '2.0',
    config: {
      update_multi: true,
      width_mode: 'default',
      ...(streaming
        ? {
            streaming_mode: !stopped,
            streaming_config: {
              print_frequency_ms: { default: 70 },
              print_step: { default: 1 },
              print_strategy: 'fast'
            }
          }
        : {}),
      summary: { content: (response.final || text || data.text).slice(0, 160) }
    },
    body: { direction: 'vertical', padding: '12px', vertical_spacing: '8px', elements }
  }
}

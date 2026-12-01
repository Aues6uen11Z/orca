import { z } from 'zod'
import type { Binding } from './feishu-binding'
import type { FeishuStore } from './feishu-store-ops'
import type { FeishuCardRow } from './feishu-card-store'
import type { FeishuCardData } from './feishu-card-data'
import type { FeishuTransport } from './feishu-transport'
import { replyFeishu } from './feishu-replies'
import { feishuResponseCard, feishuResponseText } from './feishu-response-render'
import {
  streamCardContent,
  updateCardKitCard,
  setCardStreamingMode,
  type CardKitRequest
} from './upstream/cardkit-transport'

export class FeishuCardKit {
  private readonly sent = new Map<string, { layout: string; text: string; complete: boolean }>()
  constructor(
    private readonly store: FeishuStore,
    private readonly b: Binding,
    private readonly api: () => Promise<Pick<FeishuTransport, 'request' | 'reply'>>
  ) {}
  private request: CardKitRequest = async (method, path, data) => {
    await (await this.api()).request(method, path, undefined, data)
  }
  async write(card: FeishuCardRow, data: FeishuCardData, name: string): Promise<string> {
    const content = feishuResponseCard(data, name, true)
    let entity = card.cardkit
    if (!entity) {
      entity = z.object({ data: z.object({ card_id: z.string().regex(/^\d+$/) }) }).parse(
        await (
          await this.api()
        ).request('POST', '/open-apis/cardkit/v1/cards', undefined, {
          type: 'card_json',
          data: JSON.stringify(content)
        })
      ).data.card_id
      await this.store.cardkit(this.b.account, card.id, entity)
    }
    const sequence = () => this.store.cardSequence(this.b.account, card.id)
    const complete =
      data.response?.phase === 'stopped' ||
      (data.response?.final !== undefined && !data.response.workersRunning) ||
      Boolean(data.response?.supersededBy) ||
      Boolean(data.response?.question?.pending)
    const text = feishuResponseText(data)
    // Layout changes replace the card; ordinary token updates touch only the answer element.
    const layout = JSON.stringify({
      tools: data.response?.native?.tools,
      trace: data.response?.native ? undefined : data.response?.trace,
      complete,
      workersRunning: data.response?.workersRunning,
      question: data.response?.question,
      history: data.response?.history,
      answerFormat: text.includes('![') || /<img\b/i.test(text) ? 'plain' : 'markdown',
      hasText: Boolean(text),
      phase: data.response?.phase
    })
    const previous = this.sent.get(card.id)
    if (complete) {
      await setCardStreamingMode(this.request, entity, false, await sequence())
      await updateCardKitCard(this.request, entity, content, await sequence())
    } else if (!previous || previous.layout !== layout) {
      if (!previous || previous.complete) {
        await setCardStreamingMode(this.request, entity, true, await sequence())
      }
      await updateCardKitCard(this.request, entity, content, await sequence())
    } else if (text !== previous.text && text && !text.includes('![') && !/<img\b/i.test(text)) {
      await streamCardContent(this.request, entity, text, await sequence())
    } else if (text !== previous.text) {
      await updateCardKitCard(this.request, entity, content, await sequence())
    }
    this.sent.set(card.id, { layout, text, complete })
    if (this.sent.size > 128) {
      this.sent.delete(this.sent.keys().next().value!)
    }
    return (
      card.message ??
      replyFeishu(
        await this.api(),
        this.b.account,
        card.original,
        card.chat,
        { type: 'interactive', content: { type: 'card', data: { card_id: entity } } },
        `card:${card.id}`
      )
    )
  }
}

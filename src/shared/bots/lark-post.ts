export const LARK_POST_REF = 'feishu:'
export type LarkPostPlaces = {
  bot: { name: string; appId: string }
  chats: { chat_id: string; name: string }[]
}

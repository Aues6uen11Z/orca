import type { ConnectorContextItem } from '../connector-asker-contract'

export function feishuPersonText(id: string | null, name: string | null): string {
  return name && name !== id ? (id ? `${name} (${id})` : name) : (id ?? name ?? 'someone')
}

export function feishuContextPosition(item: ConnectorContextItem): string {
  const ref =
    'messageRef' in item && item.messageRef && /^om_[A-Za-z0-9_-]+$/.test(item.messageRef)
      ? item.messageRef
      : null
  const at =
    'at' in item &&
    item.at !== undefined &&
    Number.isSafeInteger(item.at) &&
    item.at >= 0 &&
    item.at <= 8_640_000_000_000_000
      ? new Date(item.at).toISOString()
      : null
  const parts = [at, ref].filter(Boolean)
  return parts.length ? ` · ${parts.join(' · ')}` : ''
}

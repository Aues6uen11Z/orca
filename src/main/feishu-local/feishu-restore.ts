import { access } from 'node:fs/promises'
import { errnoCodeOrUnknown } from '../../shared/errors/errno-code'
import type { Binding } from './feishu-binding'
import { unsealFeishuCredential } from './feishu-credential'
import type { FeishuStore } from './feishu-store-ops'

/** Restores the scope's saved bindings, dropping those whose bot is gone. */
export async function restoreFeishuBindings(deps: {
  file: string
  scope: string
  stopping: () => boolean
  inbox: FeishuStore
  hasBot: (bot: string) => boolean
  launch: (binding: Binding, secret: string | null) => void
}): Promise<void> {
  try {
    await access(deps.file)
  } catch (error) {
    if (errnoCodeOrUnknown(error) === 'ENOENT') {
      return
    }
    throw error
  }
  if (deps.stopping()) {
    return
  }
  for (const b of await deps.inbox.bindings(deps.scope)) {
    if (deps.stopping()) {
      return
    }
    const secret = unsealFeishuCredential(await deps.inbox.credential(b.account))
    if (deps.stopping()) {
      return
    }
    if (deps.hasBot(b.bot)) {
      deps.launch(b, secret)
    } else {
      await deps.inbox.remove(deps.scope, b.bot, b.account)
    }
  }
}

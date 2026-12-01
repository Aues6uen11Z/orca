import { randomUUID } from 'node:crypto'
import type Database from '../sqlite/sync-database'
import type { FeishuMessage, FeishuProfile } from './feishu-cli'
import { binding, type Binding } from './feishu-binding'

export class FeishuBindingStore {
  constructor(private readonly db: Database.Database) {}
  bindings(scope: string): Binding[] {
    return this.db
      .prepare(
        'SELECT account,bot,CASE WHEN sealed_secret IS NULL THEN profile END AS profile,app,owner,chat,pairedAt FROM bindings WHERE scope=?'
      )
      .all(scope)
      .map((row) => binding.parse(row))
  }
  add(
    scope: string,
    bot: string,
    setup: FeishuProfile | { appId: string; sealedSecret: string }
  ): Binding {
    const sealed = 'sealedSecret' in setup ? setup.sealedSecret : null
    if (sealed === '') {
      throw new Error('Missing sealed Feishu credential')
    }
    const b = {
      account: `local-feishu/${randomUUID()}`,
      bot,
      profile: 'name' in setup ? setup.name : null,
      app: setup.appId,
      owner: null,
      chat: null,
      pairedAt: null
    }
    this.db
      .prepare(
        'INSERT INTO bindings(account,scope,bot,profile,app,sealed_secret) VALUES(?,?,?,?,?,?)'
      )
      .run(b.account, scope, bot, b.profile ?? b.app, b.app, sealed)
    return b
  }
  credential(account: string): string | null {
    const value = this.db
      .prepare('SELECT sealed_secret FROM bindings WHERE account=?')
      .get(account)?.sealed_secret
    return typeof value === 'string' ? value : null
  }
  remove(scope: string, bot: string, account: string): void {
    this.db
      .prepare('DELETE FROM bindings WHERE scope=? AND bot=? AND account=?')
      .run(scope, bot, account)
  }
  pair(scope: string, b: Binding, m: FeishuMessage): boolean {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const { changes } = this.db
        .prepare(
          'UPDATE bindings SET owner=?,chat=?,pairedAt=? WHERE scope=? AND account=? AND owner IS NULL'
        )
        .run(m.sender_id, m.chat_id, Number(m.create_time), scope, b.account)
      if (changes) {
        this.db
          .prepare('INSERT INTO inbox(account,mid,event) VALUES(?,?,?)')
          .run(b.account, m.message_id, m.event_id)
      }
      this.db.exec('COMMIT')
      return Boolean(changes)
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}

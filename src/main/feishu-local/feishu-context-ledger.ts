import type Database from '../sqlite/sync-database'
import type { ConnectorContextItem } from '../../shared/connector-asker-contract'

export class FeishuContextLedger {
  constructor(private readonly db: Database.Database) {
    db.exec(`CREATE TABLE IF NOT EXISTS feishu_context_seen(
      account TEXT NOT NULL REFERENCES bindings(account) ON DELETE CASCADE,
      session TEXT NOT NULL,mid TEXT NOT NULL,PRIMARY KEY(account,session,mid))`)
  }
  fresh(
    account: string,
    session: string,
    context: readonly ConnectorContextItem[]
  ): ConnectorContextItem[] {
    const seen = this.db.prepare(`SELECT 1 FROM feishu_context_seen WHERE account=? AND session=?
      AND (mid=? OR mid=(SELECT original FROM feishu_routes WHERE account=? AND mid=?)) LIMIT 1`)
    return context.filter(
      (item) =>
        !('messageRef' in item) ||
        !item.messageRef ||
        !seen.get(account, session, item.messageRef, account, item.messageRef)
    )
  }
  delivered(
    account: string,
    session: string,
    mid: string,
    context: readonly ConnectorContextItem[]
  ): void {
    const add = this.db.prepare(
      'INSERT OR IGNORE INTO feishu_context_seen(account,session,mid) VALUES(?,?,?)'
    )
    this.db.exec('BEGIN IMMEDIATE')
    try {
      add.run(account, session, mid)
      for (const item of context) {
        if ('messageRef' in item && item.messageRef) {
          add.run(account, session, item.messageRef)
        }
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}

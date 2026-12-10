import type Database from '../sqlite/sync-database'

export class FeishuBotTurns {
  constructor(private readonly db: Database.Database) {
    db.exec(`CREATE TABLE IF NOT EXISTS feishu_bot_turns(
      account TEXT NOT NULL REFERENCES bindings(account) ON DELETE CASCADE,
      external TEXT NOT NULL, started INTEGER NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(account,external))`)
  }
  admit(account: string, external: string, bot: boolean, now: number): boolean {
    if (!bot) {
      this.db
        .prepare('DELETE FROM feishu_bot_turns WHERE account=? AND external=?')
        .run(account, external)
      return true
    }
    const row = this.db
      .prepare('SELECT started,count FROM feishu_bot_turns WHERE account=? AND external=?')
      .get(account, external)
    const fresh = !row || now - Number(row.started) >= 30 * 60_000
    const count = fresh ? 0 : Number(row.count)
    if (count >= 8) {
      return false
    }
    this.db
      .prepare(
        'INSERT OR REPLACE INTO feishu_bot_turns(account,external,started,count) VALUES(?,?,?,?)'
      )
      .run(account, external, fresh ? now : row!.started, count + 1)
    return true
  }
}

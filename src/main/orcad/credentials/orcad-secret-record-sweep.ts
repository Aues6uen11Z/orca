import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import process from 'node:process'
import { isProcessAlive } from '../../daemon/endpoint/identity/daemon-process-inspection'

/** Sweep only this machine's dead-writer staging files; NFS peer PIDs cannot be judged locally. */
export function sweepStaleRecordStaging(statePath: string): void {
  const dir = dirname(statePath)
  const prefix = `${basename(statePath)}.`
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return
  }
  const uid = typeof process.getuid === 'function' ? process.getuid() : null
  for (const name of names) {
    const pid = name.startsWith(prefix)
      ? /^(\d+)\.[0-9a-f]{8}\.staging$/.exec(name.slice(prefix.length))?.[1]
      : undefined
    if (!pid || Number(pid) === process.pid || isProcessAlive(Number(pid))) {
      continue
    }
    const path = join(dir, name)
    try {
      const stat = lstatSync(path)
      if (stat.isFile() && (uid === null || stat.uid === uid)) {
        rmSync(path, { force: true })
      }
    } catch {}
  }
}

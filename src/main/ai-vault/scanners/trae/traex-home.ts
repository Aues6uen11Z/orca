import { homedir } from 'node:os'
import { join } from 'node:path'

/** Where this TRAE CLI keeps its private state; session discovery reads it without the launch graph. */
export function traexPrivateHome(env: NodeJS.ProcessEnv): string {
  const home = env.HOME ?? env.USERPROFILE ?? homedir()
  return env.TRAECLI_HOME?.trim() || join(env.TRAE_HOME?.trim() || join(home, '.trae'), 'cli')
}

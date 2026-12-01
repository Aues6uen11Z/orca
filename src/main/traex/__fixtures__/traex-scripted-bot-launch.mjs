export function assertTraexBotLaunch(params) {
  if (!String(params.cwd).endsWith('bot-contract')) {
    return
  }
  if (
    params.developerInstructions !== 'Bot instructions' ||
    params.config?.['mcp_servers.docs.command'] !== 'npx' ||
    params.config?.['shell_environment_policy.set.ORCA_BOT_TOOLS_TOKEN'] !== 'bot-token'
  ) {
    throw new Error('Missing bot launch configuration')
  }
}

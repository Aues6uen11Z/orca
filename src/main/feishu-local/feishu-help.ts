export function feishuHelp(owner: boolean, group: boolean): string {
  return [
    '**可用命令**',
    '`/help`：查看命令帮助。',
    '`/model`：查看可用模型。',
    '`/status`：查看当前对话的模型和状态。',
    ...(owner || !group
      ? [
          '`/model 模型`：切换当前对话的模型。',
          '`/stop`：停止当前对话的任务。',
          '`/new`：开始新的对话，原对话保留在历史记录中。'
        ]
      : ['群聊中的切换模型、停止任务和新建对话由机器人的所有者操作。']),
    ...(owner
      ? [
          '',
          '**所有者命令**',
          '`/lark-login`：获取 lark-cli 的私聊授权链接。',
          '`/grant @某人`、`/grant all`：授权本群成员或全群提问。',
          '`/revoke @某人`、`/revoke all`：撤销本群的对应权限。',
          '`/grant p2p @某人`、`/revoke p2p @某人`：授权或撤销私聊权限，可在私聊或群聊中使用。',
          '群聊授权只对本群生效；私聊授权不绑定群聊。'
        ]
      : []),
    '',
    group ? '群聊中使用命令和话题续聊都需要 @机器人。' : '私聊中可以直接发送消息和命令。',
    '`/model` 和 `/status` 在已有对话中使用。'
  ].join('\n')
}

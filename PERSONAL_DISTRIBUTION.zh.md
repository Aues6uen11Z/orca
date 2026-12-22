# 个人分发版本

`main` 是自管理的 Orca 分发分支。`upstream/main` 是上游分支，功能分支仍然适合提交聚焦的 PR。

## 同步上游

```bash
git fetch upstream main
git switch main
git merge --no-ff upstream/main
pnpm install:release
pnpm -C mobile install --frozen-lockfile
ORCA_CODE_QUALITY_BASE=upstream/main pnpm check:changed --base=upstream/main --maxWorkers=2 --timeout=12
```

已发布分支使用 merge 而不是 rebase。在本 checkout 中保持 `rerere.enabled=true` 和 `merge.conflictStyle=zdiff3`，以便复用重复出现的冲突解决方案。

本地检查使用 `src/shared/node-runtime/node-runtime-pin.ts` 中指定的 Node 版本，与随包发布的运行时保持一致。在 Apple Silicon 上，`node config/scripts/orcad-distribution/prebuilds/pinned-node-downloads.mjs darwin-arm64` 会打印已验证的可执行文件路径；检查进程运行时把该文件所在目录放在 `PATH` 最前面。

测试和检查的子进程使用空的全局 Git 配置，并移除会话注入的 `GIT_CONFIG_PARAMETERS`、`GIT_CONFIG_COUNT`、`GIT_CONFIG_KEY_*` 和 `GIT_CONFIG_VALUE_*`，让合成的 Git 仓库使用测试夹具自己的配置。真实的 commit 和 push 仍使用会话正常的 Git 配置和 hooks。

## 个人集成

- Trae 通过专用的 app-server 适配器支持原生聊天和 Bots。
- 飞书只使用官方 Lark 连接器（`src/main/lark`）这一套实现。个人新增：区分私聊和群聊的权限控制及 `/grant` `/revoke`、按应用的新会话默认模型、群聊会话模式选择（每次 @ 新开话题或群顶层消息共用一个会话）、`/help` `/model` `/status` `/stop` `/new` 命令、lark-cli 身份自动配置与授权、`orca feishu post/chats`，以及话题内停止跟进/静音。

在 **Bots → Connectors → Feishu / Lark** 中扫描二维码或填写已有应用的凭据，然后用你自己的账号在私聊中发送配对码。如果租户忽略了预选的权限，请到开发者后台开启长连接、消息接收和卡片操作回调，然后发布版本。连接器卡片中可管理群聊和私聊权限（Who can ask）、**新会话默认模型**、群聊会话模式和 lark-cli 授权。默认模型只影响从飞书新开的会话，与主聊天模型独立。群顶层消息需要 @机器人，话题内可直接回复继续。`/model` 列出或切换当前会话模型，`/status` 查看模型和上下文用量，`/stop` 停止当前任务，`/new` 开始新对话；这些命令都在原处回复，不会唤醒 agent。Bot 的 lark-cli 身份会在连接时自动创建，并私聊发送授权链接；连接器卡片中可以重新发送。运行 Bot 的主机必须保持在线。本地和配对服务器的 Worker 使用原生运行时记录和等待状态边界。失去联系时，在原生超时之前会保持等待状态；完成报告需要经过验证的启动回执。

## 构建远程运行时模板

推送已验证的 `main` commit 会运行 `personal-orcad-template.yml`。它复用 Orca 的模板资格校验 workflow，并使用个人目标配置：Mac ARM（`darwin-arm64`）和 Linux x64（`linux-x64-glibc`）。Mac ARM 持久化测试和 Linux x64 glibc-floor 测试通道会验证实际发布的两个 slot；Windows、Mac Intel、Linux ARM、musl 和 glibc 2.17 通道会跳过。模板组装和打包文件校验要求恰好包含这两个目标。缓存 key 会区分个人模板和全平台模板。上游 workflow 的默认配置保留所有平台。

下载该 commit 对应成功运行产生的 artifact：

```bash
gh run list --repo Aues6uen11Z/orca --workflow personal-orcad-template.yml --branch main --limit 5
gh run download RUN_ID --repo Aues6uen11Z/orca --name personal-orcad-template --dir out/orcad-template
```

该 artifact 包含 `.personal-source-commit`。打包流程会拒绝缺失或过期的模板，避免桌面构建悄悄带上不匹配的远程运行时。

同一次运行随后会构建已签名的 macOS 应用：macOS job 下载已标记的模板，把 `CSC_LINK`、`CSC_KEY_PASSWORD` 和 `CSC_NAME` secrets 中的自签名 `Orca Personal` 身份导入临时 keychain，运行 `build:personal:mac`，然后上传 arm64 dmg、mac zip 及其 blockmap 和 `latest-mac.yml`。Windows job 使用 owner 证书构建已签名的 x64 安装包。publish job 随后把 `personal-<commit>` 发布为 fork 最新的 GitHub Release，包含 arm64 dmg、mac zip 及其 blockmap 和 `latest-mac.yml`、Windows setup exe 及其 blockmap、`stable.yml` 和签名证书。只保留最新的三个个人 release。macOS 应用只构建 Apple Silicon 版本；x64 slice 的打包终端探测需要 Rosetta，无法在 CI runner 上完成。

## 应用内更新

个人构建的版本（`2.0.0-personal.<timestamp>.<commit>`）永远不会匹配官方 release tag，因此它的 updater 会从 fork 最新的 Release 读取 `latest-mac.yml` 或 `stable.yml`，而不是从官方仓库读取。**Check for Updates** 会提供最新的 CI 构建；由于每次构建都使用同一个签名身份，安装后可以持续正常更新；macOS 也会为该身份保留辅助功能和屏幕录制权限。首次安装仍需在 Gatekeeper 中右键打开，因为证书是自签名的且未 notarize。

发布门禁会用固定的 `Orca Personal` 证书要求校验应用、Computer Use helper 和 Agents helper。它会拒绝 ad hoc 的 `cdhash` 要求以及非预期的签名证书。之前由 ad hoc helper 留下的 macOS 权限，需要对 `/Applications/Orca.app/Contents/Resources/Orca Computer Use.app` 重新批准一次；之后使用已签名构建会保持该 helper 的 designated requirement。请保持 CI 中的签名证书和私钥稳定。轮换证书需要显式修改固定值，并重新完成本地隐私权限批准。

在 macOS 26 上，辅助功能权限归属于嵌套的 Computer Use helper，而屏幕录制权限归属于外层 Orca 应用。请在辅助功能中批准该 helper，并在“屏幕与系统音频录制”中批准 `/Applications/Orca.app`。仅启用 Computer Use 条目不会授予 Orca 屏幕录制权限。权限助手会使用对应的应用作为拖拽目标；重置 Computer Use 权限也会清除外层应用的屏幕录制记录。

## 构建 macOS

首次构建前或 lockfile 变化后安装依赖：

```bash
pnpm install --frozen-lockfile
pnpm -C mobile install --frozen-lockfile
pnpm build:personal:mac
```

该包会构建上游 macOS 分发配置的架构，带 `personal` 版本后缀，并让自动和手动更新检查避开官方 Orca 更新源。更新时安装更新的个人构建即可。

## 验证与回滚

在把某个构建作为日常使用版本之前：

- 打开本地和配对的 Linux workspace；
- 创建、恢复、fork 和回退 Trae 聊天；
- 验证模型、推理强度、Standard/Max、队列、审批、recap、goals 和子任务；
- 重启桌面应用和托管的远程运行时；
- 保留上一个安装包，并备份本地和远程的 Orca 状态。

不要让官方桌面构建和个人构建交替管理同一个远程运行时。要么只使用个人构建作为唯一管理者，要么隔离它们的远程数据根目录。

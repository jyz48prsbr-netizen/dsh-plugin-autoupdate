# dsh-plugin-autoupdater

DeepSeek Harness 插件：**两步式手动更新**。侧栏底部文字按钮「更新」——先检查，再决定装不装——绝不后台自动更新。

## 功能

- 🔘 **文字按钮**：侧栏底部一个简洁的「更新」文字按钮（非图标、无浮层）。
- 🔍 **第一步 · 检查**：点击「更新」→ 检查所有插件 → 显示"发现 N 个更新"或"已是最新"。
- ✅ **第二步 · 安装**：检查后出现「全部安装」按钮，点了才真正安装全部更新。
- 🎯 **两步分离**：检查和安装分开，你掌控安装时机；绝不后台自动更新。
- ⚙️ **设置页**：设置 → 插件更新，查看模式/间隔/通知/排除，刷新状态。
- 🛡 **安全**：更新走官方 `pluginManager.updateBundle`；只装最近扫描过的包（fail-closed）；不更新自身、不碰 dshmarket、不动 git/tarball/本地 link 插件。
- 💰 免费、纯本地、无云端。

## 使用

1. 打开 DSH，点侧栏底部文字按钮「更新」。
2. 等待检查完成 → 看到"发现 N 个更新"。
3. 点「全部安装」→ 装完提示"重启 DSH 生效"。
4. **重启 DSH** 后新代码生效。
5. 想看检查间隔/通知/排除列表：设置 → 插件更新。

## 配置（写在插件行的 `config`）

| 项 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | 关掉后不扫描也不显示徽章 |
| `autoInstall` | `false` | 1.1.0 起默认手动；即使设 true 也不会后台装，安装只由点击触发 |
| `allowPrerelease` | `false` | 是否计入预发布版本 |
| `intervalHours` | `12` | 后台扫描间隔（只刷新徽章，不安装） |
| `exclude` | `['dshmarket']` | 排除的包名 |
| `notify` | `true` | 安装后发 macOS 通知 |

## 安装

插件市场搜索 `dsh-plugin-autoupdater`，或 CLI：

```sh
dsh plugin --profile desktop add dsh-plugin-autoupdater
```

需要 DSH >= 0.3.0-rc.1。

## 许可

MIT · 作者：口口口口亦大

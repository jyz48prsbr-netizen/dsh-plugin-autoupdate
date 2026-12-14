# dsh-plugin-autoupdater

DeepSeek Harness 插件：**手动式插件更新管理器**。侧栏底部徽章实时显示可用更新数量，点击即检查并安装——不再后台自动更新，避免"用着用着突然自动更新"。

## 功能

- 🔔 **侧栏徽章**：侧栏底部「↻」按钮带红圈数字，第一时间看到有几个插件可更新；无更新时灰显。
- 🖱 **一键更新**：点击徽章 = 检查 + 安装所有兼容更新，完成后系统通知提示重启生效。
- ⚙️ **设置页**：设置 → 插件更新，查看更新模式/检查间隔/通知/排除列表，手动检查或安装。
- 🛡 **安全**：更新走官方 `pluginManager.updateBundle`，兼容性检查/写锁/失败回滚由管理器负责；不更新自身、不碰 dshmarket、不动 git/tarball/本地 link 插件。
- 💰 免费、纯本地、无云端。

## 使用

1. 打开 DSH，看侧栏底部「↻」按钮：红圈数字 = 可更新数量。
2. 点击它 → 自动检查并安装 → 系统通知结果。
3. **重启 DSH** 后新代码生效。
4. 想调整检查间隔/通知：设置 → 插件更新。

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

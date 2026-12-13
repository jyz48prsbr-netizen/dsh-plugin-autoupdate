# 更新记录 / Changelog

本文件记录 `dsh-plugin-autoupdater` 的版本变更。

## 1.0.2 (2026-12-13)

**变更**

- 新增 DSH 版本声明 `engines.dsh` 与 `dsh.compatibility.dsh`：`>=0.2.0-rc.1 <0.4.0-0`，支持 DSH 0.3.x。
- 功能代码无变更；仅补齐兼容性声明以便版本管理。

## 1.0.1 (2026-12-06)

首个发布到 npm registry 的版本。

**包名变更**

原 npm 包名 `dsh-plugin-autoupdate` 已被他人占用（`publieople`，2026-10-14 发布）。因此改用 `dsh-plugin-autoupdater`，只多一个字母，语义从「自动更新」变为「自动更新器」，对本插件反而更贴切。

**未受影响的部分**

- GitHub 仓库仍为 `dsh-plugin-autoupdate`，URL 不变
- 插件内部标识 `export const name = 'plugin-autoupdate'` 不变

**必须同步的改动**

`index.js` 的 `SELF` 常量（用于把本插件排除在更新列表之外，避免运行中把自己卸载）已同步改为新包名。它比对的 `bundle.name` 就是包名，漏改会导致插件尝试更新自身。

**其他变更**

- 补齐包元数据：`author`、`homepage`、`bugs`、`publishConfig`
- `README.md` 与 `CHANGELOG.md` 纳入发布文件白名单

功能代码与 1.0.0 一致。

## 1.0.0

- 启动后 60 秒首次检查，之后每 12 小时一次（可配置）
- 仅更新已启用、从注册表安装、可加载的插件包，绝不更新自身
- 默认选择最新兼容的非预发布版本
- 记录日志到 `<profile>/.plugin-autoupdate/log.ndjson`
- 可配置排除列表（默认排除 `dshmarket`）

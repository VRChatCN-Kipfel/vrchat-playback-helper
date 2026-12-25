# VRChat 播放小助手（VRChat Playback Helper）

面向 VRChat 玩家与地图作者的跨浏览器 Manifest V3 扩展（支持 Chrome/Edge `.crx/.zip` 与 Firefox `.xpi`），将视频与音乐链接在本地格式化为 `api.kipfel.link` 播放地址，并支持在用户主动授权后一键推送歌单 / B 站分 P 到自定义世界槽位。

## 解析服务与文档来源

本扩展是基于 [kipfel.link](https://docs.api.vrchat.kipfel.wiki) 公开接口规范编写的配套辅助工具：

- **解析接口**：`https://api.kipfel.link`
- **官方接口文档**：<https://docs.api.vrchat.kipfel.wiki>
- **文档源码仓库**：<https://github.com/xiaoxnmv/docs.api.vrchat>
- **服务引导站**：<https://www.kipfel.wiki/>

> 接口行为、平台支持范围、世界 ID 申请方式及错误码定义均以官方接口文档为准。

## 核心特性

- **默认 `v4` 统一入口**：自动生成 `https://api.kipfel.link/v4/vrc?...&url=<encoded>`（可选切换为 `v1`），保证 `cdn`、`track`、`vocal`、`world` 在前、`url=` 在末尾且完整编码。
- **纯本地优先（零默认外传）**：点击复制按钮、Popup 预览与右键菜单全程在浏览器本地完成 URL 清洗与拼接，不向外部服务器发送任何请求。
- **按需联网（可选权限）**：`https://api.kipfel.link/*` 仅声明在 `optional_host_permissions` 中。只有用户在设置页启用并授权「推送到世界槽位（`/p`）」后，才会在点击推送按钮时发起请求。
- **精准注入，不碰敏感站点**：仅在主流音视频详情页注入轻量化 Shadow DOM 悬浮按钮（支持按站关闭与收起），**不在 YouTube 页面注入任何脚本**（YouTube 链接仍可通过工具栏图标在本地拼接）。
- **三语界面**：支持简体中文（默认）、日本語、English（可跟随浏览器或手动切换）。
- **零外部依赖、源码透明**：无需安装 `node_modules`，无压缩混淆，方便 Firefox AMO 审阅者直接复现构建。

## 环境要求

- Node.js `>= 18.0.0`

## 安装方式

- **Firefox**：在 Releases 下载 `.xpi` 或等待 Firefox Add-ons 商店上架。
- **Edge / Chrome（扩展）**：在 Releases 下载 `*-chrome.zip`，解压后开启开发者模式「加载已解压的扩展程序」；Edge 商店版审核中。
- **油猴脚本（Tampermonkey / Violentmonkey / 脚本猫，推荐给 Chrome 用户免开发者模式安装与自动更新）**：直接安装 [vrchat-playback-helper.user.js](https://github.com/VRChatCN-Kipfel/vrchat-playback-helper/releases/latest/download/vrchat-playback-helper.user.js)。油猴版同样包含右上角可拖动悬浮球（内嵌紧凑设置面板）、详情页内嵌按钮、自定义 `world` ID 推送（`/p`），并额外支持在 YouTube 页面显示悬浮球。

## 命令

```bash
npm run icons            # 生成 16/48/128 PNG 图标（assets/）
npm test                 # 运行 URL 清洗与参数拼接单元测试
npm run build            # 构建 Chrome、Firefox 与油猴脚本
npm run build:chrome     # 仅构建 Chrome / Edge
npm run build:firefox    # 仅构建 Firefox
npm run build:userscript # 仅构建油猴脚本（dist/vrchat-playback-helper.user.js）
npm run pack             # 构建全部目标并打包 .zip / .xpi
```

## 目录结构

```text
vrchat-playback-helper/
├─ manifests/
│  ├─ base.json        # 公共 MV3 配置（含 clipboardWrite / activeTab / storage / contextMenus）
│  ├─ chrome.json      # Chrome 差异（service_worker + offscreen 剪贴板写入）
│  └─ firefox.json     # Firefox 差异（background.scripts + gecko / data_collection_permissions）
├─ _locales/
│  ├─ zh_CN/messages.json
│  ├─ ja/messages.json
│  └─ en/messages.json
├─ src/
│  ├─ shared/          # url-builder / site-rules / storage / i18n / api
│  ├─ background/      # 右键菜单与按需 /p 推送代理
│  ├─ offscreen/       # Chrome Service Worker 剪贴板辅助页
│  ├─ content/         # Shadow DOM 详情页悬浮按钮
│  ├─ popup/           # 工具栏弹窗（任意页面本地格式化）
│  └─ options/         # 设置页（默认参数、world ID、联网权限开关、站点开关）
├─ scripts/            # 纯 Node 图标生成与双端构建/打包脚本
├─ tests/              # node:test 单元测试
├─ PRIVACY.md          # 独立三语隐私政策（可托管至 GitHub 或 Gist 填进商店后台）
└─ STORE_SUBMISSION.md # Chrome Web Store & Firefox AMO 提审说明模板
```

## 相关文档

- 隐私政策：[PRIVACY.md](./PRIVACY.md)
- 商店提审清单：[STORE_SUBMISSION.md](./STORE_SUBMISSION.md)

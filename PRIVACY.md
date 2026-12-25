# Privacy Policy / 隐私政策 / プライバシーポリシー

**Extension Name**: VRChat 播放小助手 / VRChat 再生アシスタント / VRChat Playback Helper  
**Last Updated**: 2026-12-25

---

## 简体中文

1. **默认离线、零数据收集**
   本扩展默认情况下**不向任何外部服务器发送数据**。核心功能（读取当前标签页链接、清洗追踪参数、拼接 `api.kipfel.link` 播放链接并写入剪贴板）全部在你的浏览器本地完成。
   本扩展不收集你的账号信息、Cookie、浏览历史、位置信息或任何使用统计 / 遥测数据。

2. **可选的联网功能（仅用户主动触发）**
   只有当你在设置页中主动开启「推送到世界槽位（`/p`）」、填写你的自定义 `world` ID、并同意浏览器的可选主机权限（`https://api.kipfel.link/*`）后，且仅在你手动点击「推送到世界」按钮时，本扩展才会向 `https://api.kipfel.link/p` 发送：
   - 当前页面的媒体链接（歌单或 B 站视频链接）
   - 你自行配置的自定义 `world` 编号

3. **本地存储**
   你的偏好设置（默认接口版本、音轨模式、人声比例、音乐线路、自定义世界 ID、语言与站点开关）仅保存在浏览器的 `storage.sync` / `storage.local` 中。

4. **权限说明**
   - `activeTab`：仅在你点击扩展图标时读取当前标签页 URL 用于本地格式化。
   - `storage`：在本地保存扩展设置。
   - `contextMenus`：提供右键菜单「复制为 VRChat 播放链接」。
   - `clipboardWrite`：将格式化后的链接写入系统剪贴板。
   - `offscreen`（仅 Chrome/Edge）：用于在 Service Worker 处理右键菜单复制时写入剪贴板。
   - `optional_host_permissions: https://api.kipfel.link/*`：仅在你主动授权并使用「推送到世界槽位」功能时请求。

5. **联系与撤回**
   你随时可以在浏览器扩展管理页面或本扩展设置页撤销 `api.kipfel.link` 的联网权限，或卸载本扩展以删除全部本地设置。

---

## English

1. **Local-Only by Default, Zero Data Collection**
   By default, this extension **does not transmit any data to external servers**. Its core features—reading the active tab URL, stripping tracking parameters, formatting `api.kipfel.link` playback links, and copying them to the clipboard—run strictly inside your browser.
   The extension does not collect accounts, cookies, browsing history, location, or any analytics/telemetry.

2. **Optional Network Feature (Explicit User Action Only)**
   Only after you enable "Push to World Slot (/p)" in Settings, enter your custom `world` ID, grant the optional host permission for `https://api.kipfel.link/*`, and click "Push to World", the extension sends the following to `https://api.kipfel.link/p`:
   - The current media URL (playlist or Bilibili video URL)
   - Your configured custom `world` ID

3. **Local Storage**
   User preferences (default API version, track mode, vocal level, music line, custom world ID, language, and per-site toggles) are stored only in your browser's `storage.sync` / `storage.local`.

4. **Permissions**
   - `activeTab`: Read the active tab URL only when you click the toolbar icon.
   - `storage`: Persist extension preferences locally.
   - `contextMenus`: Provide the right-click "Copy as VRChat Playback Link" action.
   - `clipboardWrite`: Copy formatted links to the system clipboard.
   - `offscreen` (Chrome/Edge only): Write to the clipboard from the MV3 service worker during context-menu actions.
   - `optional_host_permissions: https://api.kipfel.link/*`: Requested only if you explicitly enable and authorize World Slot push.

5. **Revocation**
   You may revoke `api.kipfel.link` access at any time from Settings or your browser's extension management page, or uninstall the extension to clear all local preferences.

---

## 日本語

1. **デフォルトは完全ローカル動作・データ収集なし**
   本拡張機能はデフォルトでは**外部サーバーへ一切データを送信しません**。現在のタブURLの読み取り、トラッキングパラメータの除去、`api.kipfel.link` 再生リンクの生成、クリップボードへのコピーはすべてブラウザ内で完結します。
   アカウント情報、Cookie、閲覧履歴、位置情報、解析・テレメトリデータは収集しません。

2. **任意の通信機能（ユーザー操作時のみ）**
   設定画面で「ワールドスロットへ送信（/p）」を有効化し、カスタムワールドIDを入力して `https://api.kipfel.link/*` の任意権限を許可したうえで、「ワールドへ送信」ボタンを押したときのみ、以下を `https://api.kipfel.link/p` へ送信します：
   - 現在のメディアURL（プレイリストまたは Bilibili 動画URL）
   - ユーザーが設定したカスタムワールドID

3. **ローカル保存**
   設定項目（APIバージョン、トラック、ボーカル比率、音楽ライン、ワールドID、言語、サイト別表示設定）はブラウザの `storage.sync` / `storage.local` にのみ保存されます。

4. **権限について**
   - `activeTab`：ツールバーアイコンをクリックした際のみ現在のタブURLを取得。
   - `storage`：設定のローカル保存。
   - `contextMenus`：右クリックメニューからのリンクコピー機能。
   - `clipboardWrite`：生成したリンクのクリップボード書き込み。
   - `offscreen`（Chrome/Edge のみ）：右クリックコピー時に Service Worker からクリップボードへ書き込むため。
   - `optional_host_permissions: https://api.kipfel.link/*`：ワールド送信機能を有効化する際のみ要求。

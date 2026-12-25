# Store Submission Guide（商店提审材料）

## 1. Chrome Web Store（上传 `dist/vrchat-playback-helper-chrome.zip`）

### Single Purpose（单一用途）
> Formats video and music URLs into `api.kipfel.link` links for use in VRChat video/music players, and optionally pushes supported playlists to the user's own custom VRChat world slot upon explicit click.

### Permission Justifications（权限理由逐项填写）
| Permission | Justification |
|---|---|
| `activeTab` | Reads the current tab's URL only when the user clicks the extension icon, so the popup can format it locally for VRChat playback. |
| `storage` | Stores the user's local preferences (default API version v4/v1, music track/vocal level, optional custom world ID, UI language, and per-site button toggles). |
| `contextMenus` | Adds a right-click menu item ("Copy as VRChat Playback Link") so users can copy a formatted link directly without opening the page. |
| `clipboardWrite` | Writes the locally formatted VRChat playback URL to the user's clipboard after explicit user click or context-menu action. |
| `offscreen` | Used only by the Manifest V3 service worker to copy text to the clipboard when the user triggers the right-click context menu item. |
| `optional_host_permissions: https://api.kipfel.link/*` | Not requested at install time. Requested only if the user explicitly enables "Push to World Slot (/p)" in Settings and grants access, allowing the user to push a playlist/multi-part video URL to their custom VRChat world slot. |

### Privacy Practices（隐私声明）
- **Remote Code**: No — all scripts are bundled locally and readable.
- **Data Usage**: Default mode collects and transmits zero data. If the user opts in to World Slot push, the current URL and user-configured world ID are sent only on click to `https://api.kipfel.link/p`.
- **Privacy Policy URL**: `https://github.com/VRChatCN-Kipfel/vrchat-playback-helper/blob/main/PRIVACY.md`

### 避坑提示
- 商店描述、标题、截图中**不要**出现“下载视频 / 去水印 / 破解 / YouTube 下载”等词汇。
- 强调：**“不下载任何媒体文件，仅格式化 VRChat 播放器链接”**。

---

## 2. Firefox AMO（上传 `dist/vrchat-playback-helper-firefox.xpi`）

### Source Code Review（源码说明）
本扩展 **无外部依赖、无压缩混淆**，但仍建议同时提交项目源码包（排除 `dist/`），并在 *Notes to Reviewer* 中填写：

```text
This extension has zero external npm dependencies and produces readable, unminified output.
Build environment: Node.js >= 18 (tested on Node 24).
Build commands:
  npm run build:firefox
Output directory:
  dist/firefox/
The extension does not download media files and does not inject scripts on YouTube.
By default it runs 100% locally (optional_host_permissions only requested if the user enables World Slot push in Settings).
```

### Data Collection Declaration
`manifests/firefox.json` 已配置：
```json
"data_collection_permissions": {
  "required": ["none"],
  "optional": ["websiteContent"]
}
```
在 AMO 提审页面同步勾选「默认不收集数据；仅在用户主动启用可选功能时发送网站 URL 至 `api.kipfel.link`」。

# 摸鱼伪装

桌面抖音、B 站和知乎的 Tampermonkey 用户脚本。三站使用同一套会话工作台，支持企微式和飞书式界面。站点适配层负责加载页面内容、播放和评论。

## 安装

通过脚本管理器可从 [Greasy Fork 的原脚本条目](https://greasyfork.org/zh-CN/scripts/607669) 或 [GitHub 的脚本下载地址](https://raw.githubusercontent.com/lugaorunf-max/douyin-workspace/main/dist/douyin-workspace.user.js) 安装。

也可以手动安装本仓库的构建产物。

1. 在 Chrome 或 Edge 中打开 Tampermonkey 管理面板，选择「添加新脚本」。较新版本的 Chrome 和 Edge 需要在该扩展的详情页启用「允许用户脚本」。 [安装说明](https://www.tampermonkey.net/faq.php?locale=en&q=Q102) · [用户脚本权限](https://www.tampermonkey.net/faq.php?ext=dhdg&q=Q209)
2. 打开 [`dist/douyin-workspace.user.js`](dist/douyin-workspace.user.js)，复制整个文件（包括开头的元数据），替换编辑器里的默认内容，按 `Ctrl+S` 或 `⌘S` 保存。
3. 刷新 [抖音精选](https://www.douyin.com/jingxuan)。点工作台左下角的「飞书式」或「企微式」切换界面。篡改猴菜单也提供这两种界面和本站原版。`Alt+Shift+W` 可在原版和最近使用的工作台界面之间切换。

原「抖音内容工作台」从 2.4.6 起更名为「摸鱼伪装」。已从链接安装的用户可在篡改猴中检查更新。手动安装的用户可以打开现有脚本，用新版全文替换后保存并刷新。工作台会记住所选的界面。

## 使用

从左侧「频道」切换抖音、B 站和知乎，也可以直接打开目标网站。各站沿用自己的网页登录状态。

- **B 站**。支持推荐、热门、视频搜索和视频详情。在会话中使用原生播放器，查看评论并回复。
- **知乎**。支持推荐、热榜、搜索、问题与专栏。会话中可以阅读回答和文章，展开原文和楼中楼。推荐和热榜等受限内容由知乎原站登录后提供。
- **精选与分类**。企微式左栏「频道」对应抖音精选真实分区。「消息」显示当前分区的视频，列表里有博主、标题及抖音提供的发布时间。打开过的频道在本标签页记住最近一次看到的摘要。滚动到列表底部或点「加载更多」会驱动原站继续加载。
- **推荐与搜索**。滚动到推荐群底部会接着加载下一条，也可以手动加载。顶部搜索走抖音站内搜索。抖音要求登录时，可从工作台打开原站登录。
- **企微式会话**。窄导航、会话摘要和通栏输入区沿用企微式布局，抖音视频作为消息内容进入会话。
- **飞书式会话**。宽导航、独立会话列表、圆形头像和贴底输入框。切换到这套界面时，当前播放、评论和草稿会留在会话中。
- **精选群与推荐群**。「消息」列表顶部可进入两个群会话。点视频气泡在原位置播放，右侧展开评论、楼中楼和回复输入框。
- **会话内视频详情**。消息气泡中显示标题和缩略图。点击后在主区打开视频及评论。抖音播放页嵌入可滚动会话，使用原生播放器和底部控制条，切换到原版时可接续进度。
- **评论和楼中楼**。视频下方以聊天气泡显示评论。点击评论的回复数可查看这一楼的回复，点击其中一条即可在底部输入框定向回复。登录后，发送通过抖音原生输入框提交。抖音未确认时保留草稿，并提供原站入口。
- **本地示例**。含两组样例会话、未读角标和本地回复。浅色、深色和跟随系统的设置随主题偏好保存在脚本存储内。

## 构建和验证

```sh
node scripts/build.mjs
node --test tests/pristine.test.mjs
```

构建输出单文件 `.user.js`，并核对 `vendor/pristine-lock.json` 中记录的上游文件 SHA-256。浏览器回归在隔离的抖音 DOM 夹具中检验上游样式的运行结果、视频和回复映射，以及切回原版的行为。真实站点登录、公开内容和评论限制由抖音决定。

构建只需要 Node.js。首次运行浏览器回归前，安装 [Playwright 和 Chromium](https://playwright.dev/docs/browsers)。

```sh
npm install --no-save --no-package-lock playwright
npx playwright install chromium
```

旧界面的回归可用独立的临时构建运行：

```sh
node scripts/build.mjs --legacy --output=/tmp/douyin-workspace-legacy.user.js
WORKSPACE_LEGACY_BUNDLE=/tmp/douyin-workspace-legacy.user.js node --test tests/browser.test.mjs
```

## 参考源码

本项目采用 MIT 许可。`vendor/` 保存固定提交的参考源码和许可证。发布构建验证并打包 `linuxdo-wecom-ui` 的原样式、界面函数和版权声明。`src/pristine/` 负责接入抖音数据和原生播放器。

| 项目 | 参考内容 |
| --- | --- |
| [linuxdo-idea-ui · X 版](https://github.com/czm15053/linuxdo-idea-ui/tree/adbc05c0c6a533dbfeb66f42ef02777daadde13b/x/src) | 飞书式原始样式、外壳、会话和评论面板 |
| [linuxdo-idea-ui · 小红书版](https://github.com/czm15053/linuxdo-idea-ui/tree/507549bcc61ad91dac9b7ec177b6e423e8a37433/xhs/src) | 多皮肤菜单、触底驱动原列表、内容抽屉和评论树 |
| [linuxdo-wecom-ui](https://github.com/Blackwindow6/linuxdo-wecom-ui/tree/0ba07ea10f142724de2411d0fefec6c4e59c46c9) | 企微式原始样式、导航、会话、气泡与回复区 |
| [SneakRead](https://github.com/SneakRead/sneakread/tree/4223b1482138bf3ff179a1f10ff7f55c37ee0115/src/skins) | 同一份数据接入不同外观模块 |
| [linuxdo-lark-ui](https://github.com/starwingcc/linuxdo-lark-ui/tree/22df60fa42dcc9d664247df5f11aa304d7e56fb4) | 文件列表视图和站内详情 |
| [WhiteSevs 抖音优化](https://github.com/WhiteSevs/TamperMonkeyScript/tree/3c504691c037cef8642ddab493d4fb935f391deb/scripts-vite/抖音优化) | 页面路由、活动视频和原生切片控件 |
| [douyin-plus](https://github.com/jeanhua/douyin-plus/tree/aa5a362c8b88b3839b2f85ecf9f7ed5de2cadc3e) | 评论节点的语义定位与增量同步 |
| [SVD-Phoenix](https://github.com/lza6/SVD-Phoenix/tree/df77d8f92fcdbb9439c86413a98abf6748441e35) | 离开内容预览时暂停播放 |

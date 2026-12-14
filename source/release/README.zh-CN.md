# Worklog {{VERSION}}

本地、纯文本的个人项目与任务日志。一个 HTML 文件，没有服务器、没有账号，数据就是你电脑上的 Markdown 文件。

## v{{VERSION}} 更新

- **滚动条颜色随主题变化。** 在浅色和深色模式下，滑块会根据所在面板的背景色调整颜色。默认对比度约为 1.5:1，鼠标靠近滚动条时，滑块会变得更醒目。
- **概念创建记录缩进到来源记录下方。** 在正文里新建概念后，创建记录会紧跟在这条正文下面。只有引号内的概念名加粗并带实线下划线。点击 `← concept first created here 💭` 即可打开概念页。已有记录保留原来的位置。

## 开始使用

1. [下载 Worklog-{{VERSION}}.zip](https://github.com/alai/Worklog/releases/download/v{{VERSION}}/Worklog-{{VERSION}}.zip)，解压后用桌面版 **Chrome 或 Edge** 打开 `worklog.min.html`（Safari 和 Firefox 不支持读写本地文件夹）。
2. 点 **Choose workspace folder**，选中这个 `Worklog-{{VERSION}}` 文件夹，并允许浏览器查看和修改其中的文件。
3. 开始写。应用第一次使用时会自动建好 `data/` 文件夹，每天的记录保存为其中的一个文件，如 `data/2026-11-15.md`。

以后再打开 Worklog，如果浏览器提示重新授权，点击 **Reopen**。

## 升级

[下载最新版 worklog.min.html](https://github.com/alai/Worklog/releases/latest/download/worklog.min.html)，关闭 Worklog，替换现有的 `worklog.min.html`，然后用 Chrome 或 Edge 重新打开。如果使用未压缩版，仍可[下载 worklog.html](https://github.com/alai/Worklog/releases/latest/download/worklog.html) 替换对应文件。两版的数据格式相同；同一工作区不要同时打开两版。

**升级时只替换 HTML 文件。** 替换整个工作区文件夹可能会删除日志、备份和主题。想把记录单独存放，可以在 **Settings → Change folder** 中选择其他文件夹。

## 可选主题

Worklog 默认使用 **Original**。可以从[主题画廊](https://github.com/alai/Worklog-Themes)单独下载主题或下载合集。请先解压合集，再把 `.worklog-theme` 文件放进工作区的 `themes/` 文件夹。

在 **Settings → Appearance → Theme** 点击文件夹图标，选择 **Refresh**，再点选主题。也可以用 **Choose folder…** 指定其他主题目录。主题可离线使用，日志备份不包含主题文件。删除主题文件后刷新，如果当前主题已移除，界面会回到 Original。

## 先看看演示数据

`demo/` 里有一份 60 天的示例（内容为英文），包含若干项目、分支、待办和等待事项。
打开应用后进入 **Settings → Change folder**，选 `demo` 文件夹。看完再用同样的方式选回 `Worklog-{{VERSION}}`。

## 基本用法

- 点击 Journal 的日期或按 `D` 跳到指定日期。编辑时输入 `/date` 可插入日期。
- 每一行是一条记录。回车新建，Tab / Shift+Tab 调整缩进，缩进在谁下面就属于谁。
- 输入 `[[` 创建或引用项目；记录缩进在项目下面就归入该项目，顶层记录进入 Inbox。
- 输入 `[["`（中文输入法下也可以连打 `【【`）创建或引用概念，把涉及同一想法、会议或文档的记录收拢到一起。可以在创建记录下面写说明。点击 `← concept first created here 💭` 即可查看所有提到该概念的记录。
- 输入 `((` 加几个关键词即可引用另一条记录。引用处总是显示原记录的当前文字，点击跳转到原处；被引用的记录行尾会显示 `↩ N`。
- 用反引号把文字包起来就是行内代码：`` `git log @Tom` ``。代码里的 `@`、`#`、`((`、`[[` 和 `/date` 都只是文字。
- 按 `Y`（或文件名旁的复制按钮）把当前 Journal 页复制为文本，可直接贴进邮件或聊天。先折叠或选中某条，就只复制一部分。
- 误删了？`Cmd+Z`（Windows 上 `Ctrl+Z`）撤销，`Cmd+Shift+Z` 重做。删除后底部提示里也会有几秒钟的 Undo 按钮。
- 正文里的日期（如 `2026-12-13`）可以点击跳到那一天；那天页面底部会列出提到它的记录。
- Shift+点击日期、项目、人名或标签，会在右侧打开一张卡片，可以边看边写。
- Ctrl/Cmd+Enter 按无状态 → TODO → WAIT → DOING → DONE 的顺序切换。退出编辑后，选中记录按 `N` 标记为 DOING，再按一次回到 TODO。
- 用 `@名字` 标记人，`#类型` 标记类别；名字里有空格时写成 `@{Li Wei}`。输入 `@` 或 `#` 时会提示已经用过的名字和标签。点击标签可以列出全部相关记录。
- 点击项目、概念、人名或标签页的标题即可改名。引用会自动跟上；人名和标签改名会改写所有记录里的写法（行内代码不动），按一次 `Cmd+Z` 就能撤销。
- 按 `?` 查看全部键盘快捷键。

侧栏各页：Journal（按天书写）、Projects（项目生命线）、Working（未完成的 DOING、TODO 和 WAIT）、Inbox（未归入项目的记录）、Archive（已归档项目）、Maintenance（格式问题和已删除记录）、Settings。

## 关于你的数据

- 文件是唯一的数据来源，可以用任何文本编辑器直接打开和修改，应用会在下次读取时识别改动。
- **自动备份：** 每天第一次打开时，全部记录会打包压缩成一个文件，存到 `data/` 旁边的 `backups/` 里，如 `backups/2026-11-23.worklog.gz`，保留最近 14 份。浏览器里也会保存一份最新的备份。
- **恢复：** 打开 **Maintenance → Backups**，在要恢复的那份上连点两次 **Restore**。应用会先把当前状态备份一次，再把备份里的文件逐个写回；备份里没有的文件保持不动。
- **安全检查：** 如果打开时发现数据文件夹里的文件比上次骤减（比如被一个空文件夹覆盖了），应用会停下来、不保存任何内容，并提示从备份恢复。
- **手动导出：** **Settings → Export backup** 会把一份备份保存到下载文件夹。要把数据搬到另一台电脑，复制 `data/` 文件夹即可。
- 应用不联网，不上传任何内容。界面偏好（主题、折叠状态等）保存在浏览器里，不在数据文件中。
- 同一个工作区同一时间只应在一个浏览器标签页里打开。

## 文件清单

| 路径 | 说明 |
|---|---|
| `worklog.min.html` | 标准压缩版应用（推荐使用） |
| `worklog.html` | 完整未压缩版，供调试或回退 |
| `build-manifest.json` | 构建工具版本、文件字节数与 SHA-256 |
| `data/` | 你的记录。应用第一次使用时自动创建，不在发布包里 |
| `backups/` | 每日备份。由应用创建，不在发布包里 |
| `themes/` | 自行安装的可选主题 |
| `demo/data/` | 演示数据，可以删除 |
| `source/` | 完整源码、固定版本的构建依赖和回归测试；详见 `source/README.md` |
| `LICENSE` | 许可证 |

## 从源码构建

构建需要 Node 22 或以上。在 `source/` 中执行 `npm ci` 安装锁定版本的工具，再执行 `npm run build`，即可在 `source/dist/` 生成两版 HTML。运行应用本身不需要 Node 或这些依赖。

`npm test` 会构建并检查两版产物，包括隔离数据上的读写、序列化、撤销/重做及备份恢复；浏览器测试需要 Chrome、Edge 或 Playwright Chromium。`npm run package -- {{VERSION}} <输出目录>` 会先构建并通过全部检查，再生成含两版 HTML 和源码的发布包；不会上传到 GitHub。

## 许可证

Worklog 以 MIT 许可证发布。你可以自由使用、修改和再分发，包括用于商业用途；条件是在所有副本或其主要部分中保留版权声明和许可证文本。本软件不提供任何担保。详见 `LICENSE`。

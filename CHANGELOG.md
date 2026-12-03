# 更新日志 | Change Log

## 3.0.0 (2026-12-03)

**破坏性更新**：配置键已重命名与精简，旧键不再生效，请在 `settings.json` 中改用新键 | **Breaking Change**: configuration keys were renamed and pruned; the old keys no longer work, update `settings.json` to the new keys

- 💥 breaking: 配置键重命名：`tree-enhancer.folderCalculator.statusBarTemplate` → `tree-enhancer.statusBar.template`、`tree-enhancer.folderCalculator.dismissDelay` → `tree-enhancer.statusBar.dismissDelay`、`tree-enhancer.fileInfo.enabled` → `tree-enhancer.statusBar.fileInfoEnabled`、`tree-enhancer.terminalExplorer.followExcludes` → `tree-enhancer.terminalExplorer.hideExcluded`；删除 `tree-enhancer.imageResolutionTemplate`，`{resolution}` 固定显示为「宽 × 高」 | Renamed `tree-enhancer.folderCalculator.statusBarTemplate` to `tree-enhancer.statusBar.template`, `tree-enhancer.folderCalculator.dismissDelay` to `tree-enhancer.statusBar.dismissDelay`, `tree-enhancer.fileInfo.enabled` to `tree-enhancer.statusBar.fileInfoEnabled`, and `tree-enhancer.terminalExplorer.followExcludes` to `tree-enhancer.terminalExplorer.hideExcluded`; removed `tree-enhancer.imageResolutionTemplate`, so `{resolution}` always renders as "width × height"
- ✨ feat: 终端文件树新增复制、剪切、粘贴（Ctrl+C / Ctrl+X / Ctrl+V，macOS 为 Cmd），支持多选。复制遇到同名项时遵循 `explorer.incrementalNaming`：`simple` / `smart` 自动生成新名称，`disabled` 询问后替换；在源目录原地粘贴生成副本。剪切遇到同名项时不覆盖：`simple` / `smart` 报冲突，`disabled` 需确认后才替换；跨挂载点移动改为复制后删除，失败项留在剪贴板中可重试 | Added copy, cut, and paste (Ctrl+C / Ctrl+X / Ctrl+V; Cmd on macOS) to the Terminal File Explorer, with multi-select support. Copy resolves name conflicts via `explorer.incrementalNaming`: `simple` / `smart` generate a new name, `disabled` asks before replacing, and pasting into the source folder creates a copy. Cut does not overwrite on conflict: `simple` / `smart` report a conflict, while `disabled` replaces only after confirmation. Moving across mount points falls back to copy-then-delete, and failed items stay on the clipboard for retry
- ✨ feat: 终端文件树新增 Shift+Delete 彻底删除（macOS 为 Cmd+Option+Backspace），确认后不经过回收站 | Added Shift+Delete permanent deletion (Cmd+Option+Backspace on macOS), which asks for confirmation and skips the trash
- ✨ feat: 终端文件树遵循 `explorer.sortOrder` 与 `explorer.sortOrderReverse`：`default`、`mixed`、`filesFirst` 按官方规则排序，`type`、`modified`、`foldersNestsFiles` 回退为 `default`（目录在前、按名称）。名称按数值比较，`2-笔记.md` 排在 `10-笔记.md` 之前 | The Terminal File Explorer now follows `explorer.sortOrder` and `explorer.sortOrderReverse`: `default`, `mixed`, and `filesFirst` sort by the official rules, while `type`, `modified`, and `foldersNestsFiles` fall back to `default` (folders first, by name). Names are compared numerically, so `2-note.md` sorts before `10-note.md`
- ✨ feat: 终端文件树新增 F2 重命名、Delete 删除（macOS 为 Cmd+Backspace）、Ctrl+Shift+C 复制路径三个键位，命令面板中的命令归入 `Tree Enhancer` 分类；由键位或命令面板触发且没有选中项时，重命名、删除、复制路径等文件操作会提示先选择文件，不再静默返回 | Added F2 rename, Delete delete (Cmd+Backspace on macOS), and Ctrl+Shift+C copy-path keybindings, grouped the commands under the `Tree Enhancer` category in the Command Palette, and made file operations such as rename, delete, and copy path ask the user to select a file when invoked from a keybinding or the Command Palette without a selection instead of doing nothing
- ✨ feat: 计算文件夹大小时，状态栏显示已统计的文件数；失败时只提示一句简短原因，详情写入输出日志 | While calculating a folder size, the status bar shows the running file count; failures show a one-line reason and write details to the output log
- 🐛 fix: 删除失败时只提示一句原始原因，详情写入输出日志；回收站不可用时提示附带「彻底删除」按钮，批量失败合并为一条提示；彻底删除自身失败时不再附带按钮，避免循环 | Delete failures now show a single line with the original reason and write details to the output log; when the trash is unavailable the message offers "Delete Permanently", batch failures are merged into one message, and a failed permanent delete no longer offers the button, avoiding a loop
- 🐛 fix: 修改 `tree-enhancer.dateTimeFormat` 后，状态栏中已显示的文件夹计算结果立即按新格式重渲染，无需重新计算 | Changing `tree-enhancer.dateTimeFormat` now re-renders the folder calculation result already shown in the status bar with the new format, without recalculating

## 2.4.1

- 🐛 fix: 修复计算超大文件夹时耗尽扩展主机内存、导致扩展主机意外重启的问题，计算速度同时提升 | Fixed the extension host running out of memory and restarting unexpectedly when calculating very large folders, with faster calculation as well
- 🐛 fix: 修复取消文件夹计算不生效的问题，现在点击状态栏即可立即停止计算，重复触发也不会叠加负载 | Fixed cancellation of folder size calculation not taking effect; clicking the status bar now stops it immediately, and repeated triggers no longer stack

## 2.4.0

- ✨ feat: 终端进入 Git 仓库时自动让内置 Git 注册该仓库。内置 Git 的仓库自动发现只覆盖工作区文件夹与已打开的编辑器，终端工作目录不在其检测范围内，因此此前终端 cd 进一个工作区之外的仓库后，必须先在该仓库内打开一个文件，源代码管理视图才会认识它。现在终端 CWD 变化时自动触发注册；工作区之外的仓库如何对待由内置 Git 自身的策略决定，本扩展不干预 | Automatically registers the Git repository that the terminal enters. The built-in Git extension's repository auto-detection only covers workspace folders and open editors, leaving the terminal's working directory out of scope — previously you had to open a file inside an out-of-workspace repository before the Source Control view would recognize it. The extension now triggers registration whenever the terminal CWD changes; how out-of-workspace repositories are treated is left to the built-in Git extension's own policy
- 🔧 config: 新增 `tree-enhancer.terminalExplorer.followGitRepository` 设置项（默认 `true`），控制上述自动注册是否启用 | Added the `tree-enhancer.terminalExplorer.followGitRepository` setting (default `true`) to control whether the automatic registration above is enabled

## 2.3.0

- 🐛 fix: 修复终端文件树在工作区外目录的悬浮信息不刷新问题。文件装饰 tooltip 由 VSCode 缓存，此前只有工作区内的变更会触发失效，而终端 CWD 常在工作区之外，导致文件已修改但悬浮仍显示旧的大小/修改时间。现统一由 extension.ts 管理文件监控，终端 CWD 的增删改会同时刷新树与该文件的装饰 | Fixed stale hover info in the Terminal File Explorer for directories outside the workspace. Decoration tooltips are cached by VSCode and were only invalidated for changes inside the workspace, while the terminal CWD is often outside it — hover kept showing the old size/mtime. File watchers are now owned centrally by extension.ts, so CWD create/change/delete refresh both the tree and that file's decoration
- 📝 docs: 修正过期文档：README 的大文件阈值默认值（20 → 10）与文件夹大小计算的“快捷键触发”表述（`Alt+Enter` 已于 2.1.0 移除）；RELEASE.md 的 Marketplace token 变量名（`VSCE_TOKEN` → `VSCE_PAT`），与实际工作流保持一致 | Fixed stale docs: the large-file threshold default in README (20 → 10) and the "triggered by shortcut" wording for folder size calculation (`Alt+Enter` was removed in 2.1.0); corrected the Marketplace token name in RELEASE.md (`VSCE_TOKEN` → `VSCE_PAT`) to match the actual workflow

## 2.2.0

- ✨ feat: 终端文件浏览器从资源管理器侧栏独立为侧边栏，不再占用 Explorer 面板，用户可自由显示/隐藏，互不干扰 | Terminal File Explorer is now an independent sidebar instead of being embedded in the Explorer panel, allowing users to show/hide it independently

## 2.1.3

- ✨ feat: 终端文件树右键菜单新增"复制路径"命令，支持多选批量复制（每个路径用双引号包裹，以 `;` 分隔） | Added "Copy Path" to the Terminal File Explorer context menu, with multi-select batch copy support (each path wrapped in double quotes, separated by `;`)
- 🔧 config: 新增 `tree-enhancer.terminalExplorer.copyPathQuote` 设置项（默认 `true`），控制复制路径时是否用双引号包裹；关闭后单条直接复制原始路径，多条以 `;` 分隔不加引号 | Added `tree-enhancer.terminalExplorer.copyPathQuote` setting (default: `true`) to control whether copied paths are wrapped in double quotes; when disabled, single paths are copied plain and multiple paths are `;`-separated without quotes

## 2.1.2

- ✨ feat: 终端文件树顶栏新增"强制刷新"按钮，一键全量刷新整棵自定义树。由于文件监控器采用非递归模式（仅监听当前目录直接子节点），深层目录的文件增删不会自动触发刷新，新按钮提供了手动强制刷新入口 | Added a "Refresh" button to the Terminal File Explorer title bar — one click fully reloads the whole custom tree. Because the file watcher uses a non-recursive pattern (only watching direct children of the current directory), changes in deeper directories do not trigger automatic refresh; this button provides a manual force-refresh entry point

## 2.1.1

- ✨ feat: 终端文件树顶栏新增"打开当前文件夹"按钮，一键在新窗口中打开当前根目录（终端 CWD），无需手动在树中定位 | Added an "Open Current Folder" button to the Terminal File Explorer title bar — one click opens the current root directory (terminal CWD) in a new window, no need to locate it in the tree
- 🐛 fix: 修复"下载"按钮在本地窗口误显示的问题。官方 `remoteName` context key 在本地窗口的值为空字符串 `''`（而非 `null`），原先的 `remoteName != null` 判断在本地恒为真，现改为官方标准写法 `remoteName != ''` | Fixed the "Download" button incorrectly showing in local windows. The official `remoteName` context key is `''` (empty string, not `null`) in local windows, so the previous `remoteName != null` check was always true; it now uses the official `remoteName != ''` pattern

## 2.1.0

- ✨ feat: 终端文件浏览器回归资源管理器侧栏，不再占用独立活动栏图标。无活动终端时自动回退显示用户主目录，确保视图始终可用 | Terminal File Explorer returns to the Explorer sidebar — no longer occupies a separate Activity Bar icon. Falls back to the user's home directory when no active terminal is present, ensuring the view is always available
- ✨ feat: 终端文件树文件夹右键菜单新增"计算文件夹大小"，快捷键 `Alt+Enter` 同步移除 | Added "Calculate Folder Size" to the terminal file tree folder context menu; the `Alt+Enter` keyboard shortcut removed
- ✨ feat: 自定义文件树符号链接行最右侧 ⤷ 箭头标识（与官方一致），带本地化 tooltip | Symbolic links in the custom file tree show the official ⤷ arrow badge on the far right, with a localized "Symbolic Link" / "符号链接" tooltip
- 🔧 config: 移除所有 l10n 字符串中 `'{0}'` 的单引号，UI 文案更清爽 | Removed single quotes around `{0}` in all l10n strings for cleaner UI text
- 🔨 chore: 移除扩展运行时对 Node `fs` 的依赖，统一使用 `vscode.workspace.fs`，扩展可在 remote/web 环境下正常工作 | Removed all Node `fs` runtime dependencies in favor of `vscode.workspace.fs`, enabling the extension to work in remote/web environments
- 🐛 fix: 目录类型判断从严格等于改为位运算，修复符号链接目录（Directory|SymbolicLink=66）被误判为非目录的隐含 bug | Directory type detection changed from strict equality to bitwise check, fixing the bug where symbolic link directories (Directory|SymbolicLink=66) were incorrectly treated as non-directories
- 🐛 fix: 修复无工作区且无活动终端时终端文件树显示为空的问题，新增用户主目录作为终态回退 | Fixed the terminal file tree showing empty content when no workspace folder is open and no terminal is active — the user's home directory is used as the final fallback
- 🔧 config: 许可证修正为 GPLv3；`.vscodeignore` 排除维护者内部文件，精简 vsix 包 | License corrected to GPLv3; `.vscodeignore` excludes maintainer-internal files to slim the vsix package

## 2.0.0

- ✨ feat: 全新终端文件浏览器：在资源管理器侧栏新增自定义文件树，实时追踪终端工作目录（CWD），切换终端自动跟随；集新建、重命名、删除、拖放移动、拖入上传、远程一键下载于一体 | All-new Terminal File Explorer: a custom tree in the Explorer sidebar that tracks the terminal's working directory (CWD) and follows terminal switches, combining create, rename, delete, drag-and-drop move, drop-in upload, and one-click remote download
- ✨ feat: 文件夹右键菜单新增"在新窗口中打开文件夹"与"在新窗口中打开文件夹下的工作区" | Added "Open Folder in New Window" and "Open Workspace in New Window" to the folder context menu
- 🔧 config: 配置系统全面重构，所有设置修改即时生效，无需重启 | Configuration system fully reworked — every setting change now applies instantly without restarting
- 🔨 chore: 基于 VSCode 终端 Shell Integration API 重构底层架构，代码更简洁高效 | Rebuilt the underlying architecture on VSCode's terminal Shell Integration API for a cleaner, more efficient codebase
- 🔧 config: 文件信息自动显示默认改为关闭；下载默认定位源文件自身路径，避免远程误操作产生副本 | File info auto-display now defaults to off; downloads default to the source file path to prevent accidental remote copies

## 1.11.0

- ✨ feat: 新增文件选中监控与状态栏统一管理 | Added file selection monitoring and unified status bar management
- ✨ feat: 打开或切换文件时，状态栏自动显示文件名、大小和修改时间（默认显示 10 秒，可通过点击关闭，设置中可调节显示时长） | Status bar automatically shows file name, size, and modification time when opening or switching files (10s default, clickable to dismiss, duration adjustable in settings)
- ✨ feat: 文件内容变更时，信息自动刷新并重置计时 | Info refreshes automatically and timer resets when file content changes
- ✨ feat: 文件夹计算结果与文件信息共用同一状态栏位置，切换即时顶替 | Folder calculation results and file info share the same status bar position, switching replaces instantly
- ✨ feat: 关闭所有编辑器时，文件信息随之自动隐藏 | File info hides automatically when all editors are closed
- ✨ feat: 新增 `tree-enhancer.fileInfo.enabled` 配置项，用户可独立开启/关闭文件信息自动显示功能 | Added `tree-enhancer.fileInfo.enabled` setting for users to independently enable/disable automatic file info display
- ✨ feat: 状态栏信息固定在左侧最后一个位置，避免左右漂移 | Status bar info is now pinned to the last position on the left, preventing left-right drift
- 🔨 chore: 移植国际化排序脚本，所有 l10n 文件自动按字典序排序 | Ported i18n sorting script, all l10n files are now automatically sorted in dictionary order
- 🔨 chore: 将常规操作日志从 info 降级为 debug 级别，减少日志噪音 | Downgraded routine operation logs from info to debug level to reduce log noise
- 🐛 fix: 恢复独立 sourcemap 文件，取消 .vscodeignore 对 `*.map` 的排除，修复 VSCode 日志回退到 JS 的问题 | Restored standalone sourcemap files and removed `*.map` exclusion from .vscodeignore, fixing VSCode log fallback to JS
- 🐛 fix: 在文件装饰提供者中过滤被 files.exclude 排除的文件（如 .git 结尾的备份文件），消除无意义的警告日志 | Filtered out files excluded by files.exclude (e.g., .git-suffixed backup files) in FileDecorationProvider, eliminating meaningless warning logs

## 1.10.1

🐛 fix: 移除了文件删除的日志噪音，整体日志分级更明确，性能更高 | Removed log noise for file deletions, refined log levels, and improved performance

## 1.10.0

✨ feat: 优化文件监控，现在只要是不在 VSCode 中显示的文件，都不会被纳入监控，从而提升性能和减少不必要的监控 | Optimized file monitoring, now any files that are not displayed in VSCode will not be monitored, improving performance and reducing unnecessary monitoring

## 1.9.0

⚡️ perf: 大幅优化并发性能，尤其是使用 Remote 插件计算远程文件夹大小时的性能，之前的版本计算可能很长一段时间都无法计算出结果，现在已经大幅优化 | Significantly optimized concurrent performance, especially when calculating remote folder sizes using the Remote plugin. In previous versions, it could take a long time to calculate results, but now it has been greatly optimized

## 1.8.0

- ✨ feat: 更改文件变更监视器的逻辑，现在对于文件变化的监视更加激进，可以响应 VSCode 外部触发的文件更改，并立刻刷新对应文件的装饰 | Changed the logic of file change watcher, now it is more aggressive in responding to file changes triggered outside of VSCode and immediately refreshes the decorations of the corresponding files

## 1.7.1

✨ 防止破坏用户的肌肉记忆，现将右键菜单中的“计算文件夹大小”选项移至底部 | To avoid disrupting users' muscle memory, the "Calculate Folder Size" option in the right-click menu has been moved to the bottom <https://github.com/Jy-EggRoll/tree-enhancer/pull/2>

## 1.7.0

- ✨ 加入了文件夹大小计算功能，需要在文件夹上的右键菜单中选择，或使用快捷键 `Alt + Enter` 触发，计算结果会显示在状态栏，默认显示 60 秒，可以通过点击来关闭，设置中可调节显示时长 | Added folder size calculation feature, which can be triggered from the right-click menu on folders or by using the shortcut `Alt + Enter`. The result is displayed in the status bar for 60 seconds by default and can be closed by clicking; the display duration can be adjusted in settings
- 📝 README 重写，重新设计了文档结构和演示图片 | Rewrote the README, redesigning the document structure and demonstration images
- ✨ 大幅度优化代码结构和规范，提高可维护性 | Significant code structure and standardization improvements for better maintainability

## 1.6.0

**破坏性更新**：请务必阅读此版本的更新说明 | **Breaking Change**: Please read the release notes for this version carefully

- **🗑️ 彻底移除了文件夹大小的计算与显示功能，因为文件夹的递归计算性能是不可控的，容易导致严重的性能问题 | Completely removed the folder size calculation and display feature due to uncontrollable performance issues caused by recursive folder size calculation**
  - 该功能会在未来版本中以其他形式重新设计和实现 | This feature will be redesigned and re-implemented in future versions in other forms
- 🗑️ 移除了相关无用的设置 | Removed related useless settings
- ✨ 移除了调试模式，注册了“输出”通道，用户可以直观地调整日志级别，并看到扩展工作的全流程 | Removed debug mode, registered an "Output" channel where users can intuitively adjust log levels and see the full workflow of the extension
- ✨ 引入 l10n 国际化支持，扩展的所有文本均支持多语言显示 | Introduced l10n internationalization support, all texts of the extension support multi-language display
- 🐛 调整字符串模板修改的方式，修复了直接编辑导致转义字符被破坏的问题（<https://github.com/Jy-EggRoll/tree-enhancer/issues/1>） | Changed the way string templates are modified to fix the issue where direct editing caused escape characters to be corrupted (<https://github.com/Jy-EggRoll/tree-enhancer/issues/1>)
- ✨ 极大幅度的性能优化，扩展启动更快，几乎不可能造成任何性能问题，做到了真正的按需加载 | Significant performance optimizations, faster extension startup, almost impossible to cause any performance issues, achieving true on-demand loading
- ✨ 大幅优化代码规范度和结构，提高可维护性 | Greatly improved code standardization and structure for better maintainability
- 🗑️ 移除上一版本的轮询机制，现在扩展只识别在 VSCode 中保存的文件变更（高性能） | Removed the polling mechanism from the previous version, now the extension only recognizes file changes saved within VSCode (very high performance)

## 1.5.0

引入全新的文件监视器，去除原来的轮询机制 | Introduced a brand-new file watcher, removing the previous polling mechanism

目前解决了大部分的文件信息缓存不同步问题 | Currently resolved most issues related to file information cache desynchronization

文件夹信息尚未解决 | Folder information issues are yet to be resolved

## 1.4.1

增加启动延迟，提升插件性能 | Added startup delay to improve plugin performance

## 1.4.0

1. 大幅优化扩展的性能 | Significant performance optimizations
   - 引入智能刷新机制，定期刷新文件装饰，避免频繁全量刷新 | Introduced intelligent refresh mechanism to periodically refresh file decorations, avoiding frequent full refreshes
   - 优化缓存机制，减少重复计算 | Optimized caching mechanism to reduce redundant calculations
2. 新增大文件标识功能，用类似 Git 扩展的样式标识大文件 | Added large file identification feature, marking large files with a style similar to Git extension
3. 修复大量问题 | Fixed numerous issues
4. 优化代码结构，提高可维护性 | Improved code structure for better maintainability
5. 移除大量不必要的依赖 | Removed numerous unnecessary dependencies
6. 增设配置项 startupDelay，允许用户延迟扩展的激活时间 | Added configuration option startupDelay to allow users to delay extension activation time
7. 增设配置项 refreshInterval，允许用户自定义定期刷新的时间间隔 | Added configuration option refreshInterval to allow users to customize the interval for periodic refreshes
8. 增设配置项 largeFileThresholdMB，允许用户自定义大文件的大小阈值 | Added configuration option largeFileThresholdMB to allow users to customize the size threshold for large files
9. 修复了之前的版本提示信息不更新的问题 | Fixed the issue of outdated version prompt messages in previous versions

## 1.3.3

精简扩展大小，为下一版重大功能更新做准备 | Reduced extension size in preparation for the next major feature update

## 1.3.2

迁移到 pnpm，测试自动发布，优化仓库结构 | Migrate to pnpm, test automatic publishing, optimize repository structure

## 1.3.1

更换打包工具，紧急修复上一版本的错误 | Replace the packaging tool and urgently fix the errors in the previous version

## 1.3.0

新增图片分辨率显示功能 | Added image resolution display feature

- 支持显示图片文件的宽度和高度信息 | Support displaying width and height information for image files
- 支持常见图片格式：jpg, jpeg, png, gif, webp, svg | Support common image formats: jpg, jpeg, png, gif, webp, svg
- 可自定义分辨率显示模板 | Customizable resolution display template
- 仅对图片文件启用分辨率检测，不影响其他文件性能 | Resolution detection is only enabled for image files, does not affect performance of other files

## 1.2.0

更加友好的本地化支持选项 | Friendly nls settings

## 1.1.2

1. 修改了显示字符串默认模板 | Modified the default template for display strings
2. 完善 README 的展示效果 | Improved the display effects in the README
3. 排除了 node_modules，显著地降低了扩展的大小 | Excluded node_modules, significantly reducing the size of the extension

## 1.1.1

1. 降低了对 VSCode 的版本要求 | Lowered the version requirement for VSCode
2. 增加了本地化功能 | Added localization support

## 1.1.0

1. 彻底重构了代码结构，切分为模块 | Completely refactored code structure into modules
2. 新增字符串模板自定义功能，以支持几乎任何语言 | Added string template customization to support almost any language

## 1.0.2

- 完善了部分文档信息 | Improved some documentation details

## 1.0.1

- 添加了插件图标 | Added extension icon

## 1.0.0

- 功能基本完成，发布版 | Initial release with basic functionality

# Tree Enhancer 文件树增强

**注意：如果您初次安装或升级了该扩展，建议重新启动 VSCode 以确保全部本地化功能正常载入。大部分配置修改会实时生效，无需重启。**

**Note: If you have just installed or upgraded this extension, it is recommended to restart VSCode to ensure that all localization features are loaded properly. Most configuration changes take effect in real time without restarting.**

[GotoEnglishVersion](#englishversion)

## 功能演示

- 终端文件浏览器：独立侧边栏中的自定义文件树，始终追随当前终端的工作目录（CWD）。切换终端时树自动跟随切换，是您“终端的文件管理器”。
  - 支持新建文件 / 新建文件夹、重命名、删除（回收站与彻底删除），支持多选批量删除
  - 支持复制、剪切、粘贴（Ctrl+C / Ctrl+X / Ctrl+V，macOS 为 Cmd），同名规则遵循 `explorer.incrementalNaming`；原地粘贴生成副本，剪切遇到同名项不覆盖；Shift+Delete 彻底删除（macOS 为 Cmd+Option+Backspace）
  - 支持复制路径（右键菜单，单选/多选批量复制，双引号包裹可选）
  - 支持拖放：树内移动文件，或从系统拖入文件进行上传
  - 远程模式下支持将文件下载到本地
  - 文件夹右键菜单支持计算文件夹大小、在新窗口中打开该文件夹，或打开该文件夹下的 `.code-workspace` 工作区
  - 顶栏提供“打开当前文件夹”与“强制刷新”两个按钮：前者一键以新窗口打开当前根目录（终端 CWD）；后者全量刷新整棵自定义树。文件监控器采用非递归模式（仅监听当前目录直接子节点），深层目录的增删不会自动刷新，需要手动刷新
  - 符号链接文件与文件夹行最右侧显示官方同款 ⤷ 箭头标识，悬浮时显示“符号链接” tooltip
  - 可通过设置开启遵循 `files.exclude` 排除规则（默认关闭，显示全部文件与文件夹）
- 文件信息：悬浮在文件上时，显示文件的详细信息，支持所有文件类型；媒体文件会额外读取元信息，如图片的分辨率（当前版本只支持图片，日后会逐渐加入更多媒体文件类型）。

  ![文件信息](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/文件信息.png)
  ![媒体文件元信息](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/媒体文件元信息.png)

- 文件夹大小计算：可以计算文件夹的总大小，支持通过右键菜单触发计算，并在状态栏显示结果（结果默认显示 10 秒，可以通过点击来关闭，设置中可调节）。

  ![文件夹大小计算](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/文件夹大小计算.png)
  ![计算结果](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/计算结果.png)
  ![关闭方式](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/关闭方式.png)

- 文件信息即时显示：打开或切换文件时，状态栏自动显示文件名、大小和修改时间（默认显示 10 秒，可通过点击关闭，设置中可调节显示时长）。文件内容变更时，信息自动刷新并重置计时。关闭所有编辑器时，信息随之自动隐藏。可通过 `tree-enhancer.statusBar.fileInfoEnabled` 独立开启或关闭此功能（默认关闭，需要时请在设置中开启）。
- 大文件标注：对于大文件，会用类似 Git 扩展的样式进行标识（追加一个 L 标志，可以和 Git 标志共存），方便用户识别，和 Git 的集成性非常好。假如您的工作区是 Git 仓库，这将有效提示用户，避免误提交大文件。纵使您不使用 Git 仓库，该标识也有助于您识别大文件。默认显示 L 的阈值是 10 MB/MiB，可以在设置中调整。

  ![大文件标识](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/大文件标识.png)
  ![与 Git 的集成](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/与-git-的集成.png)

## 配置选项

您可以在 VSCode 的设置中搜索 `tree-enhancer` 来定位到本扩展的配置选项，也可直接编辑 `settings.json`。

| 配置项                                               | 说明                                                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `tree-enhancer.terminalExplorer.enabled`             | 是否启用终端文件浏览器视图                                                                                                        |
| `tree-enhancer.terminalExplorer.hideExcluded`        | 终端文件浏览器是否隐藏 `files.exclude` 命中的条目。关闭时显示终端工作目录下所有文件（含 `.git` 等被排除项）                       |
| `tree-enhancer.terminalExplorer.copyPathQuote`       | 复制路径时是否用双引号包裹。关闭时路径不带引号直接复制，多条时以 `;` 分隔                                                         |
| `tree-enhancer.terminalExplorer.followGitRepository` | 终端进入 Git 仓库时是否让内置 Git 注册该仓库。工作区之外的仓库不在内置 Git 的自动发现范围内，开启后可省去“先打开仓库内文件”这一步 |
| `tree-enhancer.fileSizeBase`                         | 文件大小计算基底。`1000`（十进制，KB/MB/GB）或 `1024`（二进制，KiB/MiB/GiB）                                                      |
| `tree-enhancer.fileTemplate`                         | 文件悬浮提示的显示模板，支持 `{name}`、`{size}`、`{rawSize}`、`{modifiedTime}` 占位符                                             |
| `tree-enhancer.imageFileTemplate`                    | 图片悬浮提示的显示模板，额外支持 `{resolution}`、`{width}`、`{height}` 占位符                                                     |
| `tree-enhancer.dateTimeFormat`                       | 日期时间显示格式，支持 `YYYY`、`MM`、`DD`、`HH`、`mm`、`ss` 占位符                                                                |
| `tree-enhancer.startupDelay`                         | 扩展启动后的延迟工作时间（秒），用于错峰计算                                                                                      |
| `tree-enhancer.largeFileThreshold`                   | 大文件识别阈值（单位随 `fileSizeBase`）。超过该大小显示 L 标识，设为 `0` 关闭                                                     |
| `tree-enhancer.statusBar.fileInfoEnabled`            | 打开或切换文件时是否在状态栏自动显示文件信息                                                                                      |
| `tree-enhancer.statusBar.dismissDelay`               | 文件夹大小计算结果在状态栏自动消失的延迟时间（秒），设为 `0` 不自动消失                                                           |
| `tree-enhancer.statusBar.template`                   | 文件夹计算结果在状态栏的显示模板，支持 `{folderName}`、`{totalSize}`、`{fileCount}`、`{folderCount}`、`{modifiedTime}` 占位符     |

快捷键可在「键盘快捷方式」中搜索 `Tree Enhancer` 修改。

## 贡献与本地化

欢迎任何形式的贡献：开发前运行 `pnpm install`，提交前运行 `pnpm test`。
新增语言时，复制 `package.nls.json` 与 `l10n/bundle.l10n.json` 为对应区域的文件（如 `package.nls.de.json`、`bundle.l10n.de.json`），翻译其中的值后通过 Issue 或 Pull Request 提交。

## 为什么要开发此扩展

查看文件的信息、属性、文件夹信息是日常生活中的高频操作，但 VSCode 默认的资源管理器树并不支持这些功能。虽然可以通过定位到资源管理器，再右键菜单查看文件属性，但这需要多次点击，且不够直观。VSCode 默认的悬浮提示只展示无关紧要的信息，这没有充分利用到这一操作，是一种浪费。本扩展旨在通过悬浮提示的方式，快速、直观地展示文件和文件夹的关键信息，提升用户的工作效率。同时，终端文件浏览器让您可以像使用文件管理器一样，在终端的文件系统视图中直接操作文件，进一步打通终端与图形界面之间的工作流。

# EnglishVersion

## Feature Demonstration

- Terminal File Explorer: A custom file tree in an independent sidebar that always follows the working directory (CWD) of the current terminal. The tree switches automatically when you switch terminals — it is your "file manager for the terminal".
  - Create new files / new folders, rename, delete (Move to Trash and Delete Permanently), with multi-select batch delete support
  - Copy, cut, and paste (Ctrl+C / Ctrl+X / Ctrl+V; Cmd on macOS), with same-name handling following `explorer.incrementalNaming`; pasting in place creates a copy, cut does not overwrite an existing same-name item, and Shift+Delete deletes permanently (Cmd+Option+Backspace on macOS)
  - Copy path from the context menu, with single or multi-select batch copy (double-quote wrapping optional)
  - Drag and drop support: move files within the tree, or drag files in from your system to upload
  - In remote mode, files can be downloaded to your local machine
  - Folder context menu supports calculating folder size, opening the folder in a new window, or opening a `.code-workspace` workspace file under the folder
  - Title-bar buttons: "Open Current Folder" opens the current root directory (terminal CWD) in a new window; "Refresh" fully reloads the whole custom tree. Because the file watcher is non-recursive (watching only the direct children of the current directory), changes in deeper directories do not trigger an automatic refresh, so use Refresh manually
  - Symbolic links show the official ⤷ arrow badge on the far right, with a localized "Symbolic Link" tooltip
  - Optionally respects the `files.exclude` patterns via settings (off by default; shows all files and folders)
- File Information: When hovering over a file, its detailed information is displayed, supporting all file types; media files additionally expose metadata such as image resolution (only images are supported in the current version; more media file types will be added gradually in the future).

  ![File Information](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/文件信息.png)
  ![Media File Metadata](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/媒体文件元信息.png)

- Folder Size Calculation: The total size of a folder can be calculated. The calculation can be triggered via the right-click menu, and the result is displayed in the status bar (the result is shown for 10 seconds by default, which can be closed by clicking and adjustable in settings).

  ![Folder Size Calculation](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/文件夹大小计算.png)
  ![Calculation Result](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/计算结果.png)
  ![Closure Method](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/关闭方式.png)

- Instant File Info: When opening or switching files, the status bar instantly displays the file name, size, and modification time (shown for 10 seconds by default, can be closed by clicking, duration adjustable in settings). The info refreshes automatically when the file content changes and the timer resets. When all editors are closed, the info hides automatically. Can be independently enabled/disabled via `tree-enhancer.statusBar.fileInfoEnabled` in settings (off by default, enable it in settings if needed).
- Large File Marking: Large files are identified in a style similar to Git extensions (an "L" flag is appended, which can coexist with Git flags), making it easy for users to recognize them with excellent Git integration. If your workspace is a Git repository, this will effectively remind you to avoid accidentally committing large files. Even if you do not use a Git repository, this flag still helps you identify large files. The default threshold for displaying the "L" flag is 10 MB/MiB, which can be adjusted in settings.

  ![Large File Marking](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/大文件标识.png)
  ![Integration with Git](https://raw.githubusercontent.com/Jy-EggRoll/tree-enhancer/refs/heads/main/readme-img/与-git-的集成.png)

## Configuration Options

You can search for `tree-enhancer` in VSCode Settings to locate the configuration options of this extension, or edit `settings.json` directly.

| Config Key                                           | Description                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tree-enhancer.terminalExplorer.enabled`             | Whether the Terminal File Explorer view is enabled                                                                                                                                                                                                |
| `tree-enhancer.terminalExplorer.hideExcluded`        | Whether the Terminal File Explorer hides entries matching `files.exclude`. When disabled, all files under the terminal's working directory are shown (including excluded ones such as `.git`)                                                     |
| `tree-enhancer.terminalExplorer.copyPathQuote`       | Whether copied paths are wrapped in double quotes. When disabled, paths are copied without quotes and multiple paths are separated by `;`                                                                                                         |
| `tree-enhancer.terminalExplorer.followGitRepository` | Whether the built-in Git extension registers the repository the terminal enters. Repositories outside the workspace are not auto-detected by the built-in Git extension, so enabling this saves having to open a file inside the repository first |
| `tree-enhancer.fileSizeBase`                         | File size calculation base. `1000` (decimal, KB/MB/GB) or `1024` (binary, KiB/MiB/GiB)                                                                                                                                                            |
| `tree-enhancer.fileTemplate`                         | Display template for file hover tooltips, supporting `{name}`, `{size}`, `{rawSize}`, `{modifiedTime}` placeholders                                                                                                                               |
| `tree-enhancer.imageFileTemplate`                    | Display template for image hover tooltips, additionally supporting `{resolution}`, `{width}`, `{height}` placeholders                                                                                                                             |
| `tree-enhancer.dateTimeFormat`                       | Date and time display format, supporting `YYYY`, `MM`, `DD`, `HH`, `mm`, `ss` placeholders                                                                                                                                                        |
| `tree-enhancer.startupDelay`                         | Delay (in seconds) before the extension starts working after VSCode startup                                                                                                                                                                       |
| `tree-enhancer.largeFileThreshold`                   | Large file recognition threshold (unit follows `fileSizeBase`). Files exceeding this size show the L flag; set to `0` to disable                                                                                                                  |
| `tree-enhancer.statusBar.fileInfoEnabled`            | Whether to automatically show file info in the status bar when opening or switching files                                                                                                                                                         |
| `tree-enhancer.statusBar.dismissDelay`               | Delay (in seconds) before the folder calculation result automatically disappears from the status bar; set to `0` to keep it until closed manually                                                                                                 |
| `tree-enhancer.statusBar.template`                   | Display template for folder calculation results in the status bar, supporting `{folderName}`, `{totalSize}`, `{fileCount}`, `{folderCount}`, `{modifiedTime}` placeholders                                                                        |

Keybindings can be changed by searching for `Tree Enhancer` in Keyboard Shortcuts.

## Contribution and Localization

Contributions in any form are welcome: run `pnpm install` before development and `pnpm test` before committing.
To add a new language, copy `package.nls.json` and `l10n/bundle.l10n.json` to files for your locale (e.g., `package.nls.de.json`, `bundle.l10n.de.json`), translate the values, and submit via Issue or Pull Request.

## Why This Extension Was Developed

Checking file information, attributes, and folder details are high-frequency daily operations, but VSCode's default Explorer tree does not support these functions. Although you can view file properties through the right-click menu after locating the Explorer, this requires multiple clicks and is not intuitive enough. VSCode's default hover tips only display insignificant information, which underutilizes this interaction and is a waste. This extension aims to quickly and intuitively display key information about files and folders through hover tips, improving your work efficiency. At the same time, the Terminal File Explorer lets you operate files directly in the terminal's filesystem view just like a file manager, further bridging the gap between the terminal and the graphical interface in your workflow.

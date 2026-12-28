import * as vscode from "vscode";
import type {
  TerminalFileTreeItem,
  TerminalFileTreeProvider,
} from "./treeDataProvider";
import { ConfigManager } from "../config";
import type { IncrementalNaming } from "../types";
import { getErrorMessage, getLogger } from "../utils/func";
import { isSameOrDescendantPath, isSamePath } from "../utils/pathRelation";
import { ClipboardState } from "./clipboardState";
import { incrementFileName } from "./pasteNaming";

const log = getLogger();

/**
 * rename 因跨挂载点失败时，VSCode 的磁盘文件系统会把底层 EXDEV 保留在错误文本里；
 * 远程文件系统可能只给出 message 而不带 code，故两者都判断。
 * 这里不能按 "cross-device" 之类的词做全文匹配：路径里含这些词的权限错误
 * 会被误判为跨盘，随后覆盖目标并永久删除源。文本只认 EXDEV 前缀。
 */
function isCrossDeviceError(error: unknown): boolean {
  if ((error as { code?: unknown })?.code === "EXDEV") {
    return true;
  }
  return getErrorMessage(error).trimStart().startsWith("EXDEV");
}

/**
 * 单项删除失败。保留条目本身，便于用户从提示里直接改走彻底删除。
 */
interface DeleteFailure {
  item: TerminalFileTreeItem;
  error: unknown;
}

/**
 * 文件操作命令处理器。
 * 为终端文件浏览器提供新建、重命名、删除、下载等基础文件操作。
 * 支持多选批量操作（仅适用于 delete、deletePermanently、download）。
 */
export class FileOperationHandlers {
  constructor(
    private treeProvider: TerminalFileTreeProvider,
    private readonly clipboard: ClipboardState = new ClipboardState(),
  ) {}

  /**
   * 新建文件。
   * 标题栏触发时固定创建在当前 CWD 根目录；右键菜单触发时创建在选中项所在目录。
   * 输入框中明确提示实际创建位置，避免用户建完找不到。
   */
  public async newFile(items: TerminalFileTreeItem[]): Promise<void> {
    const parentDir = this.getParentDir(items);
    if (!parentDir) {
      return;
    }
    const fileName = await this.showNameInputBox({
      title: vscode.l10n.t("New File"),
      prompt: vscode.l10n.t(
        "Enter a name for the new file in {0}",
        parentDir.fsPath,
      ),
      placeholder: vscode.l10n.t("example.txt"),
      validate: (value) => this.validateFileName(value, parentDir),
    });
    if (!fileName) {
      return;
    }

    try {
      const newUri = vscode.Uri.joinPath(parentDir, fileName);
      await vscode.workspace.fs.writeFile(newUri, new Uint8Array());
      this.treeProvider.refresh();
      await vscode.commands.executeCommand("vscode.open", newUri);
    } catch (error) {
      vscode.window.showErrorMessage(
        vscode.l10n.t(
          "Failed to create file: {0}",
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  }

  /**
   * 新建文件夹。
   * 标题栏触发时固定创建在当前 CWD 根目录；右键菜单触发时创建在选中项所在目录。
   * 输入框中明确提示实际创建位置。
   */
  public async newFolder(items: TerminalFileTreeItem[]): Promise<void> {
    const parentDir = this.getParentDir(items);
    if (!parentDir) {
      return;
    }
    const folderName = await this.showNameInputBox({
      title: vscode.l10n.t("New Folder"),
      prompt: vscode.l10n.t(
        "Enter a name for the new folder in {0}",
        parentDir.fsPath,
      ),
      placeholder: vscode.l10n.t("new-folder"),
      validate: (value) => this.validateFileName(value, parentDir),
    });
    if (!folderName) {
      return;
    }

    try {
      const newUri = vscode.Uri.joinPath(parentDir, folderName);
      await vscode.workspace.fs.createDirectory(newUri);
      this.treeProvider.refresh();
    } catch (error) {
      vscode.window.showErrorMessage(
        vscode.l10n.t(
          "Failed to create folder: {0}",
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  }

  /**
   * 重命名文件或文件夹（仅处理第一个选中的项）
   */
  public async rename(items: TerminalFileTreeItem[]): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }
    const treeItem = items[0];
    const oldName = this.getName(treeItem);
    const newName = await this.showNameInputBox({
      title: vscode.l10n.t("Rename"),
      prompt: vscode.l10n.t("Enter new name"),
      value: oldName,
      valueSelection: treeItem.isDirectory
        ? undefined
        : this.getBaseNameSelection(oldName),
      validate: (value) => this.validateRename(value, oldName, treeItem.uri),
    });
    if (!newName || newName === oldName) {
      return;
    }

    // 检查是否有未保存更改：重命名磁盘文件会孤立 dirty editor
    if (!treeItem.isDirectory && this.hasUnsavedChanges(treeItem.uri)) {
      const proceed = await vscode.window.showWarningMessage(
        vscode.l10n.t(
          "{0} has unsaved changes. Renaming will abandon them. Continue?",
          oldName,
        ),
        { modal: true },
        vscode.l10n.t("Continue"),
      );
      if (!proceed) {
        return;
      }
    }

    try {
      const parentUri = vscode.Uri.joinPath(treeItem.uri, "..");
      const newUri = vscode.Uri.joinPath(parentUri, newName);
      await vscode.workspace.fs.rename(treeItem.uri, newUri);
      this.treeProvider.refresh();
    } catch (error) {
      vscode.window.showErrorMessage(
        vscode.l10n.t(
          "Failed to rename: {0}",
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  }

  /**
   * 删除文件/文件夹（尝试移动到回收站）
   * 尊重 VSCode 自带文件树的 explorer.confirmDelete 设置：
   *   设为 false 时跳过确认直接删除；设为 true 时弹出确认对话框。
   * 支持多选批量删除。
   */
  public async delete(items: TerminalFileTreeItem[]): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }
    const confirmDelete = ConfigManager.getExplorerConfirmDelete();

    await this.doDelete(items, {
      useTrash: true,
      confirmMessage: vscode.l10n.t("Move to Trash"),
      skipConfirmation: !confirmDelete,
    });
  }

  /**
   * 永久删除文件/文件夹（不经过回收站）
   * 始终显示确认对话框（与 VSCode Shift+Delete 行为一致）。
   * 支持多选批量删除。
   */
  public async deletePermanently(items: TerminalFileTreeItem[]): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }
    await this.doDelete(items, {
      useTrash: false,
      confirmMessage: vscode.l10n.t("Delete Permanently"),
      skipConfirmation: false,
    });
  }

  /**
   * 下载文件/文件夹到本地。
   * 仅在 VSCode 远程模式下可见（package.json 菜单 when: remoteName != ''）。
   * 注意：remoteName 在本地窗口的值是空字符串 ''（而非 null），官方定义见
   * vscode 源码 contextkeys.ts 的 RemoteNameContext，故必须用 != '' 判断，
   * 用 != null 在本地会恒为 true 导致按钮误显示。
   * 物理机本地文件系统不提供下载（本地文件复制无意义）。
   * 行为对齐官方 Explorer 的 explorer.download（FileDownload.doDownloadNative）：
   *  - 弹出保存对话框，默认定位在源文件所在位置
   *  - 通过 workspace.fs.copy 将远程文件复制到本地目标
   *  - 多选时逐个弹窗，用户取消一个则取消剩余
   */
  public async download(items: TerminalFileTreeItem[]): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }

    for (const item of items) {
      const name = this.getName(item);

      // 默认保存路径：源文件自身的路径。
      // 对话框默认定位在远程文件系统的源文件位置；若用户直接确认，
      // destination == item.uri，fs.copy 复制到自身不会产生副本，无副作用。
      // 要真正保存到物理机，用户需手动切换到对话框的"查看本地"选择路径。
      const defaultUri = item.uri;

      const destination = await vscode.window.showSaveDialog({
        saveLabel: vscode.l10n.t("Download"),
        title: vscode.l10n.t(
          "The filesystem is still remote. To download to your local machine, choose a local location.",
        ),
        defaultUri,
      });
      if (!destination) {
        // 用户取消一个下载，取消剩余（与官方 #86100 行为一致）
        return;
      }

      try {
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: vscode.l10n.t("Downloading"),
          },
          () =>
            vscode.workspace.fs.copy(item.uri, destination, {
              overwrite: true,
            }),
        );
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        vscode.window.showErrorMessage(
          vscode.l10n.t("Failed to download {0}: {1}", name, errMsg),
        );
      }
    }
  }

  /**
   * 在新窗口中打开文件夹。
   * 等价于在终端执行 `code <路径>`：通过官方内置命令 vscode.openFolder 实现，
   * 传入 forceNewWindow: true 强制新窗口打开。
   * 注意：vscode.openFolder 以同一窗口打开会关闭当前扩展宿主进程，
   * 因此一律使用新窗口，避免中断本扩展的运行。
   * 远程环境下传入的 uri 为 vscode-remote://，会在新窗口以远程宿主打开。
   */
  public async openFolderInNewWindow(
    items: TerminalFileTreeItem[],
  ): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }
    const item = items[0];
    if (!item.isDirectory) {
      return;
    }
    await vscode.commands.executeCommand("vscode.openFolder", item.uri, {
      forceNewWindow: true,
    });
  }

  /**
   * 在新窗口中打开当前根目录（终端 CWD）。
   * 供顶栏按钮使用（无树项参数）；无活动终端/CWD 时静默返回。
   * 打开方式与 openFolderInNewWindow 相同（vscode.openFolder + forceNewWindow）。
   */
  public async openCurrentFolder(): Promise<void> {
    const cwd = this.treeProvider.cwd;
    if (!cwd) {
      return;
    }
    await vscode.commands.executeCommand("vscode.openFolder", cwd, {
      forceNewWindow: true,
    });
  }

  /**
   * 在新窗口中打开文件夹下的工作区。
   * 优先查找所选文件夹顶层的 .code-workspace 文件：
   *  - 找到多个 → QuickPick 让用户选择
   *  - 恰好一个 → 直接打开
   *  - 没有 → 提示未找到
   * 打开方式与 openFolderInNewWindow 相同（vscode.openFolder 支持 workspace 文件 URI）。
   */
  public async openWorkspaceInNewWindow(
    items: TerminalFileTreeItem[],
  ): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }
    const item = items[0];
    if (!item.isDirectory) {
      return;
    }

    let workspaceFiles: vscode.Uri[] = [];
    try {
      const entries = await vscode.workspace.fs.readDirectory(item.uri);
      workspaceFiles = entries
        .filter(
          ([name, type]) =>
            type === vscode.FileType.File && name.endsWith(".code-workspace"),
        )
        .map(([name]) => vscode.Uri.joinPath(item.uri, name));
    } catch (error) {
      vscode.window.showErrorMessage(
        vscode.l10n.t(
          "Failed to list workspace files in {0}: {1}",
          item.uri.fsPath,
          error instanceof Error ? error.message : String(error),
        ),
      );
      return;
    }

    if (workspaceFiles.length === 0) {
      vscode.window.showWarningMessage(
        vscode.l10n.t("No .code-workspace file found in {0}.", item.uri.fsPath),
      );
      return;
    }

    let target: vscode.Uri;
    if (workspaceFiles.length === 1) {
      target = workspaceFiles[0];
    } else {
      const picked = await vscode.window.showQuickPick(
        workspaceFiles.map((uri) => ({
          label: uri.path.split("/").pop() || uri.fsPath,
          description: uri.fsPath,
          uri,
        })),
        {
          title: vscode.l10n.t(
            "Select a workspace file to open in a new window",
          ),
          placeHolder: vscode.l10n.t(
            "Select a workspace file to open in a new window",
          ),
          matchOnDescription: true,
        },
      );
      if (!picked) {
        return;
      }
      target = picked.uri;
    }

    await vscode.commands.executeCommand("vscode.openFolder", target, {
      forceNewWindow: true,
    });
  }

  /**
   * 复制路径到剪贴板。
   * 支持多选（; 分隔），是否加双引号由 tree-enhancer.terminalExplorer.copyPathQuote 控制。
   */
  public async copyPath(items: TerminalFileTreeItem[]): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }
    const quote = ConfigManager.getCopyPathQuote();
    const paths = items.map((item) => item.uri.fsPath);
    const text =
      paths.length === 1
        ? quote
          ? `"${paths[0]}"`
          : paths[0]
        : paths.map((p) => (quote ? `"${p}"` : p)).join(";");
    await vscode.env.clipboard.writeText(text);
  }

  /**
   * 复制选中项到扩展内部剪贴板（可多次粘贴）。
   * 多选里同时包含父目录与子项时只保留顶层，见 ClipboardState。
   */
  public async copy(items: TerminalFileTreeItem[]): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }
    this.clipboard.setCopy(items.map((item) => item.uri));
  }

  /**
   * 剪切选中项到扩展内部剪贴板（粘贴成功后清空）。
   */
  public async cut(items: TerminalFileTreeItem[]): Promise<void> {
    if (!this.ensureSelection(items)) {
      return;
    }
    this.clipboard.setCut(items.map((item) => item.uri));
  }

  /**
   * 粘贴扩展内部剪贴板的内容。
   *
   * 目标目录与官方 Explorer 一致：选中目录则粘进该目录，选中文件则粘到其父目录，
   * 无选中则粘到当前 CWD。复制按 explorer.incrementalNaming 处理同名（见
   * findAvailableDestination）；剪切在 simple/smart 下遇到同名项报冲突，
   * 只有 disabled 在用户确认后替换，替换前显式删除目标。
   *
   * 目标位于源目录内时跳过该源：官方把这种情况作为错误抛出，这里按跳过处理
   * 并在结果里汇总，避免多选时一个非法项中断整次粘贴。剪切到源自身所在位置
   * 没有意义，同样跳过；复制到源自身所在位置则生成副本。
   */
  public async paste(items: TerminalFileTreeItem[]): Promise<void> {
    const targetDir = this.getParentDir(items);
    const contents = this.clipboard.contents;
    if (!targetDir || !contents) {
      return;
    }

    const naming = ConfigManager.getExplorerIncrementalNaming();
    const failures: unknown[] = [];
    const succeeded: vscode.Uri[] = [];
    let skipped = 0;

    for (const source of contents.uris) {
      const name = this.getUriName(source);
      let destination = vscode.Uri.joinPath(targetDir, name);
      try {
        if (isSameOrDescendantPath(source.fsPath, targetDir.fsPath)) {
          skipped += 1;
          continue;
        }

        const stat = await vscode.workspace.fs.stat(source);
        const isDirectory = (stat.type & vscode.FileType.Directory) !== 0;

        if (contents.mode === "copy") {
          if (isSamePath(source.fsPath, destination.fsPath)) {
            // 原地复制：simple/smart 下官方会继续找不冲突的名字。disabled 的
            // 「替换」对自己没有意义（覆盖源不会产生副本），同样按 simple 生成副本。
            destination = await this.findAvailableDestination(
              targetDir,
              name,
              isDirectory,
              naming === "disabled" ? "simple" : naming,
            );
            await vscode.workspace.fs.copy(source, destination, {
              overwrite: false,
            });
          } else if (naming === "disabled") {
            // 与官方 findValidPasteFileTarget 相同：disabled 时才询问是否覆盖
            if (
              (await this.exists(destination)) &&
              !(await this.confirmReplace(name))
            ) {
              continue;
            }
            await vscode.workspace.fs.copy(source, destination, {
              overwrite: true,
            });
          } else {
            destination = await this.findAvailableDestination(
              targetDir,
              name,
              isDirectory,
              naming,
            );
            await vscode.workspace.fs.copy(source, destination, {
              overwrite: false,
            });
          }
        } else {
          if (isSamePath(source.fsPath, destination.fsPath)) {
            skipped += 1;
            continue;
          }
          if (await this.exists(destination)) {
            if (naming !== "disabled") {
              // 官方在 simple/smart 下以 overwrite=false 执行移动，目标已存在时
              // 文件服务抛出 FILE_MOVE_CONFLICT，不会覆盖
              throw new Error(
                vscode.l10n.t(
                  "An item named {0} already exists in the destination folder.",
                  name,
                ),
              );
            }
            if (!(await this.confirmReplace(name))) {
              continue;
            }
            // 显式删除用户确认替换的目标；不使用 rename 的 overwrite，
            // 避免它在未询问时递归删除已存在的目录
            await vscode.workspace.fs.delete(destination, {
              recursive: true,
              useTrash: false,
            });
          }
          await this.move(source, destination);
        }
        succeeded.push(source);
      } catch (error) {
        failures.push(error);
        log.error(
          `[File Operations] Failed to paste ${source.fsPath} to ${destination.fsPath}:`,
          error,
        );
      }
    }

    if (succeeded.length > 0) {
      this.treeProvider.refresh();
      if (contents.mode === "cut") {
        // 只移除已成功的项；失败项保留在剪贴板里，便于重试
        this.clipboard.removeCutItems(succeeded);
      }
    }
    this.reportPasteResult(failures, skipped);
  }

  // -----------------------------------------------------------------
  // 私有方法
  // -----------------------------------------------------------------

  /**
   * 无选中项时提示用户并返回 false。
   * 命令面板与键位都能在没有选中任何节点时触发这些命令，静默返回会让用户
   * 以为扩展没有响应；右键菜单与标题栏按钮的调用点则不受影响。
   */
  private ensureSelection(items: TerminalFileTreeItem[]): boolean {
    if (items.length > 0) {
      return true;
    }
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        "Please select a file in the Terminal File Explorer first.",
      ),
    );
    return false;
  }

  /**
   * 获取父目录 URI。
   * 有选中项时取其所在目录；无选中项时回退到当前 CWD（供标题栏按钮使用）。
   */
  private getParentDir(items: TerminalFileTreeItem[]): vscode.Uri | undefined {
    if (items.length > 0) {
      const treeItem = items[0];
      return treeItem.isDirectory
        ? treeItem.uri
        : vscode.Uri.joinPath(treeItem.uri, "..");
    }
    return this.treeProvider.cwd;
  }

  /** 剪贴板只存 URI，名字从 URI path 取末段 */
  private getUriName(uri: vscode.Uri): string {
    return uri.path.split("/").pop() || uri.authority;
  }

  /**
   * 询问是否替换已存在的同名项。复制与剪切共用，确认后由调用方完成替换。
   */
  private async confirmReplace(name: string): Promise<boolean> {
    const replace = await vscode.window.showWarningMessage(
      vscode.l10n.t(
        "A file or folder with the name {0} already exists in the destination folder. Do you want to replace it?",
        name,
      ),
      { modal: true },
      vscode.l10n.t("Replace"),
    );
    return replace !== undefined;
  }

  /**
   * 复制粘贴的重名处理，对应官方 findValidPasteFileTarget 的循环：
   * simple/smart 时只要候选名已被占用就生成下一个，直到不冲突。
   * 存在性用 fs.stat 判断而不是树节点：文件树是懒加载的，未展开目录里的
   * 同名项不在树模型中，用树判断会漏掉冲突。
   */
  private async findAvailableDestination(
    targetDir: vscode.Uri,
    name: string,
    isDirectory: boolean,
    naming: Exclude<IncrementalNaming, "disabled">,
  ): Promise<vscode.Uri> {
    let candidateName = name;
    let candidate = vscode.Uri.joinPath(targetDir, candidateName);
    while (await this.exists(candidate)) {
      candidateName = incrementFileName(candidateName, isDirectory, naming);
      candidate = vscode.Uri.joinPath(targetDir, candidateName);
    }
    return candidate;
  }

  /**
   * 剪切粘贴的移动。
   * 优先 rename（同一挂载点上是原子操作，目录也只改目录项）；跨挂载点 rename
   * 会失败，此时退化为 copy + delete。这里不传 overwrite：目标冲突已在调用方
   * 处理，rename 若再遇到已存在的目标必须报错，不能递归删除它。删除不用回收站：
   * 这是移动语义，源位置的内容已经复制到目标，再进回收站只会留下无用副本。
   * copy 成功而 delete 失败时目标已存在、源也还在，必须把错误交给上层汇总，
   * 并在提示里说明这一状态。
   */
  private async move(
    source: vscode.Uri,
    destination: vscode.Uri,
  ): Promise<void> {
    try {
      await vscode.workspace.fs.rename(source, destination);
    } catch (error) {
      if (!isCrossDeviceError(error)) {
        throw error;
      }
      log.info(
        `[File Operations] Rename across devices, falling back to copy: ${source.fsPath} -> ${destination.fsPath}`,
      );
      await vscode.workspace.fs.copy(source, destination, {
        overwrite: false,
      });
      try {
        await vscode.workspace.fs.delete(source, {
          recursive: true,
          useTrash: false,
        });
      } catch (deleteError) {
        log.error(
          `[File Operations] Copied but failed to remove source ${source.fsPath}:`,
          deleteError,
        );
        throw new Error(
          vscode.l10n.t(
            "Copied to the destination, but failed to remove the source: {0}",
            getErrorMessage(deleteError),
          ),
        );
      }
    }
  }

  /** 目标位置是否已存在；stat 失败按不存在处理，交由后续操作报真实错误 */
  private async exists(uri: vscode.Uri): Promise<boolean> {
    try {
      await vscode.workspace.fs.stat(uri);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 汇总粘贴结果：失败只弹一句，原因取第一条错误的原始文本，
   * 每一项的来源、目标与错误都已写入日志。
   */
  private reportPasteResult(failures: unknown[], skipped: number): void {
    if (failures.length === 0 && skipped === 0) {
      return;
    }

    const skipMessage =
      skipped === 1
        ? vscode.l10n.t(
            "1 item was skipped: the target is the source or inside it",
          )
        : vscode.l10n.t(
            "{0} items were skipped: the target is the source or inside it",
            String(skipped),
          );

    if (failures.length === 0) {
      void vscode.window.showWarningMessage(skipMessage);
      return;
    }

    const reason = getErrorMessage(failures[0]);
    if (failures.length === 1) {
      vscode.window.showErrorMessage(
        skipped > 0
          ? vscode.l10n.t("Paste failed: {0}. {1}", reason, skipMessage)
          : vscode.l10n.t("Paste failed: {0}", reason),
      );
      return;
    }
    vscode.window.showErrorMessage(
      skipped > 0
        ? vscode.l10n.t(
            "{0} items failed to paste: {1}. {2}",
            String(failures.length),
            reason,
            skipMessage,
          )
        : vscode.l10n.t(
            "{0} items failed to paste: {1}",
            String(failures.length),
            reason,
          ),
    );
  }

  /**
   * 统一的删除实现，支持多选
   * @param skipConfirmation 设为 true 时跳过确认对话框（尊重 explorer.confirmDelete）
   */
  private async doDelete(
    items: TerminalFileTreeItem[],
    options: {
      useTrash: boolean;
      confirmMessage: string;
      skipConfirmation: boolean;
    },
  ): Promise<void> {
    // 尊重用户配置：不提示时直接执行，否则弹出确认对话框
    if (!options.skipConfirmation) {
      const names = items.map((item) => this.getName(item));
      const confirmText =
        items.length === 1
          ? this.getSingleDeleteMessage(names[0], items[0].isDirectory)
          : vscode.l10n.t(
              "Are you sure you want to delete {0} items?",
              String(items.length),
            );

      const choice = await vscode.window.showWarningMessage(
        confirmText,
        { modal: true },
        options.confirmMessage,
      );
      if (!choice) {
        return;
      }
    }

    const failures: DeleteFailure[] = [];
    for (const item of items) {
      const error = await this.deleteItem(item, options.useTrash);
      if (error !== undefined) {
        failures.push({ item, error });
      }
    }

    this.treeProvider.refresh();
    if (failures.length > 0) {
      this.reportDeleteFailures(failures, options.useTrash);
    }
  }

  /**
   * 删除单项，返回失败原因；成功时返回 undefined。
   *
   * 公开 API 没有「该位置不支持回收站」的专用 code：这类失败与权限不足、连接中断
   * 一样只表现为通用错误，能区分的只有会随界面语言变化的文本，无法可靠判断。
   * 因此回收站失败时保留原始原因，并在提示里提供「彻底删除」入口，由用户显式选择。
   */
  private async deleteItem(
    item: TerminalFileTreeItem,
    useTrash: boolean,
  ): Promise<unknown | undefined> {
    try {
      await vscode.workspace.fs.delete(item.uri, {
        recursive: item.isDirectory,
        useTrash,
      });
      return undefined;
    } catch (error) {
      return error;
    }
  }

  /**
   * 报告删除失败：界面只给一句原始原因，详情写日志，文件保持原样。
   * 所有删除结束后统一报告，避免批量失败时逐项叠加提示。
   * 回收站失败时附带「彻底删除」按钮；彻底删除自身再失败时不再附带，
   * 否则按钮会重新触发同一个失败，形成循环。
   */
  private reportDeleteFailures(
    failures: DeleteFailure[],
    offerPermanentDelete: boolean,
  ): void {
    for (const { item, error } of failures) {
      log.error(
        `[File Operations] Failed to delete ${this.getName(item)}:`,
        error,
      );
    }

    const reason = getErrorMessage(failures[0].error);
    const message =
      failures.length === 1
        ? vscode.l10n.t("Delete failed: {0}", reason)
        : vscode.l10n.t(
            "{0} items failed to delete: {1}",
            String(failures.length),
            reason,
          );

    if (!offerPermanentDelete) {
      void vscode.window.showErrorMessage(message);
      return;
    }

    // 提示在删除循环结束后弹出，不会挡住后续项；这里不等用户关闭：
    // 带按钮的通知会停留到用户处理，await 会让命令一直挂起。
    const action = vscode.l10n.t("Delete Permanently");
    void vscode.window.showErrorMessage(message, action).then((choice) => {
      if (choice === action) {
        void this.deletePermanently(failures.map(({ item }) => item));
      }
    });
  }

  /**
   * 单文件删除的确认消息
   */
  private getSingleDeleteMessage(name: string, isDirectory: boolean): string {
    return isDirectory
      ? vscode.l10n.t(
          "Are you sure you want to delete folder {0} and all its contents?",
          name,
        )
      : vscode.l10n.t("Are you sure you want to delete file {0}?", name);
  }

  private getName(treeItem: TerminalFileTreeItem): string {
    return (
      (treeItem.label as string) || treeItem.uri.path.split("/").pop() || ""
    );
  }

  /**
   * 检查文件是否在 dirty（未保存）的编辑器中打开。
   * 使用 workspace.textDocuments 覆盖所有已打开文档（含后台标签页），
   * 而非仅 visibleTextEditors（会漏掉后台打开的未保存文件）。
   */
  private hasUnsavedChanges(uri: vscode.Uri): boolean {
    return vscode.workspace.textDocuments.some(
      (doc) => doc.uri.fsPath === uri.fsPath && doc.isDirty,
    );
  }

  private getBaseNameSelection(fileName: string): [number, number] {
    const dotIndex = fileName.lastIndexOf(".");
    if (dotIndex > 0) {
      return [0, dotIndex];
    }
    return [0, fileName.length];
  }

  /**
   * 通过 createInputBox 弹出带右上角关闭按钮的名称输入框。
   * 相比 showInputBox（只能 ESC 关闭），提供显式关闭按钮，
   * 使新建/重命名窗口的关闭方式与用户预期一致。
   * 校验逻辑通过 validate 回调接入，与 showInputBox 的 validateInput 语义等价。
   */
  private showNameInputBox(options: {
    title: string;
    prompt: string;
    placeholder?: string;
    value?: string;
    valueSelection?: [number, number];
    validate?: (value: string) => string | null | Thenable<string | null>;
  }): Thenable<string | undefined> {
    return new Promise<string | undefined>((resolve) => {
      const inputBox = vscode.window.createInputBox();
      inputBox.title = options.title;
      inputBox.prompt = options.prompt;
      if (options.placeholder) {
        inputBox.placeholder = options.placeholder;
      }
      if (options.value !== undefined) {
        inputBox.value = options.value;
      }
      if (options.valueSelection) {
        inputBox.valueSelection = options.valueSelection;
      }

      // 右上角关闭按钮：点击等价于 ESC 取消
      const closeButton: vscode.QuickInputButton = {
        iconPath: new vscode.ThemeIcon("close"),
        tooltip: vscode.l10n.t("Close"),
      };
      inputBox.buttons = [closeButton];

      let resolved = false;
      const finish = (value: string | undefined): void => {
        if (resolved) {
          return;
        }
        resolved = true;
        inputBox.dispose();
        resolve(value);
      };

      // 异步校验：与 showInputBox 的 validateInput 保持一致
      const validate = (value: string): void => {
        const result = options.validate?.(value);
        if (
          result &&
          typeof (result as Thenable<string | null>).then === "function"
        ) {
          (result as Thenable<string | null>).then((msg) => {
            inputBox.validationMessage = msg ?? undefined;
          });
        } else {
          inputBox.validationMessage = (result as string | null) ?? undefined;
        }
      };

      inputBox.onDidChangeValue(validate);

      // 点击关闭按钮 → 取消
      inputBox.onDidTriggerButton((button) => {
        if (button === closeButton) {
          inputBox.hide();
        }
      });

      // 回车确认
      inputBox.onDidAccept(() => {
        finish(inputBox.value);
      });

      // 失焦/ESC/关闭按钮 → 视为取消
      inputBox.onDidHide(() => {
        finish(undefined);
      });

      // 初始值也需要先跑一次校验（对应 showInputBox 对初始 value 的即时校验）
      if (options.value !== undefined) {
        validate(options.value);
      }

      inputBox.show();
    });
  }

  /**
   * 校验新建名称：非空、非法字符、目标已存在同名项。
   * @param parentDir 目标目录（用于同名冲突校验）
   */
  private validateFileName(
    name: string,
    parentDir: vscode.Uri,
  ): string | null | Thenable<string | null> {
    if (!name || name.trim().length === 0) {
      return vscode.l10n.t("Name cannot be empty");
    }
    if (/[/\\:*?"<>|]/.test(name)) {
      return vscode.l10n.t(
        'Name contains invalid characters: / \\ : * ? " < > |',
      );
    }
    // 对齐官方资源管理器：目标位置已存在同名文件/文件夹时提示冲突
    // （vscode.window.showInputBox 的 validateInput 支持异步校验）
    return this.checkExists(
      vscode.Uri.joinPath(parentDir, name),
      vscode.l10n.t(
        "A file or folder with the name {0} already exists in this location.",
        name,
      ),
    );
  }

  /**
   * 校验重命名新名称：非空、未变更、非法字符、目标已存在同名项。
   */
  private validateRename(
    newName: string,
    oldName: string,
    uri: vscode.Uri,
  ): string | null | Thenable<string | null> {
    if (!newName || newName.trim().length === 0) {
      return vscode.l10n.t("Name cannot be empty");
    }
    if (newName === oldName) {
      return vscode.l10n.t("New name is the same as the current name");
    }
    if (/[/\\:*?"<>|]/.test(newName)) {
      return vscode.l10n.t(
        'Name contains invalid characters: / \\ : * ? " < > |',
      );
    }
    // 重命名成目标目录已存在的另一个名字时提示冲突
    const parentUri = vscode.Uri.joinPath(uri, "..");
    const targetUri = vscode.Uri.joinPath(parentUri, newName);
    if (targetUri.toString() === uri.toString()) {
      return null;
    }
    return this.checkExists(
      targetUri,
      vscode.l10n.t(
        "A file or folder with the name {0} already exists in this location.",
        newName,
      ),
    );
  }

  /**
   * 异步检查目标是否已存在，存在时返回冲突提示，否则返回 null。
   */
  private checkExists(
    uri: vscode.Uri,
    conflictMessage: string,
  ): Promise<string | null> {
    return new Promise<string | null>((resolve) => {
      vscode.workspace.fs.stat(uri).then(
        () => resolve(conflictMessage),
        () => resolve(null),
      );
    });
  }
}

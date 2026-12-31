import * as vscode from "vscode";
import { openFolderInNewWindow } from "./utils/openFolder";

/**
 * 在源代码管理视图的仓库右键菜单中，用新窗口打开仓库根目录。
 *
 * 菜单传入仓库的 SourceControl 对象；从命令面板调用不带参数，仓库也可能尚未
 * 拿到 rootUri，两种情况都提示用户先选择仓库。rootUri 原样交给 vscode.openFolder，
 * 不重新拼接 fsPath，以保留远程仓库的 vscode-remote:// URI。
 */
export async function openRepositoryInNewWindow(
  sourceControl?: vscode.SourceControl,
): Promise<void> {
  const rootUri = sourceControl?.rootUri;
  if (!rootUri) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        "Please select a repository in the Source Control view first.",
      ),
    );
    return;
  }
  await openFolderInNewWindow(rootUri);
}

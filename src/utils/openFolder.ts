import * as vscode from "vscode";

/**
 * 在新窗口中打开指定文件夹。
 * 等价于在终端执行 `code <路径>`：通过官方内置命令 vscode.openFolder 实现。
 * 注意：以同一窗口打开会关闭当前扩展宿主进程，因此一律使用新窗口，避免中断
 * 本扩展的运行。远程环境下传入 vscode-remote:// URI 会在新窗口以远程宿主打开。
 */
export async function openFolderInNewWindow(uri: vscode.Uri): Promise<void> {
  await vscode.commands.executeCommand("vscode.openFolder", uri, {
    forceNewWindow: true,
  });
}

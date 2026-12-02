import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as vscode from "vscode";

import { ClipboardState } from "../../terminalExplorer/clipboardState";
import { FileOperationHandlers } from "../../terminalExplorer/fileOperations";
import type {
  TerminalFileTreeItem,
  TerminalFileTreeProvider,
} from "../../terminalExplorer/treeDataProvider";
import {
  __getCopyCalls,
  __getDeleteCalls,
  __getMessages,
  __getRenameCalls,
  __reset,
  __setConfig,
  __setCopyError,
  __setDeleteError,
  __setRenameError,
  __setVirtualFs,
  __setWarningResponse,
  type VirtualEntry,
} from "../vscodeStub";

/**
 * 粘贴行为：
 *  - 目标目录按官方 Explorer 规则解析（选中目录 / 选中文件的父目录 / CWD）
 *  - 复制按 explorer.incrementalNaming 处理同名，原地复制生成副本
 *  - 剪切同名在 simple/smart 下报冲突，disabled 询问后替换
 *  - 目标位于源目录内、或剪切到源自身时跳过并汇总说明
 *  - 多选部分失败合并成一条提示，剪切只保留失败项
 *  - 跨挂载点 rename 失败时退化为 copy + delete
 */

const file = (name: string, size = 1): VirtualEntry => ({
  name,
  kind: "file",
  size,
});

const dir = (name: string, children: VirtualEntry[] = []): VirtualEntry => ({
  name,
  kind: "dir",
  children,
});

const treeItem = (path: string, isDirectory = false): TerminalFileTreeItem =>
  ({
    label: path.split("/").pop() ?? "",
    uri: vscode.Uri.file(path),
    isDirectory,
  }) as unknown as TerminalFileTreeItem;

function createHandlers(cwd = "/root") {
  const state = { refreshed: 0 };
  const provider = {
    cwd: vscode.Uri.file(cwd),
    refresh() {
      state.refreshed++;
    },
  } as unknown as TerminalFileTreeProvider;
  const clipboard = new ClipboardState();
  return {
    state,
    clipboard,
    handlers: new FileOperationHandlers(provider, clipboard),
  };
}

function setup(children: VirtualEntry[], cwd = "/root") {
  __reset();
  __setVirtualFs("/root", children);
  return createHandlers(cwd);
}

async function exists(path: string): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(vscode.Uri.file(path));
    return true;
  } catch {
    return false;
  }
}

describe("粘贴目标目录", () => {
  test("选中目录：粘到该目录内", async () => {
    const { handlers } = setup([dir("other", [file("a.txt")]), dir("sub")]);

    await handlers.copy([treeItem("/root/other/a.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), [
      {
        source: "/root/other/a.txt",
        target: "/root/sub/a.txt",
        overwrite: false,
      },
    ]);
  });

  test("选中文件：粘到文件的父目录", async () => {
    const { handlers } = setup([
      dir("other", [file("a.txt")]),
      dir("sub", [file("b.txt")]),
    ]);

    await handlers.copy([treeItem("/root/other/a.txt")]);
    await handlers.paste([treeItem("/root/sub/b.txt")]);

    assert.equal(__getCopyCalls()[0].target, "/root/sub/a.txt");
  });

  test("无选中项：粘到当前 CWD 根目录", async () => {
    const { handlers } = setup([dir("other", [file("a.txt")]), dir("sub")]);

    await handlers.copy([treeItem("/root/other/a.txt")]);
    await handlers.paste([]);

    assert.equal(__getCopyCalls()[0].target, "/root/a.txt");
  });
});

describe("源与目标校验", () => {
  test("复制到源自身所在目录：生成副本而不是跳过", async () => {
    const { handlers } = setup([file("a.txt")]);

    await handlers.copy([treeItem("/root/a.txt")]);
    await handlers.paste([]);

    assert.deepEqual(__getCopyCalls(), [
      {
        source: "/root/a.txt",
        target: "/root/a copy.txt",
        overwrite: false,
      },
    ]);
    assert.equal(await exists("/root/a.txt"), true);
    assert.equal(await exists("/root/a copy.txt"), true);
  });

  test("把目录粘进自身内部：跳过并提示", async () => {
    const { handlers } = setup([dir("dir", [file("child.txt")])]);

    await handlers.copy([treeItem("/root/dir", true)]);
    await handlers.paste([treeItem("/root/dir", true)]);

    assert.deepEqual(__getCopyCalls(), []);
    assert.deepEqual(__getMessages().warning, [
      "1 item was skipped: the target is the source or inside it",
    ]);
  });

  test("多选嵌套时只复制顶层目录", async () => {
    const { handlers } = setup([dir("dir", [file("child.txt")]), dir("sub")]);

    await handlers.copy([
      treeItem("/root/dir", true),
      treeItem("/root/dir/child.txt"),
    ]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), [
      { source: "/root/dir", target: "/root/sub/dir", overwrite: false },
    ]);
  });
});

describe("复制粘贴同名：explorer.incrementalNaming", () => {
  test("simple：追加 copy，再次粘贴继续递增且剪贴板保留", async () => {
    const { handlers } = setup([
      dir("other", [file("a.txt")]),
      dir("sub", [file("a.txt")]),
    ]);

    await handlers.copy([treeItem("/root/other/a.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), [
      {
        source: "/root/other/a.txt",
        target: "/root/sub/a copy.txt",
        overwrite: false,
      },
      {
        source: "/root/other/a.txt",
        target: "/root/sub/a copy 2.txt",
        overwrite: false,
      },
    ]);
  });

  test("smart：在已有数字序号上递增", async () => {
    __reset();
    __setVirtualFs("/root", [
      dir("other", [file("a.txt")]),
      dir("sub", [file("a.txt"), file("a.1.txt")]),
    ]);
    __setConfig({ explorer: { incrementalNaming: "smart" } });
    const { handlers } = createHandlers();

    await handlers.copy([treeItem("/root/other/a.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), [
      {
        source: "/root/other/a.txt",
        target: "/root/sub/a.2.txt",
        overwrite: false,
      },
    ]);
  });

  test("disabled：同名时询问覆盖，确认后覆盖复制", async () => {
    __reset();
    __setVirtualFs("/root", [
      dir("other", [file("a.txt")]),
      dir("sub", [file("a.txt")]),
    ]);
    __setConfig({ explorer: { incrementalNaming: "disabled" } });
    __setWarningResponse("Replace");
    const { handlers } = createHandlers();

    await handlers.copy([treeItem("/root/other/a.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), [
      {
        source: "/root/other/a.txt",
        target: "/root/sub/a.txt",
        overwrite: true,
      },
    ]);
    assert.equal(__getMessages().warning.length, 1);
  });

  test("disabled：用户取消覆盖时不复制", async () => {
    __reset();
    __setVirtualFs("/root", [
      dir("other", [file("a.txt")]),
      dir("sub", [file("a.txt")]),
    ]);
    __setConfig({ explorer: { incrementalNaming: "disabled" } });
    __setWarningResponse(undefined);
    const { handlers } = createHandlers();

    await handlers.copy([treeItem("/root/other/a.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), []);
    assert.equal(__getMessages().error.length, 0);
  });
});

describe("剪切粘贴", () => {
  test("剪切到源自身所在位置：跳过并保留剪贴板", async () => {
    const { handlers, clipboard } = setup([file("a.txt")]);

    await handlers.cut([treeItem("/root/a.txt")]);
    await handlers.paste([]);

    assert.deepEqual(__getRenameCalls(), []);
    assert.equal(clipboard.contents?.mode, "cut");
    assert.deepEqual(__getMessages().warning, [
      "1 item was skipped: the target is the source or inside it",
    ]);
  });

  test("剪切同名文件：simple 下报冲突，源与目标都保留", async () => {
    const { handlers, clipboard } = setup([
      dir("other", [file("move.txt")]),
      dir("sub", [file("move.txt")]),
    ]);

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getRenameCalls(), []);
    assert.deepEqual(__getDeleteCalls(), []);
    assert.equal(await exists("/root/other/move.txt"), true);
    assert.equal(await exists("/root/sub/move.txt"), true);
    assert.deepEqual(__getMessages().error, [
      "Paste failed: An item named move.txt already exists in the destination folder.",
    ]);
    // 失败项保留在剪贴板里，用户改配置或换目标后可以重试
    assert.equal(clipboard.contents?.mode, "cut");
  });

  test("剪切同名非空目录：simple 下报冲突，目标树不被删除", async () => {
    const { handlers, clipboard } = setup([
      dir("other", [dir("project", [file("new.txt")])]),
      dir("sub", [dir("project", [file("old.txt")])]),
    ]);

    await handlers.cut([treeItem("/root/other/project", true)]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getRenameCalls(), []);
    assert.deepEqual(__getDeleteCalls(), []);
    assert.equal(await exists("/root/other/project/new.txt"), true);
    assert.equal(await exists("/root/sub/project/old.txt"), true);
    assert.equal(clipboard.contents?.mode, "cut");
  });

  test("剪切同名文件：disabled 确认后先删除目标再移动", async () => {
    __reset();
    __setVirtualFs("/root", [
      dir("other", [file("move.txt")]),
      dir("sub", [file("move.txt")]),
    ]);
    __setConfig({ explorer: { incrementalNaming: "disabled" } });
    __setWarningResponse("Replace");
    const { handlers, clipboard } = createHandlers();

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/sub/move.txt", useTrash: false },
    ]);
    assert.deepEqual(__getRenameCalls(), [
      {
        source: "/root/other/move.txt",
        target: "/root/sub/move.txt",
        overwrite: false,
      },
    ]);
    assert.equal(await exists("/root/other/move.txt"), false);
    assert.equal(await exists("/root/sub/move.txt"), true);
    assert.equal(clipboard.contents, undefined);
  });

  test("剪切成功后清空剪贴板", async () => {
    const { handlers, clipboard } = setup([
      dir("other", [file("move.txt")]),
      dir("sub"),
    ]);

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getRenameCalls(), [
      {
        source: "/root/other/move.txt",
        target: "/root/sub/move.txt",
        overwrite: false,
      },
    ]);
    assert.equal(clipboard.contents, undefined);
  });

  test("剪切粘贴失败时保留剪贴板，便于重试", async () => {
    const { handlers, clipboard } = setup([dir("other", [file("move.txt")])]);
    __setRenameError("/root/other/move.txt", new Error("EPERM: denied"));

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root", true)]);

    assert.equal(clipboard.contents?.mode, "cut");
    assert.deepEqual(__getMessages().error, ["Paste failed: EPERM: denied"]);
  });

  test("部分成功：只保留失败项", async () => {
    const { handlers, clipboard } = setup([
      dir("other", [file("a.txt"), file("b.txt")]),
      dir("sub"),
    ]);
    __setRenameError("/root/other/b.txt", new Error("EPERM: denied"));

    await handlers.cut([
      treeItem("/root/other/a.txt"),
      treeItem("/root/other/b.txt"),
    ]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.equal(await exists("/root/sub/a.txt"), true);
    assert.equal(await exists("/root/other/a.txt"), false);
    assert.equal(await exists("/root/other/b.txt"), true);
    assert.deepEqual(
      clipboard.contents?.uris.map((uri) => uri.fsPath),
      ["/root/other/b.txt"],
    );
    assert.equal(clipboard.contents?.mode, "cut");
  });
});

describe("跨挂载点回退", () => {
  test("rename 报 EXDEV 时复制后删除源，删除不用回收站", async () => {
    const { handlers } = setup([dir("other", [file("move.txt")]), dir("sub")]);
    __setRenameError(
      "/root/other/move.txt",
      Object.assign(
        new Error("EXDEV: cross-device link not permitted, rename failed"),
        { code: "EXDEV" },
      ),
    );

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.equal(__getRenameCalls().length, 1);
    assert.equal(__getRenameCalls()[0].overwrite, false);
    assert.deepEqual(__getCopyCalls(), [
      {
        source: "/root/other/move.txt",
        target: "/root/sub/move.txt",
        overwrite: false,
      },
    ]);
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/other/move.txt", useTrash: false },
    ]);
    assert.equal(await exists("/root/other/move.txt"), false);
    assert.equal(await exists("/root/sub/move.txt"), true);
    assert.deepEqual(__getMessages().error, []);
  });

  test("复制成功但删除源失败：提示目标已生成且源仍在", async () => {
    const { handlers, clipboard } = setup([
      dir("other", [file("move.txt")]),
      dir("sub"),
    ]);
    __setRenameError(
      "/root/other/move.txt",
      Object.assign(new Error("EXDEV: cross-device link"), { code: "EXDEV" }),
    );
    __setDeleteError("/root/other/move.txt", new Error("EBUSY: busy"));

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.equal(await exists("/root/other/move.txt"), true);
    assert.equal(await exists("/root/sub/move.txt"), true);
    assert.deepEqual(__getMessages().error, [
      "Paste failed: Copied to the destination, but failed to remove the source: EBUSY: busy",
    ]);
    assert.equal(clipboard.contents?.mode, "cut");
  });

  test("回退复制失败时报告错误，源文件保留", async () => {
    const { handlers } = setup([dir("other", [file("move.txt")]), dir("sub")]);
    __setRenameError(
      "/root/other/move.txt",
      Object.assign(new Error("EXDEV: cross-device link"), { code: "EXDEV" }),
    );
    __setCopyError("/root/other/move.txt", new Error("EACCES: denied"));

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getDeleteCalls(), []);
    assert.equal(await exists("/root/other/move.txt"), true);
    assert.deepEqual(__getMessages().error, ["Paste failed: EACCES: denied"]);
  });

  test("非跨挂载点的 rename 失败不回退", async () => {
    const { handlers } = setup([dir("other", [file("move.txt")]), dir("sub")]);
    __setRenameError("/root/other/move.txt", new Error("EPERM: denied"));

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), []);
    assert.deepEqual(__getDeleteCalls(), []);
  });

  test("纯文本 EXDEV 不应触发回退", async () => {
    const { handlers } = setup([dir("other", [file("move.txt")]), dir("sub")]);
    __setRenameError(
      "/root/other/move.txt",
      Object.assign(
        new Error(
          "EPERM: operation not permitted, rename '/mnt/EXDEV/cross-device/move.txt'",
        ),
        { code: "EPERM" },
      ),
    );

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), []);
    assert.deepEqual(__getDeleteCalls(), []);
    assert.deepEqual(__getMessages().error, [
      "Paste failed: EPERM: operation not permitted, rename '/mnt/EXDEV/cross-device/move.txt'",
    ]);
  });
});

describe("结果汇总", () => {
  test("多选部分失败：所有失败合并成一条提示", async () => {
    const { handlers, state } = setup([
      dir("other", [file("a.txt"), file("b.txt"), file("c.txt")]),
      dir("sub"),
    ]);
    __setCopyError("/root/other/b.txt", new Error("fail-b"));
    __setCopyError("/root/other/c.txt", new Error("fail-c"));

    await handlers.copy([
      treeItem("/root/other/a.txt"),
      treeItem("/root/other/b.txt"),
      treeItem("/root/other/c.txt"),
    ]);
    await handlers.paste([treeItem("/root/sub", true)]);

    const { error } = __getMessages();
    assert.equal(error.length, 1);
    assert.equal(error[0], "2 items failed to paste: fail-b");
    assert.equal(state.refreshed, 1);
  });

  test("同时存在跳过与失败时，两段都写成完整句子", async () => {
    const { handlers } = setup([
      dir("dir", [file("child.txt")]),
      dir("other", [file("b.txt")]),
    ]);
    __setCopyError("/root/other/b.txt", new Error("fail-b"));

    await handlers.copy([
      treeItem("/root/dir", true),
      treeItem("/root/other/b.txt"),
    ]);
    await handlers.paste([treeItem("/root/dir", true)]);

    assert.deepEqual(__getMessages().error, [
      "Paste failed: fail-b. 1 item was skipped: the target is the source or inside it",
    ]);
  });

  test("disabled 多选：拒绝替换后继续处理其余项", async () => {
    __reset();
    __setVirtualFs("/root", [
      dir("other", [file("a.txt"), file("b.txt")]),
      dir("sub", [file("a.txt")]),
    ]);
    __setConfig({ explorer: { incrementalNaming: "disabled" } });
    __setWarningResponse(undefined);
    const { handlers, clipboard } = createHandlers();

    await handlers.copy([
      treeItem("/root/other/a.txt"),
      treeItem("/root/other/b.txt"),
    ]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getCopyCalls(), [
      {
        source: "/root/other/b.txt",
        target: "/root/sub/b.txt",
        overwrite: true,
      },
    ]);
    assert.equal(__getMessages().warning.length, 1);
    assert.deepEqual(__getMessages().error, []);
    assert.equal(clipboard.contents?.mode, "copy");
  });
});

describe("键位清单", () => {
  test("复制、剪切、粘贴声明 mac 键位", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      contributes: {
        keybindings: Array<{ command: string; mac?: string }>;
      };
    };
    const macOf = (command: string): string | undefined =>
      pkg.contributes.keybindings.find((entry) => entry.command === command)
        ?.mac;

    assert.equal(macOf("tree-enhancer.copy"), "cmd+c");
    assert.equal(macOf("tree-enhancer.cut"), "cmd+x");
    assert.equal(macOf("tree-enhancer.paste"), "cmd+v");
  });
});

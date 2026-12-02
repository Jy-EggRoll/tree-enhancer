import { test, describe } from "node:test";
import assert from "node:assert/strict";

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
  __setRenameError,
  __setVirtualFs,
  __setWarningResponse,
  type VirtualEntry,
} from "../vscodeStub";

/**
 * 粘贴行为：
 *  - 目标目录按官方 Explorer 规则解析（选中目录 / 选中文件的父目录 / CWD）
 *  - 复制按 explorer.incrementalNaming 处理同名，剪切同名直接覆盖
 *  - 源与目标相同、或目标位于源目录内时跳过并汇总说明
 *  - 多选部分失败合并成一条提示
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
  test("粘贴到源自身所在目录：跳过并提示", async () => {
    const { handlers } = setup([file("a.txt")]);

    await handlers.copy([treeItem("/root/a.txt")]);
    await handlers.paste([]);

    assert.deepEqual(__getCopyCalls(), []);
    assert.deepEqual(__getMessages().warning, [
      "Skipped 1 items: the target is the source or inside it",
    ]);
  });

  test("把目录粘进自身内部：跳过并提示", async () => {
    const { handlers } = setup([dir("dir", [file("child.txt")])]);

    await handlers.copy([treeItem("/root/dir", true)]);
    await handlers.paste([treeItem("/root/dir", true)]);

    assert.deepEqual(__getCopyCalls(), []);
    assert.deepEqual(__getMessages().warning, [
      "Skipped 1 items: the target is the source or inside it",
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
  test("同名直接覆盖，粘贴成功后清空剪贴板", async () => {
    const { handlers, clipboard } = setup([
      dir("other", [file("move.txt")]),
      dir("sub", [file("move.txt")]),
    ]);

    await handlers.cut([treeItem("/root/other/move.txt")]);
    await handlers.paste([treeItem("/root/sub", true)]);

    assert.deepEqual(__getRenameCalls(), [
      {
        source: "/root/other/move.txt",
        target: "/root/sub/move.txt",
        overwrite: true,
      },
    ]);
    assert.equal(await exists("/root/other/move.txt"), false);
    assert.equal(await exists("/root/sub/move.txt"), true);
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
    assert.deepEqual(__getCopyCalls(), [
      {
        source: "/root/other/move.txt",
        target: "/root/sub/move.txt",
        overwrite: true,
      },
    ]);
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/other/move.txt", useTrash: false },
    ]);
    assert.equal(await exists("/root/other/move.txt"), false);
    assert.equal(await exists("/root/sub/move.txt"), true);
    assert.deepEqual(__getMessages().error, []);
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

  test("同时存在跳过与失败时，跳过数量并入同一条提示", async () => {
    const { handlers } = setup([file("a.txt"), dir("other", [file("b.txt")])]);
    __setCopyError("/root/other/b.txt", new Error("fail-b"));

    await handlers.copy([
      treeItem("/root/a.txt"),
      treeItem("/root/other/b.txt"),
    ]);
    await handlers.paste([]);

    assert.deepEqual(__getMessages().error, [
      "Paste failed: fail-b (1 skipped)",
    ]);
  });
});

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as vscode from "vscode";

import { FileOperationHandlers } from "../../terminalExplorer/fileOperations";
import type {
  TerminalFileTreeItem,
  TerminalFileTreeProvider,
} from "../../terminalExplorer/treeDataProvider";
import {
  __getDeleteCalls,
  __getErrorActions,
  __getMessages,
  __reset,
  __setConfig,
  __setDeleteError,
  __setErrorResponse,
  __setVirtualFs,
  __setWarningResponse,
  type VirtualEntry,
} from "../vscodeStub";

/**
 * 删除失败的统一提示。
 *
 * 回归动机：此前回收站失败会先弹「是否彻底删除」，用户确认后才看到真正的错误，
 * 且提示按错误码分成四类、各带一段建议。现在只提示一句原始原因，详情写日志，
 * 并在提示里附带「彻底删除」按钮；彻底删除自身失败时只报原因，不再附带按钮，
 * 否则按钮会重新触发同一个失败。
 */

const file = (name: string, size = 1): VirtualEntry => ({
  name,
  kind: "file",
  size,
});

const treeItem = (name: string, isDirectory = false): TerminalFileTreeItem =>
  ({
    label: name,
    uri: vscode.Uri.file(`/root/${name}`),
    isDirectory,
  }) as unknown as TerminalFileTreeItem;

function createHandlers() {
  const state = { refreshed: 0 };
  const provider = {
    refresh() {
      state.refreshed++;
    },
  } as unknown as TerminalFileTreeProvider;
  return { state, handlers: new FileOperationHandlers(provider) };
}

/**
 * 每个用例自行复位：测试被打包成单个模块，各测试文件的顶层 beforeEach
 * 都注册在同一个根套件上，不能假设只有本文件的钩子会执行。
 */
function setup(): void {
  __reset();
  // 跳过「移至回收站」的确认对话框，本文件只验证失败后的处理
  __setConfig({ explorer: { confirmDelete: false } });
}

/** 提示里的按钮点击走微任务链，断言前需要让回调跑完 */
function flushAsync(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe("删除失败", () => {
  test("移至回收站失败：提示一句原因并附带彻底删除按钮，文件保留", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt")]);
    __setDeleteError(
      "/root/a.txt",
      new Error("EACCES: permission denied, unlink '/root/a.txt'"),
    );
    const { state, handlers } = createHandlers();

    await handlers.delete([treeItem("a.txt")]);

    const { error, warning } = __getMessages();
    assert.equal(warning.length, 0);
    assert.deepEqual(error, [
      "Delete failed: EACCES: permission denied, unlink '/root/a.txt'",
    ]);
    assert.deepEqual(__getErrorActions(), [["Delete Permanently"]]);
    assert.equal(
      (await vscode.workspace.fs.stat(vscode.Uri.file("/root/a.txt"))).size,
      1,
    );
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/a.txt", useTrash: true },
    ]);
    assert.equal(state.refreshed, 1);
  });

  test("点击彻底删除按钮：经确认后直接删除该文件", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt")]);
    __setDeleteError(
      "/root/a.txt",
      new Error("ENOTSUP: provider does not support trash"),
      true,
    );
    __setErrorResponse("Delete Permanently");
    __setWarningResponse("Delete Permanently");
    const { handlers } = createHandlers();

    await handlers.delete([treeItem("a.txt")]);
    await flushAsync();

    assert.deepEqual(__getMessages().warning, [
      "Are you sure you want to delete file a.txt?",
    ]);
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/a.txt", useTrash: true },
      { path: "/root/a.txt", useTrash: false },
    ]);
    await assert.rejects(
      async () => vscode.workspace.fs.stat(vscode.Uri.file("/root/a.txt")),
      /ENOENT/,
    );
  });

  test("彻底删除失败：只提示一句原因，不再附带按钮", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt")]);
    __setDeleteError(
      "/root/a.txt",
      new Error("EPERM: operation not permitted"),
    );
    __setWarningResponse("Delete Permanently");
    const { handlers } = createHandlers();

    await handlers.deletePermanently([treeItem("a.txt")]);

    assert.deepEqual(__getMessages().error, [
      "Delete failed: EPERM: operation not permitted",
    ]);
    assert.deepEqual(__getErrorActions(), [[]]);
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/a.txt", useTrash: false },
    ]);
  });

  test("多选回收站失败：合并为一条提示，按钮作用于全部失败项", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt"), file("b.txt")]);
    __setDeleteError("/root/a.txt", new Error("EACCES: denied a"), true);
    __setDeleteError("/root/b.txt", new Error("EACCES: denied b"), true);
    __setErrorResponse("Delete Permanently");
    __setWarningResponse("Delete Permanently");
    const { handlers } = createHandlers();

    await handlers.delete([treeItem("a.txt"), treeItem("b.txt")]);

    assert.deepEqual(__getMessages().error, [
      "2 items failed to delete: EACCES: denied a",
    ]);
    assert.deepEqual(__getErrorActions(), [["Delete Permanently"]]);
    await flushAsync();
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/a.txt", useTrash: true },
      { path: "/root/b.txt", useTrash: true },
      { path: "/root/a.txt", useTrash: false },
      { path: "/root/b.txt", useTrash: false },
    ]);
    await assert.rejects(
      async () => vscode.workspace.fs.stat(vscode.Uri.file("/root/b.txt")),
      /ENOENT/,
    );
  });
});

describe("键位清单", () => {
  test("彻底删除使用 VS Code 官方默认键位", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      contributes: {
        keybindings: Array<{
          command: string;
          key: string;
          mac?: string;
          when: string;
        }>;
      };
    };
    const binding = pkg.contributes.keybindings.find(
      (entry) => entry.command === "tree-enhancer.deletePermanently",
    );

    assert.deepEqual(binding, {
      command: "tree-enhancer.deletePermanently",
      key: "shift+delete",
      mac: "ctrl+cmd+backspace",
      when: "focusedView == 'tree-enhancer.terminalExplorer' && !inputFocus",
    });
  });
});

/**
 * 文件操作命令在无选中项时的提示。
 *
 * 回归动机：命令面板与键位都能在没有选中任何节点时调用这些命令，此前它们直接
 * 静默返回，用户会以为扩展没有响应。本文件锁死"必须给出同一条提示"的契约。
 * 有选中项时的正常行为依赖输入框与确认对话框，不在本文件的覆盖范围内。
 */

const SELECTION_HINT =
  "Please select a file in the Terminal File Explorer first.";

const commands: Array<
  [string, (handlers: FileOperationHandlers) => Promise<void>]
> = [
  ["rename", (handlers) => handlers.rename([])],
  ["copy", (handlers) => handlers.copy([])],
  ["cut", (handlers) => handlers.cut([])],
  ["delete", (handlers) => handlers.delete([])],
  ["deletePermanently", (handlers) => handlers.deletePermanently([])],
  ["copyPath", (handlers) => handlers.copyPath([])],
  ["download", (handlers) => handlers.download([])],
  ["openFolderInNewWindow", (handlers) => handlers.openFolderInNewWindow([])],
  [
    "openWorkspaceInNewWindow",
    (handlers) => handlers.openWorkspaceInNewWindow([]),
  ],
];

describe("文件操作命令：无选中项时给出提示", () => {
  for (const [name, invoke] of commands) {
    test(`${name}：提示先选择文件`, async () => {
      setup();

      await invoke(createHandlers().handlers);

      assert.deepEqual(__getMessages().warning, [SELECTION_HINT]);
    });
  }
});

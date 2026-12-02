import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as vscode from "vscode";

import { FileOperationHandlers } from "../../terminalExplorer/fileOperations";
import type {
  TerminalFileTreeItem,
  TerminalFileTreeProvider,
} from "../../terminalExplorer/treeDataProvider";
import {
  __getDeleteCalls,
  __getMessages,
  __reset,
  __setConfig,
  __setDeleteError,
  __setVirtualFs,
  __setWarningResponse,
  type VirtualEntry,
} from "../vscodeStub";

/**
 * 删除失败的分类处理。
 *
 * 回归动机：此前任何回收站失败都会先弹「是否彻底删除」，用户确认后才看到真正的
 * 错误。在无回收站的容器、WSL、只读目录上，这等于让用户先被问一次再失败。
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

function errorWithCode(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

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

describe("回收站删除失败", () => {
  test("权限不足：报原始错误、保留文件、不追问彻底删除", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt")]);
    __setDeleteError(
      "/root/a.txt",
      errorWithCode(
        "EACCES: permission denied, unlink '/root/a.txt'",
        "NoPermissions",
      ),
    );
    const { state, handlers } = createHandlers();

    await handlers.delete([treeItem("a.txt")]);

    const { error, warning } = __getMessages();
    assert.equal(warning.length, 0);
    assert.equal(error.length, 1);
    assert.match(error[0], /Failed to delete a\.txt/);
    assert.match(error[0], /permission denied/);
    assert.doesNotMatch(error[0], /Delete Permanently/);
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/a.txt", useTrash: true },
    ]);
    assert.equal(state.refreshed, 1);
  });

  test("目标已不存在：直接报原始错误", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt")]);
    __setDeleteError(
      "/root/a.txt",
      errorWithCode("ENOENT: no such file or directory", "FileNotFound"),
    );
    const { handlers } = createHandlers();

    await handlers.delete([treeItem("a.txt")]);

    const { error, warning } = __getMessages();
    assert.equal(warning.length, 0);
    assert.equal(error.length, 1);
    assert.match(error[0], /no such file or directory/);
  });

  test("文件系统不可用：提示恢复连接", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt")]);
    __setDeleteError(
      "/root/a.txt",
      errorWithCode("The file system is unavailable", "Unavailable"),
    );
    const { handlers } = createHandlers();

    await handlers.delete([treeItem("a.txt")]);

    const { error, warning } = __getMessages();
    assert.equal(warning.length, 0);
    assert.equal(error.length, 1);
    assert.match(error[0], /restore the connection/);
  });

  test("其他错误：报原始错误，并提示可显式使用彻底删除", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt")]);
    __setDeleteError(
      "/root/a.txt",
      new Error(
        "Unable to delete file '/root/a.txt' via trash because provider does not support it.",
      ),
    );
    const { handlers } = createHandlers();

    await handlers.delete([treeItem("a.txt")]);

    const { error, warning } = __getMessages();
    assert.equal(warning.length, 0);
    assert.equal(error.length, 1);
    assert.match(error[0], /because provider does not support it/);
    assert.match(error[0], /Delete Permanently command instead/);
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/a.txt", useTrash: true },
    ]);
  });
});

describe("彻底删除失败", () => {
  test("权限不足时不再落到回收站追问，只报原始错误", async () => {
    setup();
    __setVirtualFs("/root", [file("a.txt")]);
    __setDeleteError(
      "/root/a.txt",
      errorWithCode("EPERM: operation not permitted", "NoPermissions"),
    );
    __setWarningResponse("Delete Permanently");
    const { handlers } = createHandlers();

    await handlers.deletePermanently([treeItem("a.txt")]);

    const { error } = __getMessages();
    assert.equal(error.length, 1);
    assert.match(error[0], /operation not permitted/);
    assert.deepEqual(__getDeleteCalls(), [
      { path: "/root/a.txt", useTrash: false },
    ]);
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

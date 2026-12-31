import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";

import * as vscode from "vscode";

import { openRepositoryInNewWindow } from "../../sourceControl";
import { __getExecutedCommands, __getMessages, __reset } from "../vscodeStub";

/**
 * 仓库右键菜单的“在新窗口中打开”。
 *
 * 回归动机：菜单从 scm/sourceControl 触发时传入的是 SourceControl 对象而非 Uri，
 * 仓库根目录只能从 rootUri 取；直接用 fsPath 重新构造 Uri 会破坏远程仓库的
 * vscode-remote:// 地址。命令面板调用不带参数，必须给出提示而不是静默返回。
 */

const sourceControl = (rootUri?: unknown): vscode.SourceControl =>
  ({ rootUri }) as unknown as vscode.SourceControl;

beforeEach(() => __reset());

describe("openRepositoryInNewWindow：仓库右键菜单打开仓库根目录", () => {
  test("以仓库 rootUri 调用 vscode.openFolder 并强制新窗口", async () => {
    const root = vscode.Uri.file("/repo/a");

    await openRepositoryInNewWindow(sourceControl(root));

    assert.deepEqual(__getExecutedCommands(), [
      {
        command: "vscode.openFolder",
        args: [root, { forceNewWindow: true }],
      },
    ]);
    assert.deepEqual(__getMessages().warning, []);
  });

  test("远程仓库 URI 原样传递，不重新构造成本地 file URI", async () => {
    const root = {
      scheme: "vscode-remote",
      authority: "ssh-remote+host",
      path: "/srv/repo",
      fsPath: "/srv/repo",
    };

    await openRepositoryInNewWindow(sourceControl(root));

    const calls = __getExecutedCommands();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].args[0], root);
    assert.deepEqual(calls[0].args[1], { forceNewWindow: true });
  });

  test("仓库没有 rootUri：提示先选择仓库，不打开任何窗口", async () => {
    await openRepositoryInNewWindow(sourceControl());

    assert.equal(__getExecutedCommands().length, 0);
    assert.deepEqual(__getMessages().warning, [
      "Please select a repository in the Source Control view first.",
    ]);
  });

  test("命令面板无参数调用：同样提示先选择仓库", async () => {
    await openRepositoryInNewWindow();

    assert.equal(__getExecutedCommands().length, 0);
    assert.deepEqual(__getMessages().warning, [
      "Please select a repository in the Source Control view first.",
    ]);
  });
});

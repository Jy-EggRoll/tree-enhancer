import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";

import * as vscode from "vscode";

import { CalculateFolderCommand } from "../../calculator/calculateFolderCommand";
import type { StatusBarManager } from "../../statusBarManager";
import {
  __getMessages,
  __reset,
  __setVirtualFs,
  __setFsLatency,
  fsStats,
  type VirtualEntry,
} from "../vscodeStub";

/**
 * 计算命令的失败提示与状态栏会话切换。
 *
 * 失败时必须给一句原始原因并隐藏状态栏，不能只写日志让结果凭空消失。
 */

interface StatusBarCall {
  folderName: string;
}

/** 只记录状态栏调用的替身，避免依赖真实 StatusBarItem */
function createStatusBar() {
  /** 计算期间只应调用一次：text 与 tooltip 都由这次调用写入 */
  const calls: StatusBarCall[] = [];
  const state = { hidden: 0 };
  const manager = {
    showCalculating(folderName: string) {
      calls.push({ folderName });
    },
    showFolderResult(_text: string) {},
    hide() {
      state.hidden++;
    },
  } as unknown as StatusBarManager;
  return { calls, state, manager };
}

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 2000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error("等待条件超时");
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

const files = (count: number): VirtualEntry[] =>
  Array.from({ length: count }, (_, i) => ({
    name: `f${i}.txt`,
    kind: "file" as const,
    size: 1,
  }));

beforeEach(() => __reset());

describe("计算失败提示", () => {
  test("失败时只提示一句原始原因，并隐藏状态栏", async () => {
    __setVirtualFs("/root", [], { fail: true });
    const { calls, state, manager } = createStatusBar();

    await new CalculateFolderCommand(manager).execute(vscode.Uri.file("/root"));

    const { error, warning } = __getMessages();
    assert.deepEqual(error, ["Calculation failed: ENOENT: /root"]);
    assert.equal(warning.length, 0);
    assert.equal(state.hidden, 1);
    assert.deepEqual(calls, [{ folderName: "root" }]);
  });

  test("用户取消时不报错", async () => {
    __setFsLatency(1);
    __setVirtualFs("/root", files(200));
    const { state, manager } = createStatusBar();
    const command = new CalculateFolderCommand(manager);

    const executing = command.execute(vscode.Uri.file("/root"));
    await waitFor(() => fsStats.inFlight > 0);
    command.cancel();
    await executing;

    assert.equal(__getMessages().error.length, 0);
    assert.equal(command.isRunning, false);
    assert.ok(state.hidden >= 1);
  });
});

describe("计算中的状态栏提示", () => {
  test("计算期间只设置一次提示，text 与 tooltip 都不再更新", async () => {
    __setFsLatency(1);
    __setVirtualFs("/root", files(200));
    const { calls, manager } = createStatusBar();
    const command = new CalculateFolderCommand(manager);

    const executing = command.execute(vscode.Uri.file("/root"));
    await waitFor(() => fsStats.inFlight > 0);
    assert.deepEqual(
      calls,
      [{ folderName: "root" }],
      "计算开始后不应再更新状态栏",
    );

    await executing;
    assert.deepEqual(calls, [{ folderName: "root" }], "计算结束前提示不应变化");
  });
});

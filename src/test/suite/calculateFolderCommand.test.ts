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
 * 计算命令的失败提示与进度刷新。
 *
 * 回归动机：此前计算失败只写日志并隐藏状态栏，用户看到转圈后结果凭空消失；
 * 计算中状态栏也只有文件夹名，没有已统计的文件数。
 */

interface StatusBarCall {
  folderName: string;
  fileCount: number;
}

/** 只记录状态栏调用的替身，避免依赖真实 StatusBarItem */
function createStatusBar() {
  const calls: StatusBarCall[] = [];
  const state = { hidden: 0 };
  const manager = {
    showCalculating(folderName: string, fileCount: number) {
      calls.push({ folderName, fileCount });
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
    assert.deepEqual(calls, [{ folderName: "root", fileCount: 0 }]);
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

describe("计算进度", () => {
  test("状态栏显示已统计文件数，且刷新频率受限", async () => {
    const fileCount = 20;
    __setVirtualFs("/root", files(fileCount));
    const { calls, manager } = createStatusBar();

    // 每次 Date.now() 前进 100ms：20 次进度回调跨越 2s，
    // 若没有节流，状态栏会被刷新 20 次。
    const realNow = Date.now;
    let clock = 1_000_000;
    Date.now = () => {
      clock += 100;
      return clock;
    };

    try {
      await new CalculateFolderCommand(manager).execute(
        vscode.Uri.file("/root"),
      );
    } finally {
      Date.now = realNow;
    }

    assert.equal(calls[0].folderName, "root");
    assert.equal(calls[0].fileCount, 0);
    assert.ok(
      calls.length >= 2 && calls.length <= 6,
      `状态栏刷新了 ${calls.length} 次，节流未生效`,
    );
    for (let i = 1; i < calls.length; i++) {
      assert.ok(
        calls[i].fileCount > calls[i - 1].fileCount,
        "进度里的文件数应当递增",
      );
    }
    assert.ok(calls.at(-1)!.fileCount > 0);
  });
});

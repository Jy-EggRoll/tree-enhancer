import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { StatusBarManager } from "../../statusBarManager";
import { __reset, statusBarItems } from "../vscodeStub";

/**
 * 状态栏 text 赋值会重建图标节点，使旋转动画从头播放；
 * 因此计算期间 text 与 tooltip 都固定不变。
 */

beforeEach(() => __reset());

describe("状态栏计算中提示", () => {
  test("text 无省略号，计算期间 text 与 tooltip 保持不变", () => {
    const manager = new StatusBarManager();
    const item = statusBarItems.at(-1)!;

    manager.showCalculating("root");
    assert.equal(item.text, "$(loading~spin) Calculating · root");
    assert.equal(item.tooltip, "Click to cancel calculation");
    assert.equal(item.visible, true);

    manager.dispose();
  });

  test("提示仍绑定取消命令", () => {
    const manager = new StatusBarManager();
    const item = statusBarItems.at(-1)!;
    manager.showCalculating("root");

    assert.deepEqual(item.command, {
      command: "tree-enhancer.dismissStatusBar",
      title: "Dismiss",
    });

    manager.dispose();
  });
});

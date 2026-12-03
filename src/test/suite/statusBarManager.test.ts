import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { StatusBarManager } from "../../statusBarManager";
import { __reset, statusBarItems } from "../vscodeStub";

/**
 * 回归动机：计算中的计数曾写在状态栏 text 里，每次进度刷新都重建图标节点，
 * 旋转动画只转一小段就从头播放。计数应只写 tooltip，text 在计算期间保持不变。
 */

beforeEach(() => __reset());

describe("状态栏计算中提示", () => {
  test("计数只写入 tooltip，text 在计算过程中保持不变", () => {
    const manager = new StatusBarManager();
    const item = statusBarItems.at(-1)!;

    manager.showCalculating("root");
    assert.equal(item.text, "$(loading~spin) Calculating… · root");
    assert.equal(item.tooltip, "Counted 0 files · root");

    const initialText = item.text;
    manager.updateCalculatingProgress("root", 42);

    assert.equal(item.text, initialText);
    assert.equal(item.tooltip, "Counted 42 files · root");
    assert.equal(item.visible, true);

    manager.dispose();
  });
});

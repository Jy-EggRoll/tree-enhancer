import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as vscode from "vscode";

import { getSingleTarget } from "../../extension";
import type { TerminalFileTreeItem } from "../../terminalExplorer/treeDataProvider";

/**
 * 重命名目标项的定位。
 *
 * 键位调用不带右键项，多选右键时才带上被点击的项。因此无右键项时回退到
 * 选中集首项，否则用户已在树里选中文件也会收到"请先选择文件"的提示；
 * 有右键项时只认它，避免多选下改错文件。
 */

const item = (name: string): TerminalFileTreeItem =>
  ({
    label: name,
    uri: vscode.Uri.file(`/root/${name}`),
    isDirectory: false,
  }) as unknown as TerminalFileTreeItem;

const names = (items: TerminalFileTreeItem[]): string[] =>
  items.map((entry) => String(entry.label));

describe("重命名目标项定位", () => {
  test("键位调用不带右键项且已有选中项：返回该选中项，进入重命名流程", () => {
    const file = item("a.ts");

    assert.deepEqual(names(getSingleTarget(undefined, [file])), ["a.ts"]);
  });

  test("多选且不带右键项：只取选中集首项", () => {
    const [first, second] = [item("a.ts"), item("b.ts")];

    assert.deepEqual(names(getSingleTarget(undefined, [first, second])), [
      "a.ts",
    ]);
  });

  test("多选下右键非首项：只返回右键项，不受选中集影响", () => {
    const [first, second] = [item("a.ts"), item("b.ts")];

    assert.deepEqual(names(getSingleTarget(second, [first, second])), ["b.ts"]);
  });

  test("既无右键项也无选中项：返回空数组，交由调用方提示先选择文件", () => {
    assert.deepEqual(getSingleTarget(undefined, []), []);
  });
});

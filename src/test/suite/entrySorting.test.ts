import { test, describe } from "node:test";
import assert from "node:assert/strict";

import type { ExplorerSortOrder } from "../../types";
import {
  SortableEntry,
  sortEntries,
} from "../../terminalExplorer/entrySorting";

/**
 * entrySorting 单元测试。
 *
 * 回归动机：此前 getChildren 硬编码"目录优先 + localeCompare"，既不看
 * explorer.sortOrder，又把 10-笔记.md 排到 2-笔记.md 之前。本文件锁死三条契约：
 * 1. 名称按数值顺序比较（与官方 comparers 的 numeric 排序一致）；
 * 2. default / mixed / filesFirst 的目录分组差异与官方语义一致；
 * 3. 未实现的取值（type / modified / foldersNestsFiles）回退到 default。
 */

const dir = (name: string): SortableEntry => ({ name, isDirectory: true });
const file = (name: string): SortableEntry => ({ name, isDirectory: false });
const sort = (
  entries: SortableEntry[],
  sortOrder: ExplorerSortOrder,
  reverse = false,
): string[] =>
  sortEntries(entries, { sortOrder, reverse }).map((entry) => entry.name);

describe("sortEntries：数字前缀按数值排序", () => {
  test("同一目录下 1 / 2 / 10 按数值递增，而非字典序", () => {
    const entries = [file("10-笔记.md"), file("2-笔记.md"), file("1-笔记.md")];

    assert.deepEqual(sort(entries, "default"), [
      "1-笔记.md",
      "2-笔记.md",
      "10-笔记.md",
    ]);
  });

  test("数字后缀同样按数值比较", () => {
    const entries = [file("笔记10.md"), file("笔记2.md")];

    assert.deepEqual(sort(entries, "default"), ["笔记2.md", "笔记10.md"]);
  });

  test("numeric 等价的名字用长度消歧，短者在前", () => {
    const entries = [file("foo01"), file("foo1")];

    assert.deepEqual(sort(entries, "default"), ["foo1", "foo01"]);
  });
});

describe("sortEntries：遵循 explorer.sortOrder 的常用取值", () => {
  test("default：目录在前，组内各自按名称排序", () => {
    const entries = [
      file("10-笔记.md"),
      dir("2-目录"),
      dir("10-目录"),
      file("2-笔记.md"),
    ];

    assert.deepEqual(sort(entries, "default"), [
      "2-目录",
      "10-目录",
      "2-笔记.md",
      "10-笔记.md",
    ]);
  });

  test("mixed：目录与文件混排，只按名称排序", () => {
    const entries = [dir("b"), file("a"), dir("1"), file("2")];

    assert.deepEqual(sort(entries, "mixed"), ["1", "2", "a", "b"]);
  });

  test("filesFirst：文件在前，组内各自按名称排序", () => {
    const entries = [dir("a"), file("b"), dir("c"), file("d")];

    assert.deepEqual(sort(entries, "filesFirst"), ["b", "d", "a", "c"]);
  });

  test("未实现的取值回退到 default（目录在前）", () => {
    const entries = [file("a"), dir("z")];

    for (const sortOrder of [
      "type",
      "modified",
      "foldersNestsFiles",
    ] as const) {
      assert.deepEqual(
        sort(entries, sortOrder),
        ["z", "a"],
        `${sortOrder} 应回退到 default`,
      );
    }
  });

  test("reverse 按官方语义整体反转（目录分组也反转）", () => {
    const entries = [dir("d1"), file("f1"), dir("d2"), file("f2")];

    assert.deepEqual(sort(entries, "default"), ["d1", "d2", "f1", "f2"]);
    assert.deepEqual(sort(entries, "default", true), ["f2", "f1", "d2", "d1"]);
  });

  test("返回新数组，不修改入参", () => {
    const entries = [file("b"), file("a")];

    sort(entries, "default");

    assert.deepEqual(
      entries.map((entry) => entry.name),
      ["b", "a"],
    );
  });
});

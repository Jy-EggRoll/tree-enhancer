import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";

import * as vscode from "vscode";

import { TerminalFileTreeProvider } from "../../terminalExplorer/treeDataProvider";
import {
  VirtualEntry,
  __reset,
  __setConfig,
  __setVirtualFs,
} from "../vscodeStub";

/**
 * TerminalFileTreeProvider.getChildren 的排序集成测试。
 *
 * entrySorting 的单测只覆盖比较函数；本文件验证 getChildren 确实把
 * 官方 explorer.sortOrder 读进来并应用到每一层目录，避免"比较函数写对了、
 * 但调用点仍用旧排序"的回归。
 */

const root = "/work";

const labelsOf = async (
  provider: TerminalFileTreeProvider,
): Promise<Array<string | undefined>> =>
  (await provider.getChildren()).map((item) =>
    typeof item.label === "string" ? item.label : undefined,
  );

const mount = (children: VirtualEntry[]): TerminalFileTreeProvider => {
  __setVirtualFs(root, children);
  const provider = new TerminalFileTreeProvider();
  provider.setCwd(vscode.Uri.file(root));
  return provider;
};

beforeEach(() => __reset());

describe("getChildren：按 explorer.sortOrder 排序", () => {
  test("default：目录在前，数字前缀按数值排序", async () => {
    const provider = mount([
      { name: "10-笔记.md", kind: "file" },
      { name: "2-笔记.md", kind: "file" },
      { name: "1-笔记.md", kind: "file" },
      { name: "10-目录", kind: "dir" },
      { name: "2-目录", kind: "dir" },
    ]);

    assert.deepEqual(await labelsOf(provider), [
      "2-目录",
      "10-目录",
      "1-笔记.md",
      "2-笔记.md",
      "10-笔记.md",
    ]);
  });

  test("mixed：目录与文件混排", async () => {
    __setConfig({ explorer: { sortOrder: "mixed" } });
    const provider = mount([
      { name: "b-folder", kind: "dir" },
      { name: "a.txt", kind: "file" },
      { name: "2-file.txt", kind: "file" },
      { name: "1-folder", kind: "dir" },
    ]);

    assert.deepEqual(await labelsOf(provider), [
      "1-folder",
      "2-file.txt",
      "a.txt",
      "b-folder",
    ]);
  });

  test("filesFirst：文件在前", async () => {
    __setConfig({ explorer: { sortOrder: "filesFirst" } });
    const provider = mount([
      { name: "b-folder", kind: "dir" },
      { name: "a.txt", kind: "file" },
      { name: "2-file.txt", kind: "file" },
      { name: "1-folder", kind: "dir" },
    ]);

    assert.deepEqual(await labelsOf(provider), [
      "2-file.txt",
      "a.txt",
      "1-folder",
      "b-folder",
    ]);
  });

  test("未实现的取值（type）回退到 default", async () => {
    __setConfig({ explorer: { sortOrder: "type" } });
    const provider = mount([
      { name: "a.txt", kind: "file" },
      { name: "2-folder", kind: "dir" },
    ]);

    assert.deepEqual(await labelsOf(provider), ["2-folder", "a.txt"]);
  });
});

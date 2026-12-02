import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { incrementFileName } from "../../terminalExplorer/pasteNaming";

/**
 * 同名自动命名对照 VSCode 官方 incrementFileName 的行为。
 * 各用例取自官方源码里的注释示例，改动算法时这些断言应保持成立。
 */

describe("同名生成：simple", () => {
  const simple = (name: string, isFolder = false): string =>
    incrementFileName(name, isFolder, "simple");

  test("首次冲突在扩展名前追加 copy", () => {
    assert.equal(simple("file.txt"), "file copy.txt");
    assert.equal(simple("archive.tar.gz"), "archive.tar copy.gz");
    assert.equal(simple(".bashrc"), ".bashrc copy");
  });

  test("已有 copy 序号时递增", () => {
    assert.equal(simple("file copy.txt"), "file copy 2.txt");
    assert.equal(simple("file copy 5.txt"), "file copy 6.txt");
  });

  test("文件夹整体追加 copy", () => {
    assert.equal(simple("docs", true), "docs copy");
  });
});

describe("同名生成：smart", () => {
  const smart = (name: string, isFolder = false): string =>
    incrementFileName(name, isFolder, "smart");

  test("扩展名前的数字递增并保留补零", () => {
    assert.equal(smart("file.txt"), "file.1.txt");
    assert.equal(smart("file.1.txt"), "file.2.txt");
    assert.equal(smart("file.01.txt"), "file.02.txt");
  });

  test("名字开头的数字递增", () => {
    assert.equal(smart("1.file.txt"), "2.file.txt");
    assert.equal(smart("1.txt"), "2.txt");
    assert.equal(smart("123"), "124");
  });

  test("无扩展名时在末尾追加数字", () => {
    assert.equal(smart("file"), "file1");
    assert.equal(smart("file1"), "file2");
  });

  test("文件夹按末尾或开头的数字递增", () => {
    assert.equal(smart("folder", true), "folder.1");
    assert.equal(smart("folder.1", true), "folder.2");
    assert.equal(smart("1.folder", true), "2.folder");
  });

  test("名字中间的点不作为递增位置", () => {
    assert.equal(smart("file.name.txt"), "file.name.1.txt");
    assert.equal(smart("a-b.txt"), "a-b.1.txt");
  });
});

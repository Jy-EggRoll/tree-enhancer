import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as vscode from "vscode";

import {
  ClipboardState,
  topLevelUris,
} from "../../terminalExplorer/clipboardState";

/**
 * 扩展内部剪贴板只保存 URI 与模式。这里锁死两件事：
 * 复制/剪切的内容可被反复读取（复制可多次粘贴），以及多选嵌套时只留顶层。
 */

const uri = (path: string) => vscode.Uri.file(path);

const paths = (uris: readonly vscode.Uri[]): string[] =>
  uris.map((entry) => entry.fsPath);

describe("剪贴板状态", () => {
  test("复制后保留 URI 列表与 copy 模式，可反复读取", () => {
    const clipboard = new ClipboardState();
    clipboard.setCopy([uri("/root/a.txt"), uri("/root/b.txt")]);

    assert.deepEqual(paths(clipboard.contents!.uris), [
      "/root/a.txt",
      "/root/b.txt",
    ]);
    assert.equal(clipboard.contents!.mode, "copy");
    // 再次读取仍是同一份内容，粘贴多次不会消耗剪贴板
    assert.deepEqual(paths(clipboard.contents!.uris), [
      "/root/a.txt",
      "/root/b.txt",
    ]);
  });

  test("剪切后模式为 cut", () => {
    const clipboard = new ClipboardState();
    clipboard.setCut([uri("/root/a.txt")]);

    assert.equal(clipboard.contents!.mode, "cut");
  });

  test("清空后不再有内容", () => {
    const clipboard = new ClipboardState();
    clipboard.setCopy([uri("/root/a.txt")]);
    clipboard.clear();

    assert.equal(clipboard.contents, undefined);
  });

  test("父目录在前时，其子项被去重", () => {
    assert.deepEqual(
      paths(
        topLevelUris([
          uri("/root/dir"),
          uri("/root/dir/child.txt"),
          uri("/root/other.txt"),
        ]),
      ),
      ["/root/dir", "/root/other.txt"],
    );
  });

  test("子项排在父目录之前时，仍归并为顶层父目录", () => {
    assert.deepEqual(
      paths(
        topLevelUris([
          uri("/root/dir/child.txt"),
          uri("/root/dir"),
          uri("/root/other.txt"),
        ]),
      ),
      ["/root/dir", "/root/other.txt"],
    );
  });

  test("同一路径重复出现只保留一项", () => {
    assert.deepEqual(
      paths(topLevelUris([uri("/root/a.txt"), uri("/root/a.txt")])),
      ["/root/a.txt"],
    );
  });

  test("仅名字前缀相同的兄弟路径不被误判为嵌套", () => {
    assert.deepEqual(
      paths(topLevelUris([uri("/root/dir"), uri("/root/dir2")])),
      ["/root/dir", "/root/dir2"],
    );
  });
});

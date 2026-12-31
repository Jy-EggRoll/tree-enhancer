import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  pathMatchesExclude,
  isExcludedByConfig,
  readExcludePatterns,
} from "../../utils/excludeMatcher";
import { __setConfig, __setRelativePathOverride, __reset } from "../vscodeStub";

/**
 * excludeMatcher 单元测试。
 *
 * 重点覆盖两类历史缺陷：
 * 1. 两处调用方语义必须不同 —— 监控需要 matchDescendants:true（挡掉被排除目录
 *    的后代），树需要 false（懒加载下不挡，否则 CWD 位于排除目录内时整层被隐藏）。
 * 2. 目录前缀兜底依赖前置斜杠，因此"根层"与"深层"路径命中结果不同，
 *    这一根层/深层边界曾导致回归，必须锁死。
 */

const WATCH = { matchDescendants: true };
const TREE = { matchDescendants: false };

describe("pathMatchesExclude：基础 glob 匹配", () => {
  test("精确名称命中", () => {
    assert.equal(
      pathMatchesExclude("node_modules", "**/node_modules", TREE),
      true,
    );
    assert.equal(
      pathMatchesExclude("sub/node_modules", "**/node_modules", TREE),
      true,
    );
  });

  test("不相关路径不命中", () => {
    assert.equal(
      pathMatchesExclude("src/a.ts", "**/node_modules", TREE),
      false,
    );
  });

  test("dot 文件可被匹配（需 dot:true）", () => {
    assert.equal(pathMatchesExclude(".git", "**/.git", TREE), true);
    assert.equal(pathMatchesExclude(".DS_Store", "**/.DS_Store", TREE), true);
  });

  test("非 globstar 模式不触发兜底，与 minimatch 等价", () => {
    // "dist" 不以 ** 开头，故 matchDescendants 不影响结果
    for (const opts of [TREE, WATCH]) {
      assert.equal(pathMatchesExclude("dist", "dist", opts), true);
      assert.equal(pathMatchesExclude("a/dist/b.js", "dist", opts), false);
    }
  });
});

describe("pathMatchesExclude：根层 vs 深层边界（回归锁定）", () => {
  test("根层后代：兜底不命中（缺前置斜杠），两种模式结果相同", () => {
    // node_modules/foo/a.js 中不含 "/node_modules/"，故兜底不触发
    assert.equal(
      pathMatchesExclude("node_modules/foo/a.js", "**/node_modules", TREE),
      false,
    );
    assert.equal(
      pathMatchesExclude("node_modules/foo/a.js", "**/node_modules", WATCH),
      false,
    );
  });

  test("深层后代：兜底命中，监控 true / 树 false —— 两者必须不同", () => {
    for (const p of [
      "sub/node_modules/a.js",
      "sub/node_modules/foo/a.js",
      "a/b/node_modules/x/y.js",
    ]) {
      assert.equal(
        pathMatchesExclude(p, "**/node_modules", WATCH),
        true,
        `监控应挡掉 ${p}`,
      );
      assert.equal(
        pathMatchesExclude(p, "**/node_modules", TREE),
        false,
        `树不应挡掉 ${p}（否则 CWD 在该目录内时整层被隐藏）`,
      );
    }
  });

  test("以目录名结尾的路径也命中兜底", () => {
    assert.equal(
      pathMatchesExclude("a/b/node_modules", "**/node_modules", WATCH),
      true,
    );
  });

  test("嵌套 .git 同样遵循根层/深层边界", () => {
    // 根层 .git 的直接子项：兜底需前置斜杠，故不命中（与 node_modules 边界一致）
    assert.equal(pathMatchesExclude(".git/config", "**/.git", WATCH), false);
    // 深层 .git 的后代：兜底命中
    assert.equal(pathMatchesExclude("sub/.git/config", "**/.git", WATCH), true);
    assert.equal(pathMatchesExclude("a/b/.git/HEAD", "**/.git", WATCH), true);
    assert.equal(pathMatchesExclude("a/b/.git/HEAD", "**/.git", TREE), false);
  });
});

describe("readExcludePatterns：配置读取", () => {
  beforeEach(() => __reset());

  test("只取值为 true 的项", () => {
    __setConfig({
      files: { exclude: { "**/.git": true, "**/dist": false, "**/out": true } },
    });
    assert.deepEqual(readExcludePatterns().sort(), ["**/.git", "**/out"]);
  });

  test("无 exclude 配置时返回空数组", () => {
    __setConfig({ files: {} });
    assert.deepEqual(readExcludePatterns(), []);
  });
});

describe("isExcludedByConfig：工作区外守卫", () => {
  beforeEach(() => __reset());

  test("工作区外路径一律不过滤（不论是否命中模式）", () => {
    // asRelativePath 原样返回绝对路径 = 工作区外
    __setRelativePathOverride({
      "/outside/node_modules/b.js": "/outside/node_modules/b.js",
    });
    assert.equal(
      isExcludedByConfig(
        { fsPath: "/outside/node_modules/b.js" } as never,
        ["**/node_modules"],
        WATCH,
      ),
      false,
    );
  });
});

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  classifyFileSystemError,
  getErrorMessage,
  getFileSystemErrorCode,
} from "../../utils/fileSystemError";

function errorWithCode(code: string): Error {
  return Object.assign(new Error(`failed: ${code}`), { code });
}

describe("文件系统错误分类", () => {
  test("权限类：FileSystemError 与 Node code 都识别", () => {
    for (const code of ["NoPermissions", "EACCES", "EPERM", "EROFS"]) {
      assert.equal(
        classifyFileSystemError(errorWithCode(code)),
        "permissionDenied",
        code,
      );
    }
  });

  test("目标缺失：不存在与类型不符归入同一类", () => {
    for (const code of [
      "FileNotFound",
      "ENOENT",
      "FileNotADirectory",
      "ENOTDIR",
    ]) {
      assert.equal(
        classifyFileSystemError(errorWithCode(code)),
        "missing",
        code,
      );
    }
  });

  test("暂时不可用：连接中断、设备离线、超时", () => {
    for (const code of ["Unavailable", "ETIMEDOUT", "EHOSTUNREACH"]) {
      assert.equal(
        classifyFileSystemError(errorWithCode(code)),
        "unavailable",
        code,
      );
    }
  });

  test("没有 code 或未知 code 一律归入 other", () => {
    assert.equal(classifyFileSystemError(new Error("boom")), "unknown");
    assert.equal(classifyFileSystemError("boom"), "unknown");
    assert.equal(classifyFileSystemError(errorWithCode("EIO")), "unknown");
    assert.equal(classifyFileSystemError(errorWithCode("Unknown")), "unknown");
  });

  test("code 只接受字符串，非字符串视为没有 code", () => {
    assert.equal(
      getFileSystemErrorCode(Object.assign(new Error("x"), { code: 42 })),
      undefined,
    );
    assert.equal(getErrorMessage("plain"), "plain");
  });
});

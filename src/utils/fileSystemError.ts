/**
 * 文件系统错误的分类。
 *
 * workspace.fs 的失败有两种来源：多数情况下是扩展宿主把提供方的失败转成
 * FileSystemError（code 形如 NoPermissions、FileNotFound），本地 file: 方案下
 * 也可能直接透出 Node 的 code（EACCES、ENOENT）。这里同时识别两套 code。
 *
 * 只按 code 判断，不匹配错误文本：文本会随界面语言与 VS Code 版本变化，
 * 用它做分支会在别的语言环境下失效。
 */

export type FileSystemFailureKind =
  "permissionDenied" | "missing" | "unavailable" | "unknown";

/** 无权限访问：只读文件系统对写入而言同样属于这一类 */
const PERMISSION_DENIED_CODES = new Set([
  "NoPermissions",
  "EACCES",
  "EPERM",
  "EROFS",
]);

/** 目标不存在，或路径不是预期的类型（目录被换成了文件等） */
const MISSING_CODES = new Set([
  "FileNotFound",
  "ENOENT",
  "FileNotADirectory",
  "ENOTDIR",
]);

/** 文件系统暂时不可用：远程连接断开、设备离线、超时 */
const UNAVAILABLE_CODES = new Set([
  "Unavailable",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTCONN",
]);

export function getFileSystemErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

export function classifyFileSystemError(error: unknown): FileSystemFailureKind {
  const code = getFileSystemErrorCode(error);
  if (code === undefined) {
    return "unknown";
  }
  if (PERMISSION_DENIED_CODES.has(code)) {
    return "permissionDenied";
  }
  if (MISSING_CODES.has(code)) {
    return "missing";
  }
  if (UNAVAILABLE_CODES.has(code)) {
    return "unavailable";
  }
  return "unknown";
}

/** 取出可展示的错误文本；非 Error 的抛出值也要能显示 */
export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

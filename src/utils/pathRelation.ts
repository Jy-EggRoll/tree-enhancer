/**
 * 文件系统路径的祖先/后代判断。
 *
 * 终端文件树有两处需要这类判断：把目录粘贴或拖进自身内部会形成循环，
 * 多选里同时选中父目录与其子项会产生重复操作。比较对象是 fsPath 而不是
 * URI 的 path：URI 的百分号编码与末尾斜杠差异会让字符串比较失真。
 */

/**
 * 去掉末尾分隔符，使 "C:\\" 与 "C:" 的比较结果一致。
 * 单字符根路径 "\\" 去掉后会变成空串，导致它看起来是任何路径的父级，故原样返回。
 */
function trimTrailingSeparator(path: string): string {
  return path.length > 1 ? path.replace(/[\\/]+$/, "") : path;
}

/** 两个路径是否指向同一位置 */
export function isSamePath(a: string, b: string): boolean {
  return trimTrailingSeparator(a) === trimTrailingSeparator(b);
}

/**
 * candidate 是否为 parent 自身或其后代。
 * 分隔符同时识别 "/" 与 "\\"：远程 URI 用前者，Windows 本地路径用后者。
 */
export function isSameOrDescendantPath(
  parent: string,
  candidate: string,
): boolean {
  const parentPath = trimTrailingSeparator(parent);
  const candidatePath = trimTrailingSeparator(candidate);
  if (candidatePath === parentPath) {
    return true;
  }
  const boundaries =
    parentPath.endsWith("/") || parentPath.endsWith("\\")
      ? [parentPath]
      : [parentPath + "/", parentPath + "\\"];
  return boundaries.some((boundary) => candidatePath.startsWith(boundary));
}

import { basename, extname } from "node:path";

/**
 * 同名自动命名，逐行对应 VSCode 官方资源管理器的实现：
 * src/vs/workbench/contrib/files/browser/fileActions.ts 的 incrementFileName。
 * 1.93.0 与 main 分支的该函数逐字一致，此处只做 TypeScript 类型收窄。
 *
 * 官方只在「复制粘贴且 explorer.incrementalNaming 不是 disabled」时调用它；
 * 剪切粘贴的 allowOverwrite 为 true，不进入改名循环；disabled 由调用方先询问覆盖。
 */

/**
 * VSCode base/common/uint.ts 的 Constants.MAX_SAFE_SMALL_INTEGER = 1 << 30。
 * 官方用它避免序号无限增长，超过时不进位而是追加 ".1" 或 " copy"。
 */
const MAX_SAFE_SMALL_INTEGER = 1 << 30;

/**
 * 生成下一个不冲突的名字。
 * @param name 当前候选文件名/文件夹名（不含目录）
 * @param isFolder 源是否为文件夹（决定是否拆分扩展名）
 * @param incrementalNaming 官方 explorer.incrementalNaming 的 simple 或 smart
 */
export function incrementFileName(
  name: string,
  isFolder: boolean,
  incrementalNaming: "simple" | "smart",
): string {
  if (incrementalNaming === "simple") {
    let namePrefix = name;
    let extSuffix = "";
    if (!isFolder) {
      extSuffix = extname(name);
      namePrefix = basename(name, extSuffix);
    }

    // name copy 5(.txt) => name copy 6(.txt)；name copy(.txt) => name copy 2(.txt)
    const suffixRegex = /^(.+ copy)( \d+)?$/;
    if (suffixRegex.test(namePrefix)) {
      return (
        namePrefix.replace(
          suffixRegex,
          (_match, prefix: string, suffix?: string) => {
            const number = suffix ? Number.parseInt(suffix, 10) : 1;
            return number === 0
              ? `${prefix}`
              : number < MAX_SAFE_SMALL_INTEGER
                ? `${prefix} ${number + 1}`
                : `${prefix}${suffix} copy`;
          },
        ) + extSuffix
      );
    }

    // name(.txt) => name copy(.txt)
    return `${namePrefix} copy${extSuffix}`;
  }

  const separators = "[.\\-_]";
  const maxNumber = MAX_SAFE_SMALL_INTEGER;

  // file.1.txt => file.2.txt
  const suffixFileRegex = RegExp(`(.*${separators})(\\d+)(\\..*)$`);
  if (!isFolder && name.match(suffixFileRegex)) {
    return name.replace(
      suffixFileRegex,
      (_match, prefix: string, digits: string, suffix: string) => {
        const number = Number.parseInt(digits, 10);
        return number < maxNumber
          ? prefix + String(number + 1).padStart(digits.length, "0") + suffix
          : `${prefix}${digits}.1${suffix}`;
      },
    );
  }

  // 1.file.txt => 2.file.txt
  const prefixFileRegex = RegExp(`(\\d+)(${separators}.*)(\\..*)$`);
  if (!isFolder && name.match(prefixFileRegex)) {
    return name.replace(
      prefixFileRegex,
      (_match, digits: string, middle: string, suffix: string) => {
        const number = Number.parseInt(digits, 10);
        return number < maxNumber
          ? String(number + 1).padStart(digits.length, "0") + middle + suffix
          : `${digits}${middle}.1${suffix}`;
      },
    );
  }

  // 1.txt => 2.txt
  const prefixFileNoNameRegex = /(\d+)(\..*)$/;
  if (!isFolder && name.match(prefixFileNoNameRegex)) {
    return name.replace(
      prefixFileNoNameRegex,
      (_match, digits: string, suffix: string) => {
        const number = Number.parseInt(digits, 10);
        return number < maxNumber
          ? String(number + 1).padStart(digits.length, "0") + suffix
          : `${digits}.1${suffix}`;
      },
    );
  }

  // file.txt => file.1.txt
  const lastIndexOfDot = name.lastIndexOf(".");
  if (!isFolder && lastIndexOfDot >= 0) {
    return `${name.slice(0, lastIndexOfDot)}.1${name.slice(lastIndexOfDot)}`;
  }

  // 123 => 124
  const noNameNoExtensionRegex = /(\d+)$/;
  if (
    !isFolder &&
    lastIndexOfDot === -1 &&
    name.match(noNameNoExtensionRegex)
  ) {
    return name.replace(noNameNoExtensionRegex, (_match, digits: string) => {
      const number = Number.parseInt(digits, 10);
      return number < maxNumber
        ? String(number + 1).padStart(digits.length, "0")
        : `${digits}.1`;
    });
  }

  // file => file1；file1 => file2
  const noExtensionRegex = /(.*)(\d*)$/;
  if (!isFolder && lastIndexOfDot === -1 && name.match(noExtensionRegex)) {
    return name.replace(
      noExtensionRegex,
      (_match, prefix: string, digits: string) => {
        // 官方对无数字后缀的名字取 0 作为起点：file => file1
        const parsed = Number.parseInt(digits, 10);
        const number = Number.isNaN(parsed) ? 0 : parsed;
        return number < maxNumber
          ? prefix + String(number + 1).padStart(digits.length, "0")
          : `${prefix}${digits}.1`;
      },
    );
  }

  // folder.1 => folder.2
  if (isFolder && name.match(/(\d+)$/)) {
    return name.replace(/(\d+)$/, (_match, digits: string) => {
      const number = Number.parseInt(digits, 10);
      return number < maxNumber
        ? String(number + 1).padStart(digits.length, "0")
        : `${digits}.1`;
    });
  }

  // 1.folder => 2.folder
  if (isFolder && name.match(/^(\d+)/)) {
    return name.replace(
      /^(\d+)(.*)$/,
      (_match, digits: string, rest: string) => {
        const number = Number.parseInt(digits, 10);
        return number < maxNumber
          ? String(number + 1).padStart(digits.length, "0") + rest
          : `${digits}${rest}.1`;
      },
    );
  }

  // file/folder => file.1/folder.1
  return `${name}.1`;
}

/**
 * 终端文件树的排序规则，对齐官方资源管理器（explorer.sortOrder）。
 *
 * 官方共六个取值：
 *  - default：目录在前，同类按名称排序
 *  - mixed：目录与文件混排，只按名称排序
 *  - filesFirst：文件在前，同类按名称排序
 *  - type：目录在前，文件按扩展名分组
 *  - modified：目录在前，文件按修改时间倒序
 *  - foldersNestsFiles：目录在前，带嵌套文件的文件优先
 * 后三种需要额外读取 mtime 或文件嵌套配置，而终端文件树是懒加载的、每层都要付这份
 * 开销，收益不足以抵偿，因此实现上统一回退到 default。
 *
 * 名称比较复刻官方 comparers.ts 的 compareFileNamesDefault：numeric 排序让
 * 2-笔记.md 排在 10-笔记.md 之前；numeric 会把 foo1 与 foo01 视为等价，
 * 再用长度消歧，避免两者顺序随文件系统返回次序漂移。
 */

import type { ExplorerSortOrder } from "../types";

/** 排序只需这两个字段，便于脱离 TreeItem 做单元测试 */
export interface SortableEntry {
  readonly name: string;
  readonly isDirectory: boolean;
}

export interface EntrySortOptions {
  readonly sortOrder: ExplorerSortOrder;
  /** 对应 explorer.sortOrderReverse：官方实现是交换两个比较项，等价于结果取反 */
  readonly reverse: boolean;
}

const nameCollator = new Intl.Collator(undefined, { numeric: true });

function compareNames(a: string, b: string): number {
  const result = nameCollator.compare(a, b);
  if (result !== 0) {
    return result;
  }
  return a.length - b.length;
}

function compareEntries(
  a: SortableEntry,
  b: SortableEntry,
  sortOrder: ExplorerSortOrder,
): number {
  if (sortOrder === "filesFirst") {
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? 1 : -1;
    }
  } else if (sortOrder !== "mixed") {
    // default 以及回退的 type / modified / foldersNestsFiles 都是目录在前
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? -1 : 1;
    }
  }
  return compareNames(a.name, b.name);
}

/** 返回排序后的新数组，不修改入参 */
export function sortEntries<T extends SortableEntry>(
  entries: readonly T[],
  options: EntrySortOptions,
): T[] {
  const direction = options.reverse ? -1 : 1;
  return [...entries].sort(
    (a, b) => direction * compareEntries(a, b, options.sortOrder),
  );
}

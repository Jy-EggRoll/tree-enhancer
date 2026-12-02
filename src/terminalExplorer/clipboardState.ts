import type * as vscode from "vscode";
import { isSameOrDescendantPath, isSamePath } from "../utils/pathRelation";

/** 剪贴板模式：复制可多次粘贴，剪切在粘贴后移除已成功的项 */
export type ClipboardMode = "copy" | "cut";

/** 剪贴板内容：只有 URI 与模式，不持有 TreeItem */
export interface ClipboardContents {
  readonly uris: readonly vscode.Uri[];
  readonly mode: ClipboardMode;
}

/**
 * 扩展内部的剪贴板状态。
 *
 * 不读写系统剪贴板：扩展 API 的 vscode.env.clipboard 只提供文本读写，读不到
 * 系统文件管理器复制出的文件列表，因此扩展内粘贴只认本扩展的复制/剪切命令。
 * 这样也避免与系统剪贴板里的路径文本互相覆盖。
 */
export class ClipboardState {
  private uris: readonly vscode.Uri[] = [];
  private mode: ClipboardMode | undefined;

  /** 当前内容；从未复制/剪切过时为 undefined */
  public get contents(): ClipboardContents | undefined {
    if (!this.mode) {
      return undefined;
    }
    return { uris: [...this.uris], mode: this.mode };
  }

  public setCopy(uris: readonly vscode.Uri[]): void {
    this.set(uris, "copy");
  }

  public setCut(uris: readonly vscode.Uri[]): void {
    this.set(uris, "cut");
  }

  public clear(): void {
    this.uris = [];
    this.mode = undefined;
  }

  /**
   * 剪切粘贴后移除已成功的项，失败项保留以便重试；全部成功时清空。
   * 只对剪切模式生效：粘贴过程中用户可能已改为复制，不能误删新内容。
   */
  public removeCutItems(uris: readonly vscode.Uri[]): void {
    if (this.mode !== "cut") {
      return;
    }
    const remaining = this.uris.filter(
      (uri) => !uris.some((done) => isSamePath(uri.fsPath, done.fsPath)),
    );
    if (remaining.length === 0) {
      this.clear();
      return;
    }
    this.uris = remaining;
  }

  private set(uris: readonly vscode.Uri[], mode: ClipboardMode): void {
    this.uris = topLevelUris(uris);
    this.mode = mode;
  }
}

/**
 * 多选去重：只保留没有被其他选中项包含的路径。
 *
 * 同时选中父目录与其子项时，父目录的复制/剪切已经覆盖子项；保留两者会让
 * 子项在目标位置被重复处理（父目录先粘贴后，子项的源路径甚至可能已不存在）。
 * 顺序按用户的选择顺序，结果稳定。
 */
export function topLevelUris(uris: readonly vscode.Uri[]): vscode.Uri[] {
  const kept: vscode.Uri[] = [];
  for (const uri of uris) {
    // 已有父级被保留，当前项被覆盖
    if (
      kept.some((keptUri) => isSameOrDescendantPath(keptUri.fsPath, uri.fsPath))
    ) {
      continue;
    }
    // 当前项是已有项的父亲（选择顺序里子项在前），移除已保留的子项
    for (let i = kept.length - 1; i >= 0; i--) {
      if (isSameOrDescendantPath(uri.fsPath, kept[i].fsPath)) {
        kept.splice(i, 1);
      }
    }
    kept.push(uri);
  }
  return kept;
}

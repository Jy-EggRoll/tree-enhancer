import * as vscode from "vscode";
import { getErrorMessage, getLogger } from "../utils/func";
import type { FolderCalculationResult } from "../types";

const log = getLogger();
import {
  FolderCalculator,
  CalculationCancelledError,
} from "./folderCalculator";
import { Formatters } from "../utils/formatters";
import { StatusBarManager } from "../statusBarManager";

/** 状态栏进度刷新间隔：每秒最多两次，避免大目录下状态栏频繁重绘 */
const PROGRESS_UPDATE_INTERVAL_MS = 500;

/**
 * 文件夹计算命令处理器
 */
export class CalculateFolderCommand {
  private statusBarManager: StatusBarManager;
  private isCalculating = false;
  private hasResult = false;
  /** 最近一次计算结果的缓存，供配置热加载后按最新模板重新渲染 */
  private lastResult?: FolderCalculationResult;
  /** 当前正在进行的计算的取消源；无计算进行时为 undefined */
  private currentRun?: vscode.CancellationTokenSource;
  /**
   * 运行序号，每发起一次计算递增。
   * 只允许序号等于最新值的那次运行写入状态栏与状态位：取消可能恰好晚于
   * 计算完成（此时结果已算出但用户已经不要了），另一路也可能已有更新的运行接管。
   */
  private runId = 0;

  constructor(statusBarManager: StatusBarManager) {
    this.statusBarManager = statusBarManager;
  }

  public get isRunning(): boolean {
    return this.isCalculating;
  }

  /**
   * 取消当前计算。
   * 取消令牌只会让正在进行的运行尽快抛错退出，状态栏与状态位在此同步复位；
   * 取消源本身留待该运行的 finally 统一释放，避免释放时机早于最后一次令牌读取。
   */
  public cancel(): void {
    if (this.isCalculating) {
      this.currentRun?.cancel();
      this.statusBarManager.hide();
      this.isCalculating = false;
      log.debug(
        vscode.l10n.t(
          "[Calculate Folder Command] Calculation cancelled by user",
        ),
      );
    }
  }

  /**
   * 重新开始计算（从选中项）。
   * 注意：命令必须携带目标文件夹 uri 调用（右键菜单来源），不再支持无参快捷键触发。
   */
  public async execute(uri?: vscode.Uri): Promise<void> {
    // 先取消上一次仍在进行的计算，再开始新的。
    // 只置状态位而不真正取消，旧运行会继续跑完并与新运行叠加，
    // 峰值在途任务与堆占用都会翻倍，双击右键菜单即可复现。
    this.cancel();

    if (this.hasResult) {
      this.statusBarManager.hide();
      this.hasResult = false;
      log.debug(
        vscode.l10n.t(
          "[Calculate Folder Command] Result dismissed, starting new calculation",
        ),
      );
    }

    if (!uri) {
      // 无目标 uri（例如从命令面板手动触发）时无法确定要计算哪个文件夹，直接放弃。
      return;
    }

    const run = new vscode.CancellationTokenSource();
    this.currentRun = run;
    const runId = ++this.runId;
    this.isCalculating = true;

    await this.calculateFolder(uri, run, runId);
  }

  /**
   * 计算文件夹信息
   */
  private async calculateFolder(
    folderUri: vscode.Uri,
    run: vscode.CancellationTokenSource,
    runId: number,
  ): Promise<void> {
    const folderName = folderUri.path.split("/").pop() || folderUri.path;
    this.statusBarManager.showCalculating(folderName, 0);

    let lastProgressAt = Date.now();
    const onProgress = (fileCount: number): void => {
      // 陈旧运行不再写状态栏，避免与新运行的进度互相覆盖
      if (runId !== this.runId) {
        return;
      }
      const now = Date.now();
      if (now - lastProgressAt < PROGRESS_UPDATE_INTERVAL_MS) {
        return;
      }
      lastProgressAt = now;
      this.statusBarManager.showCalculating(folderName, fileCount);
    };

    try {
      const result = await FolderCalculator.calculate(
        folderUri,
        run.token,
        onProgress,
      );

      if (runId !== this.runId) {
        log.debug(
          vscode.l10n.t(
            "[Calculate Folder Command] Calculation cancelled, result discarded",
          ),
        );
        return;
      }

      this.showResult(result);
      this.hasResult = true;
    } catch (error) {
      if (error instanceof CalculationCancelledError) {
        log.debug(
          vscode.l10n.t(
            "[Calculate Folder Command] Calculation cancelled, result discarded",
          ),
        );
        return;
      }
      log.error(
        vscode.l10n.t(
          "[Calculate Folder Command] Calculation failed: {0}",
          getErrorMessage(error),
        ),
      );
      if (runId === this.runId) {
        this.statusBarManager.hide();
        this.reportFailure(error);
      }
    } finally {
      // 只有最新一次运行才有资格收尾状态位。陈旧运行若在这里复位，会把正在进行
      // 的新运行误标为"已结束"，此后点击状态栏只会隐藏结果，无法再取消计算。
      if (runId === this.runId) {
        this.isCalculating = false;
        this.currentRun = undefined;
      }
      run.dispose();
    }
  }

  /**
   * 计算失败时给出一句原始原因；详情已写入输出日志。
   */
  private reportFailure(error: unknown): void {
    vscode.window.showErrorMessage(
      vscode.l10n.t("Calculation failed: {0}", getErrorMessage(error)),
    );
  }

  /**
   * 显示计算结果
   */
  private showResult(result: FolderCalculationResult): void {
    this.lastResult = result;
    const statusText = Formatters.formatForStatusBar(result);
    this.statusBarManager.showFolderResult(statusText);

    log.debug(vscode.l10n.t("[Calculate Folder Command] Result displayed"));
  }

  /**
   * 配置热加载后重新渲染当前结果显示（若存在）。
   * 由 extension.ts 集中式配置监听在 statusBar.template / fileSizeBase 变化时调用，
   * 使正在显示的结果立即按最新模板刷新，无需重启或重新计算。
   */
  public refreshDisplay(): void {
    if (this.hasResult && this.lastResult) {
      this.showResult(this.lastResult);
    }
  }

  /**
   * 隐藏状态栏（外部调用，例如 dismiss 命令）
   */
  public hideStatusBar(): void {
    this.statusBarManager.hide();
    this.hasResult = false;
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    // StatusBarManager 由 extension.ts 统一管理
  }
}

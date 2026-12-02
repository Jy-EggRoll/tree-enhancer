import * as vscode from "vscode";
import { ExtensionConfig, ExplorerSortOrder, IncrementalNaming } from "./types";

/**
 * 配置管理器类，提供统一的配置访问接口。
 *
 * 默认值的唯一事实源是 package.json 的 contributes.configuration：用户未设置时
 * VSCode 的 get() 会返回该处声明的默认值（含 nls 文案），因此本文件不再重复写
 * 一份字面量——两处各写一份必然迟早漂移。
 *
 * 代价是类型层面的：get() 的签名允许 undefined，故统一经 getConfigValue 收窄。
 * 新增配置项时必须同时在 package.json 声明默认值，否则这里会拿到 undefined。
 */
export class ConfigManager {
  private static readonly CONFIG_SECTION = "tree-enhancer"; // 本扩展的配置命名空间
  private static readonly EXPLORER_SECTION = "explorer"; // 官方资源管理器的配置命名空间

  /**
   * 读取配置项并向 TS 断言"一定有值"。
   * 刻意不传第二个参数：默认值只由 package.json 声明，避免两处各写一份。
   */
  private static getConfigValue<T>(key: string): T {
    return vscode.workspace
      .getConfiguration(this.CONFIG_SECTION)
      .get<T>(key) as T;
  }

  /**
   * 读取官方 explorer 配置项。
   *
   * 这些设置由 VSCode 声明，默认值不属于本扩展的清单。宿主未注册该设置时
   * get() 会返回 undefined，若直接使用，行为会与官方默认相反，故显式传入官方默认值。
   */
  private static getExplorerValue<T>(key: string, defaultValue: T): T {
    return vscode.workspace
      .getConfiguration(this.EXPLORER_SECTION)
      .get<T>(key, defaultValue) as T;
  }

  /**
   * 读取对象型模板配置的某个字段（fileTemplate / imageFileTemplate）。
   * 字段缺失时返回空串，不再自造一句兜底文案。
   */
  private static getTemplateField(key: string, field: string): string {
    const value = this.getConfigValue<Record<string, string>>(key);
    return value?.[field] ?? "";
  }

  /**
   * 获取完整的扩展配置
   */
  public static getConfig(): ExtensionConfig {
    return {
      fileSizeBase: this.getConfigValue<number>("fileSizeBase"),
      fileTemplate: this.getTemplateField("fileTemplate", "fileString"),
      imageFileTemplate: this.getTemplateField(
        "imageFileTemplate",
        "imageFileString",
      ),
      dateTimeFormat: this.getConfigValue<string>("dateTimeFormat"),
      startupDelay: this.getConfigValue<number>("startupDelay"),
      largeFileThreshold: this.getConfigValue<number>("largeFileThreshold"),
    };
  }

  /**
   * 检查配置变更是否影响本扩展
   */
  public static isConfigChanged(
    event: vscode.ConfigurationChangeEvent,
  ): boolean {
    return event.affectsConfiguration(this.CONFIG_SECTION);
  }

  /**
   * 获取文件大小计算基底（1000 或 1024）
   */
  public static getFileSizeBase(): number {
    return this.getConfigValue<number>("fileSizeBase");
  }

  /**
   * 获取启动延迟时间（秒）
   */
  public static getStartupDelay(): number {
    return this.getConfigValue<number>("startupDelay");
  }

  /**
   * 获取日期时间格式模板
   */
  public static getDateTimeFormat(): string {
    return this.getConfigValue<string>("dateTimeFormat");
  }

  /**
   * 获取状态栏模板
   */
  public static getStatusBarTemplate(): string {
    return this.getConfigValue<string>("statusBar.template");
  }

  /**
   * 获取状态栏自动消失延迟时间（秒）
   */
  public static getStatusBarDismissDelay(): number {
    return this.getConfigValue<number>("statusBar.dismissDelay");
  }

  /**
   * 获取状态栏文件信息自动显示是否启用
   */
  public static getFileInfoEnabled(): boolean {
    return this.getConfigValue<boolean>("statusBar.fileInfoEnabled");
  }

  /**
   * 获取终端文件浏览器是否启用
   */
  public static getTerminalExplorerEnabled(): boolean {
    return this.getConfigValue<boolean>("terminalExplorer.enabled");
  }

  /**
   * 获取终端文件浏览器是否隐藏被 files.exclude 排除的条目
   */
  public static getHideExcluded(): boolean {
    return this.getConfigValue<boolean>("terminalExplorer.hideExcluded");
  }

  /**
   * 获取终端文件浏览器复制路径时是否加双引号
   */
  public static getCopyPathQuote(): boolean {
    return this.getConfigValue<boolean>("terminalExplorer.copyPathQuote");
  }

  /**
   * 获取终端 CWD 进入 Git 仓库时是否让内置 Git 注册该仓库
   */
  public static getFollowGitRepository(): boolean {
    return this.getConfigValue<boolean>("terminalExplorer.followGitRepository");
  }

  // ===== 官方 explorer 设置 =====
  // 删除、拖放与排序的行为跟官方资源管理器一致，因此读取官方设置而不是自建同名开关。
  // 集中在此声明，便于看清本扩展依赖了哪些官方设置。

  /**
   * 官方 explorer.confirmDelete：删除前是否弹出确认
   */
  public static getExplorerConfirmDelete(): boolean {
    return this.getExplorerValue<boolean>("confirmDelete", true);
  }

  /**
   * 官方 explorer.confirmDragAndDrop：树内移动前是否弹出确认
   */
  public static getExplorerConfirmDragAndDrop(): boolean {
    return this.getExplorerValue<boolean>("confirmDragAndDrop", true);
  }

  /**
   * 官方 explorer.autoOpenDroppedFile：拖入单个文件后是否自动打开
   */
  public static getExplorerAutoOpenDroppedFile(): boolean {
    return this.getExplorerValue<boolean>("autoOpenDroppedFile", true);
  }

  /**
   * 官方 explorer.enableDragAndDrop：是否启用拖放。
   * 官方 resourceExplorer 的开关同时作用于本扩展的终端文件树。
   */
  public static getExplorerEnableDragAndDrop(): boolean {
    return this.getExplorerValue<boolean>("enableDragAndDrop", true);
  }

  /**
   * 官方 explorer.sortOrder：目录与文件的排序方式。
   * 未实现的取值（type / modified / foldersNestsFiles）由排序层回退到 default。
   */
  public static getExplorerSortOrder(): ExplorerSortOrder {
    return this.getExplorerValue<ExplorerSortOrder>("sortOrder", "default");
  }

  /**
   * 官方 explorer.sortOrderReverse：是否反转排序结果
   */
  public static getExplorerSortOrderReverse(): boolean {
    return this.getExplorerValue<boolean>("sortOrderReverse", false);
  }

  /**
   * 官方 explorer.incrementalNaming：复制粘贴同名时的命名策略。
   * 来源 files.contribution.ts，默认 simple。
   */
  public static getExplorerIncrementalNaming(): IncrementalNaming {
    return this.getExplorerValue<IncrementalNaming>(
      "incrementalNaming",
      "simple",
    );
  }
}

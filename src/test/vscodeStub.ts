/**
 * 测试用的 vscode 模块桩件。
 *
 * 单元测试在扩展宿主之外运行，真实的 vscode 模块不可用；
 * scripts/run-tests.cjs 会把源码中的 "vscode" 导入别名到本文件。
 *
 * 只实现被测试代码实际用到的 API，未实现的一律不提供，
 * 以便测试在遇到意外依赖时明确报错，而不是静默得到 undefined。
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 扩展根目录的绝对路径，由 scripts/run-tests.cjs 在打包时用 esbuild define 注入。
 * 用于读取 package.json 声明的配置默认值——桩件按真实 VSCode 的行为在用户未设置时
 * 返回这些声明值，而不是让被测代码自带的字面量兜底（那样测的就不是真实行为了）。
 */
declare const __EXTENSION_ROOT__: string;

/** 供测试注入的配置表：{ 配置节: { 键: 值 } } */
let configStore: Record<string, Record<string, unknown>> = {};

/** 已显示的错误与警告消息，供测试断言提示内容 */
let errorMessages: string[] = [];
let warningMessages: string[] = [];

/** 每条错误提示携带的按钮文案，与 errorMessages 按下标对应 */
let errorActions: string[][] = [];

/** 模态警告与错误提示的返回值（模拟用户点击某个按钮） */
let warningResponse: string | undefined;
let errorResponse: string | undefined;

/** 为 true 时错误提示保持未关闭，直到测试调用 __resolveErrorResponse */
let errorResponsePending = false;
let resolvePendingError: ((response: string | undefined) => void) | undefined;

export enum StatusBarAlignment {
  Left = 1,
  Right = 2,
}

/** 状态栏项桩：记录 text/tooltip 与可见状态，供状态栏管理器测试断言 */
export interface FakeStatusBarItem {
  text: string;
  tooltip: string | undefined;
  command: unknown;
  visible: boolean;
  disposed: boolean;
  show(): void;
  hide(): void;
  dispose(): void;
}

/** 已创建的状态栏项，按创建顺序排列 */
export const statusBarItems: FakeStatusBarItem[] = [];

export function __getMessages() {
  return { error: errorMessages, warning: warningMessages };
}

/** 取每条错误提示携带的按钮文案 */
export function __getErrorActions() {
  return errorActions;
}

/** 设置 showWarningMessage 的返回值；undefined 表示用户关闭对话框 */
export function __setWarningResponse(response: string | undefined) {
  warningResponse = response;
}

/** 设置 showErrorMessage 的返回值；用于模拟用户点击提示里的按钮 */
export function __setErrorResponse(response: string | undefined) {
  errorResponse = response;
  errorResponsePending = false;
}

/** 让错误提示保持打开，直到调用 __resolveErrorResponse */
export function __pendErrorResponse() {
  errorResponsePending = true;
  resolvePendingError = undefined;
}

/** 关闭待处理的错误提示，并返回用户点击的按钮文案 */
export function __resolveErrorResponse(response: string | undefined) {
  errorResponsePending = false;
  const resolve = resolvePendingError;
  resolvePendingError = undefined;
  resolve?.(response);
}

/** 供测试注入的 asRelativePath 结果覆盖表 */
let relativePathOverrides: Record<string, string> = {};

/** 供测试注入的工作区文件夹（createWorkspaceWatchers 依赖） */
let workspaceFolders: Array<{ uri: { fsPath: string } }> = [];

interface StubWatcherCallbacks {
  change: Array<(uri: unknown) => void>;
  create: Array<(uri: unknown) => void>;
  delete: Array<(uri: unknown) => void>;
}

/** createFileSystemWatcher 创建的监控器登记表，供测试触发事件与断言范围 */
let createdWatchers: Array<{
  base: unknown;
  pattern: string;
  callbacks: StubWatcherCallbacks;
}> = [];

export function __setConfig(store: Record<string, Record<string, unknown>>) {
  configStore = store;
}

export function __setRelativePathOverride(overrides: Record<string, string>) {
  relativePathOverrides = overrides;
}

/** 注入工作区文件夹列表 */
export function __setWorkspaceFolders(
  folders: Array<{ uri: { fsPath: string } }>,
) {
  workspaceFolders = folders;
}

/** 模拟文件系统变更：向所有已创建监控器派发指定事件 */
export function __fireWatcher(
  kind: "change" | "create" | "delete",
  uri: unknown,
) {
  for (const watcher of createdWatchers) {
    for (const callback of watcher.callbacks[kind]) {
      callback(uri);
    }
  }
}

/** 读取已创建监控器的监听范围（base + pattern），用于断言递归/非递归 */
export function __getCreatedWatchers() {
  return createdWatchers.map(({ base, pattern }) => ({ base, pattern }));
}

/** 已执行命令的记录（命令名 + 参数），供测试断言 */
let executedCommands: Array<{ command: string; args: unknown[] }> = [];

/** 命令失败注入表：命令名 → 调用时抛出的错误 */
let commandErrors: Record<string, Error> = {};

/** 取已执行命令的调用记录 */
export function __getExecutedCommands() {
  return executedCommands;
}

/** 让指定命令在被调用时抛错，用于验证调用方的容错分支 */
export function __setCommandError(command: string, error: Error) {
  commandErrors[command] = error;
}

export function __reset() {
  configStore = {};
  relativePathOverrides = {};
  workspaceFolders = [];
  createdWatchers = [];
  executedCommands = [];
  commandErrors = {};
  errorMessages = [];
  warningMessages = [];
  errorActions = [];
  warningResponse = undefined;
  errorResponse = undefined;
  errorResponsePending = false;
  resolvePendingError = undefined;
  statusBarItems.length = 0;
  __resetFs();
}

/** 解析 %key% 形式的清单字符串（模拟 VSCode 对 package.nls.json 的替换） */
function resolveManifestString(
  value: unknown,
  nls: Record<string, string>,
): unknown {
  if (typeof value === "string") {
    const match = value.match(/^%([^%]+)%$/);
    return match ? (nls[match[1]] ?? value) : value;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [
        key,
        resolveManifestString(nested, nls),
      ]),
    );
  }
  return value;
}

/**
 * 读取 package.json 中 contributes.configuration 声明的默认值，
 * 键为完整配置键（如 tree-enhancer.fileSizeBase）。
 * 读不到时返回空表，此时 get() 只返回注入值或调用方传入的默认值。
 */
function loadDeclaredDefaults(): Record<string, unknown> {
  try {
    const pkg = JSON.parse(
      readFileSync(join(__EXTENSION_ROOT__, "package.json"), "utf8"),
    );
    const nls = JSON.parse(
      readFileSync(join(__EXTENSION_ROOT__, "package.nls.json"), "utf8"),
    );
    const properties = (pkg?.contributes?.configuration?.properties ??
      {}) as Record<string, { default?: unknown }>;

    const defaults: Record<string, unknown> = {};
    for (const [key, schema] of Object.entries(properties)) {
      if (schema && "default" in schema) {
        defaults[key] = resolveManifestString(schema.default, nls);
      }
    }
    return defaults;
  } catch {
    return {};
  }
}

const declaredDefaults = loadDeclaredDefaults();

/**
 * 与 vscode.FileType 的取值一致。
 * 注意符号链接是位掩码组合：File|SymbolicLink = 65，Directory|SymbolicLink = 66。
 */
export const FileType = {
  Unknown: 0,
  File: 1,
  Directory: 2,
  SymbolicLink: 64,
} as const;

/**
 * TreeItem 最小实现：只保存 getChildren 相关测试会读取的字段。
 * 真实 TreeItem 的 label 还支持 TreeItemLabel 对象，本扩展只用字符串。
 */
export class TreeItem {
  public label?: string;
  public collapsibleState?: number;
  public iconPath?: unknown;
  public resourceUri?: unknown;
  public command?: unknown;
  public contextValue?: string;
  public tooltip?: unknown;

  constructor(label: string, collapsibleState?: number) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}

export const TreeItemCollapsibleState = {
  None: 0,
  Collapsed: 1,
  Expanded: 2,
} as const;

/** 只保留测试用到的两个内置图标标识 */
export const ThemeIcon = {
  File: { id: "file" },
  Folder: { id: "folder" },
} as const;

/** EventEmitter 最小实现：够 TreeDataProvider 的刷新事件使用 */
export class EventEmitter<T> {
  private listeners: Array<(event: T) => void> = [];

  public readonly event = (listener: (event: T) => void) => {
    this.listeners.push(listener);
    return {
      dispose: () => {
        this.listeners = this.listeners.filter((item) => item !== listener);
      },
    };
  };

  public fire(event: T): void {
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }

  public dispose(): void {
    this.listeners = [];
  }
}

/** 虚拟文件系统节点类型。symlink* 用于复刻 readDirectory 返回的位掩码组合。 */
export type VirtualKind =
  "file" | "dir" | "symlinkFile" | "symlinkDir" | "unknown";

export interface VirtualEntry {
  name: string;
  kind: VirtualKind;
  /** 文件大小（字节），仅 file 有意义 */
  size?: number;
  /** 子项，仅 dir 有意义 */
  children?: VirtualEntry[];
  /** 该条目在 stat / readDirectory 时抛错，用于覆盖容错分支 */
  fail?: boolean;
}

/** 虚拟文件系统按绝对路径索引 */
let virtualNodes = new Map<string, VirtualEntry>();

/** fs.delete 的调用记录，用于断言是否尝试过永久删除 */
let deleteCalls: Array<{ path: string; useTrash: boolean }> = [];

/** 等待 fs.delete 调用数达到目标值的回调 */
let deleteCallWaiters: Array<{ count: number; resolve: () => void }> = [];

/** fs.copy 与 fs.rename 的调用记录，用于断言复制/移动路径与覆盖选项 */
let copyCalls: Array<{ source: string; target: string; overwrite: boolean }> =
  [];
let renameCalls: Array<{
  source: string;
  target: string;
  overwrite: boolean;
}> = [];

/** 按路径注入删除失败；onlyUseTrash 用于只让回收站删除失败、彻底删除成功 */
let deleteErrors = new Map<string, { error: unknown; onlyUseTrash: boolean }>();

/** 按源路径注入复制/重命名失败，用于覆盖跨挂载回退等分支 */
let copyErrors = new Map<string, unknown>();
let renameErrors = new Map<string, unknown>();

/** 每次文件系统调用的模拟延迟（事件循环节拍数），0 表示不延迟 */
let fsLatencyHops = 0;

/** 虚拟文件系统调用的在途与总量统计，供"并发是否有上限"的断言使用 */
export const fsStats = {
  inFlight: 0,
  peakInFlight: 0,
  statCalls: 0,
  readDirCalls: 0,
};

/** 虚拟文件系统返回的固定修改时间，便于断言 */
export const VIRTUAL_FS_MTIME = 1700000000000;

export function __resetFs(): void {
  virtualNodes = new Map();
  deleteCalls = [];
  deleteCallWaiters = [];
  copyCalls = [];
  renameCalls = [];
  deleteErrors = new Map();
  copyErrors = new Map();
  renameErrors = new Map();
  fsLatencyHops = 0;
  fsStats.inFlight = 0;
  fsStats.peakInFlight = 0;
  fsStats.statCalls = 0;
  fsStats.readDirCalls = 0;
}

/** 取 fs.delete 的调用记录 */
export function __getDeleteCalls(): Array<{ path: string; useTrash: boolean }> {
  return deleteCalls;
}

/**
 * 等待 fs.delete 的累计调用数达到 count。
 * 已达标时立即返回，避免测试依赖固定时长。
 */
export function __waitForDeleteCalls(count: number): Promise<void> {
  if (deleteCalls.length >= count) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    deleteCallWaiters.push({ count, resolve });
  });
}

/** 取 fs.copy 的调用记录 */
export function __getCopyCalls(): Array<{
  source: string;
  target: string;
  overwrite: boolean;
}> {
  return copyCalls;
}

/** 取 fs.rename 的调用记录 */
export function __getRenameCalls(): Array<{
  source: string;
  target: string;
  overwrite: boolean;
}> {
  return renameCalls;
}

/** 让指定路径的 fs.delete 抛出给定错误 */
export function __setDeleteError(
  path: string,
  error: unknown,
  onlyUseTrash = false,
): void {
  deleteErrors.set(path, { error, onlyUseTrash });
}

/** 让指定源路径的 fs.copy 抛出给定错误 */
export function __setCopyError(path: string, error: unknown): void {
  copyErrors.set(path, error);
}

/** 让指定源路径的 fs.rename 抛出给定错误 */
export function __setRenameError(path: string, error: unknown): void {
  renameErrors.set(path, error);
}

/**
 * 注入虚拟文件树：root 为根目录绝对路径，children 为其直接子项。
 * rootOptions 用于让根目录自身失败（例如权限不足），覆盖计算入口的失败分支。
 */
export function __setVirtualFs(
  root: string,
  children: VirtualEntry[],
  rootOptions: Partial<VirtualEntry> = {},
): void {
  virtualNodes = new Map();
  const index = (path: string, entry: VirtualEntry): void => {
    virtualNodes.set(path, entry);
    for (const child of entry.children ?? []) {
      index(`${path}/${child.name}`, child);
    }
  };
  index(root, { name: root, kind: "dir", children, ...rootOptions });
}

/** 注入文件系统调用延迟（事件循环节拍数） */
export function __setFsLatency(hops: number): void {
  fsLatencyHops = hops;
}

function typeOf(kind: VirtualKind): number {
  switch (kind) {
    case "file":
      return FileType.File;
    case "dir":
      return FileType.Directory;
    // 符号链接返回"目标类型 | SymbolicLink"的位掩码，与真实 readDirectory 一致
    case "symlinkFile":
      return FileType.File | FileType.SymbolicLink;
    case "symlinkDir":
      return FileType.Directory | FileType.SymbolicLink;
    default:
      return FileType.Unknown;
  }
}

async function fsDelay(): Promise<void> {
  for (let i = 0; i < fsLatencyHops; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/**
 * 抛出 Node 风格的错误文本，与真实 file: 方案一致：
 * 缺项为 ENOENT，类型不符为 ENOTDIR。
 */
/** 唤醒已满足条件的删除调用等待者 */
function notifyDeleteCallWaiters(): void {
  deleteCallWaiters = deleteCallWaiters.filter((waiter) => {
    if (deleteCalls.length < waiter.count) {
      return true;
    }
    waiter.resolve();
    return false;
  });
}

function throwNodeError(
  uri: { path: string },
  code: "ENOENT" | "ENOTDIR",
): never {
  throw new Error(`${code}: ${uri.path}`);
}

/** 删除虚拟节点及其全部后代 */
function removeSubtree(path: string): void {
  virtualNodes.delete(path);
  const prefix = `${path}/`;
  for (const key of [...virtualNodes.keys()]) {
    if (key.startsWith(prefix)) {
      virtualNodes.delete(key);
    }
  }
}

/** 取虚拟节点自身与全部后代 */
function subtreeEntries(path: string): Array<[string, VirtualEntry]> {
  const prefix = `${path}/`;
  return [...virtualNodes.entries()].filter(
    ([key]) => key === path || key.startsWith(prefix),
  );
}

/**
 * 包裹一次虚拟文件系统调用：统计在途数、施加延迟。
 * 与被测代码的并发上限无关，只让"同时有多少个调用在途"可被观测。
 */
async function trackFsCall<T>(call: () => T): Promise<T> {
  fsStats.inFlight++;
  if (fsStats.inFlight > fsStats.peakInFlight) {
    fsStats.peakInFlight = fsStats.inFlight;
  }
  try {
    await fsDelay();
    return call();
  } finally {
    fsStats.inFlight--;
  }
}

export const workspace = {
  get workspaceFolders() {
    return workspaceFolders;
  },

  /**
   * 复刻真实行为：能求出相对路径时返回相对路径，否则原样返回绝对路径。
   * 测试可通过 __setRelativePathOverride 指定映射；未指定时按"路径在工作区内"
   * 处理，即去掉工作区前缀。
   */
  asRelativePath(
    uri: { fsPath: string },
    _includeWorkspaceFolder?: boolean,
  ): string {
    if (uri.fsPath in relativePathOverrides) {
      return relativePathOverrides[uri.fsPath];
    }
    return uri.fsPath.replace(/^\//, "");
  },

  getConfiguration(section: string) {
    return {
      /**
       * 复刻真实行为：注入值优先，其次 package.json 声明的默认值，
       * 最后才是调用方传入的 default（仅用于 package.json 未声明的键）。
       */
      get<T>(key: string, defaultValue?: T): T | undefined {
        const injected = configStore[section]?.[key];
        if (injected !== undefined) {
          return injected as T;
        }
        const declared = declaredDefaults[`${section}.${key}`];
        return declared !== undefined ? (declared as T) : defaultValue;
      },
    };
  },

  /**
   * 虚拟文件系统：只实现被测代码用到的 stat 与 readDirectory。
   * 读不到或标记了 fail 的条目一律抛错，以复刻真实的权限/存在性失败。
   * 路径用 uri.path 索引，因为 FolderCalculator 按 path 遍历。
   */
  fs: {
    async stat(uri: { path: string }) {
      fsStats.statCalls++;
      return trackFsCall(() => {
        const node = virtualNodes.get(uri.path);
        if (!node || node.fail) {
          return throwNodeError(uri, "ENOENT");
        }
        return {
          type: typeOf(node.kind),
          size: node.size ?? 0,
          mtime: VIRTUAL_FS_MTIME,
        };
      });
    },

    async readDirectory(uri: { path: string }) {
      fsStats.readDirCalls++;
      return trackFsCall((): Array<[string, number]> => {
        const node = virtualNodes.get(uri.path);
        if (!node || node.fail) {
          return throwNodeError(uri, "ENOENT");
        }
        if (node.kind !== "dir") {
          return throwNodeError(uri, "ENOTDIR");
        }
        return (node.children ?? []).map(
          (child) => [child.name, typeOf(child.kind)] as [string, number],
        );
      });
    },

    async delete(
      uri: { path: string },
      options?: { recursive?: boolean; useTrash?: boolean },
    ) {
      return trackFsCall((): void => {
        deleteCalls.push({
          path: uri.path,
          useTrash: options?.useTrash === true,
        });
        notifyDeleteCallWaiters();
        const injected = deleteErrors.get(uri.path);
        if (
          injected !== undefined &&
          (!injected.onlyUseTrash || options?.useTrash === true)
        ) {
          throw injected.error;
        }
        if (!virtualNodes.has(uri.path)) {
          throwNodeError(uri, "ENOENT");
        }
        removeSubtree(uri.path);
      });
    },

    /**
     * 虚拟复制：按官方 workspace.fs.copy 的语义，目录连同其后代整体复制；
     * 目标已存在且未要求覆盖时抛 EEXIST。
     */
    async copy(
      source: { path: string },
      target: { path: string },
      options?: { overwrite?: boolean },
    ) {
      return trackFsCall((): void => {
        const overwrite = options?.overwrite === true;
        copyCalls.push({
          source: source.path,
          target: target.path,
          overwrite,
        });
        const injected = copyErrors.get(source.path);
        if (injected !== undefined) {
          throw injected;
        }
        if (!virtualNodes.has(source.path)) {
          throwNodeError(source, "ENOENT");
        }
        if (virtualNodes.has(target.path)) {
          if (!overwrite) {
            throw new Error(`EEXIST: file already exists, ${target.path}`);
          }
          removeSubtree(target.path);
        }
        for (const [key, entry] of subtreeEntries(source.path)) {
          virtualNodes.set(target.path + key.slice(source.path.length), entry);
        }
      });
    },

    /**
     * 虚拟重命名：移动节点与全部后代。目标已存在且未要求覆盖时抛 EEXIST，
     * 与磁盘文件系统的 rename 行为一致。
     */
    async rename(
      source: { path: string },
      target: { path: string },
      options?: { overwrite?: boolean },
    ) {
      return trackFsCall((): void => {
        const overwrite = options?.overwrite === true;
        renameCalls.push({
          source: source.path,
          target: target.path,
          overwrite,
        });
        const injected = renameErrors.get(source.path);
        if (injected !== undefined) {
          throw injected;
        }
        if (!virtualNodes.has(source.path)) {
          throwNodeError(source, "ENOENT");
        }
        if (virtualNodes.has(target.path)) {
          if (!overwrite) {
            throw new Error(`EEXIST: file already exists, ${target.path}`);
          }
          removeSubtree(target.path);
        }
        const entries = subtreeEntries(source.path);
        for (const [key] of entries) {
          virtualNodes.delete(key);
        }
        for (const [key, entry] of entries) {
          virtualNodes.set(target.path + key.slice(source.path.length), entry);
        }
      });
    },
  },

  /**
   * 返回一个可被测试触发的假监控器。
   * 真实 vscode 的 FileSystemWatcher 事件无法在宿主外模拟，
   * 故登记回调并由 __fireWatcher 派发。
   */
  createFileSystemWatcher(pattern: { base: unknown; pattern: string }) {
    const callbacks: StubWatcherCallbacks = {
      change: [],
      create: [],
      delete: [],
    };
    createdWatchers.push({
      base: pattern.base,
      pattern: pattern.pattern,
      callbacks,
    });
    return {
      onDidChange(cb: (uri: unknown) => void) {
        callbacks.change.push(cb);
        return { dispose() {} };
      },
      onDidCreate(cb: (uri: unknown) => void) {
        callbacks.create.push(cb);
        return { dispose() {} };
      },
      onDidDelete(cb: (uri: unknown) => void) {
        callbacks.delete.push(cb);
        return { dispose() {} };
      },
      dispose() {},
    };
  },
};

/** 最小 RelativePattern 桩：仅保留 base 与 pattern 供断言 */
export class RelativePattern {
  constructor(
    public base: unknown,
    public pattern: string,
  ) {}
}

/**
 * 复刻真实 Uri.joinPath 的路径归一化：折叠 "." 与 ".."、去掉重复斜杠。
 * 真实实现会消除 ".." 段，测试桩若只做字符串拼接，父目录计算会得到
 * "/root/sub/b.txt/../a.txt" 这类与宿主不一致的路径。
 */
function normalizeUriPath(path: string): string {
  const isAbsolute = path.startsWith("/");
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return (isAbsolute ? "/" : "") + segments.join("/");
}

export const Uri = {
  file(fsPath: string) {
    return { scheme: "file", path: fsPath, fsPath };
  },

  /** 与真实 Uri 一致：base 末尾斜杠不重复，子项以 / 连接，并归一化 . 与 .. */
  joinPath(base: { scheme: string; path: string }, ...parts: string[]) {
    const path = normalizeUriPath(
      [base.path.replace(/\/+$/, ""), ...parts].join("/"),
    );
    return { scheme: base.scheme, path, fsPath: path };
  },
};

/**
 * vscode.CancellationTokenSource 的最小复刻：cancel() 后 token.isCancellationRequested 为 true。
 * onCancellationRequested 刻意不提供实现——被测代码不应订阅取消事件，
 * 一旦订阅就应在此明确报错，而不是静默拿到一个空实现。
 */
export class CancellationTokenSource {
  public readonly token = {
    isCancellationRequested: false,
    onCancellationRequested(): never {
      throw new Error(
        "CancellationToken.onCancellationRequested 未在测试桩中实现",
      );
    },
  };

  public cancel(): void {
    this.token.isCancellationRequested = true;
  }

  /** 桩件不持有需要释放的资源 */
  public dispose(): void {}
}

export const l10n = {
  t(message: string, ...args: unknown[]): string {
    return args.reduce<string>(
      (acc, arg, i) => acc.replace(`{${i}}`, String(arg)),
      message,
    );
  },
};

/**
 * window 桩：单测在 getLogger() 之前不应调用 initLogger()，
 * 因此 createOutputChannel 一旦被调用即抛错（保持"未实现就明确报错"的约定）。
 */
export const window = {
  createStatusBarItem(
    _alignment: StatusBarAlignment,
    _priority?: number,
  ): FakeStatusBarItem {
    const item: FakeStatusBarItem = {
      text: "",
      tooltip: undefined,
      command: undefined,
      visible: false,
      disposed: false,
      show() {
        item.visible = true;
      },
      hide() {
        item.visible = false;
      },
      dispose() {
        item.disposed = true;
      },
    };
    statusBarItems.push(item);
    return item;
  },

  createOutputChannel(_name: string, _options?: unknown): never {
    throw new Error(
      "createOutputChannel 未在测试桩中实现：单元测试不应调用 initLogger()",
    );
  },

  showErrorMessage(
    message: string,
    ...items: string[]
  ): Thenable<string | undefined> {
    errorMessages.push(message);
    errorActions.push(items);
    if (errorResponsePending) {
      return new Promise<string | undefined>((resolve) => {
        resolvePendingError = resolve;
      });
    }
    return Promise.resolve(errorResponse);
  },

  /**
   * 记录警告消息并返回注入的选择结果，用于覆盖确认对话框的
   * 「确认」与「取消」两条路径。未注入时返回 undefined，等价于用户未选择按钮。
   */
  showWarningMessage(
    message: string,
    ..._args: unknown[]
  ): Thenable<string | undefined> {
    warningMessages.push(message);
    return Promise.resolve(warningResponse);
  },
};

/**
 * commands 桩：记录调用并按注入的错误表决定是否抛错。
 * 供"让内置 Git 注册仓库"这类依赖命令调用的代码做断言。
 */
export const commands = {
  async executeCommand(command: string, ...args: unknown[]): Promise<unknown> {
    executedCommands.push({ command, args });
    const error = commandErrors[command];
    if (error) {
      throw error;
    }
    return undefined;
  },
};

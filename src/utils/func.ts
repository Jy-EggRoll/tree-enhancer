export { initLogger, getLogger } from "./logger";
export type { ILogger } from "./logger";

/** 取出可展示的错误文本；抛出值不一定是 Error，也要能显示 */
export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

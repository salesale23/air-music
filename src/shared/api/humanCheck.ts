import { getApiBaseUrl } from "./baseUrl";

export type HumanCheckAction = "login" | "register" | "reset";
export type HumanCheckMode = "off" | "optional" | "required";

export interface HumanCheckRequest {
  action: HumanCheckAction;
  mode: Exclude<HumanCheckMode, "off">;
}

export type HumanCheckPrompt = (
  request: HumanCheckRequest,
) => Promise<string | null>;

export class HumanCheckCancelledError extends Error {
  constructor() {
    super("The human check was closed.");
    this.name = "HumanCheckCancelledError";
  }
}

const MODES: ReadonlySet<unknown> = new Set<HumanCheckMode>([
  "off",
  "optional",
  "required",
]);

let activePrompt: HumanCheckPrompt | null = null;

export function setHumanCheckPrompt(next: HumanCheckPrompt | null): void {
  activePrompt = next;
}

export function humanCheckPageUrl(action: HumanCheckAction): string {
  return `${getApiBaseUrl()}/v1/auth/verify?action=${action}`;
}

export function humanCheckOrigin(): string {
  return new URL(getApiBaseUrl()).origin;
}

export function isHumanCheckMode(value: unknown): value is HumanCheckMode {
  return MODES.has(value);
}

async function askPrompt(request: HumanCheckRequest): Promise<string | null> {
  return activePrompt ? activePrompt(request) : null;
}

export async function runHumanCheck(
  action: HumanCheckAction,
  mode: HumanCheckMode,
): Promise<string | undefined> {
  if (mode === "off") return undefined;
  const token = await askPrompt({ action, mode });
  if (token) return token;
  if (mode === "required") throw new HumanCheckCancelledError();
  return undefined;
}

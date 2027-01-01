import { APP_VERSION } from "@/shared/config/version";
import { detectOs } from "@/shared/lib/os";

export const CLIENT_HEADERS = {
  "X-Api-Version": "2",
  "X-Air-Platform": "desktop",
  "X-Air-Version": APP_VERSION.slice(0, 32),
  "X-Air-OS": detectOs(),
} as const;

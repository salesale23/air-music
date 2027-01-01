import type { Plugin } from "vite";

// CSP plugin name, dev command and injected meta tag tokens.
const PLUGIN_NAME = "air-content-security-policy";
const DEV_COMMAND = "serve";
const META_TAG = "meta";
const HTTP_EQUIV_ATTR = "http-equiv";
const POLICY_ATTR = "Content-Security-Policy";
const INJECT_TO = "head-prepend";

// Script source tokens. A build never allows unsafe-eval because this page holds window.airElectron,
// so remote code must never be evaluated here (youtube's player snippet runs in the worker window
// instead).
const SELF_SOURCE = "'self'";
const WASM_EVAL_SOURCE = "'wasm-unsafe-eval'";
const INLINE_SOURCE = "'unsafe-inline'";
const EVAL_SOURCE = "'unsafe-eval'";

// Remaining directives and separators for the policy string.
const DEFAULT_SRC = "default-src 'self'";
const STYLE_SRC =
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com";
const FONT_SRC = "font-src 'self' data: https://fonts.gstatic.com";
const IMG_SRC = "img-src 'self' * http: https: data: blob: air-local:";
const MEDIA_SRC = "media-src 'self' * http: https: data: blob: air-local:";
const CONNECT_SRC =
  "connect-src 'self' * http: https: ws: wss: data: blob: air-local-dict:";
const DEV_FRAME_SUFFIX = " http://localhost:* http://127.0.0.1:*";
const WORKER_SRC = "worker-src 'self' blob:";
const OBJECT_SRC = "object-src 'none'";
const BASE_URI = "base-uri 'self'";
const FORM_ACTION = "form-action 'none'";
const SOURCE_SEPARATOR = " ";
const DIRECTIVE_SEPARATOR = "; ";

function scriptSourceList(isDev: boolean): string[] {
  const sources = [SELF_SOURCE, WASM_EVAL_SOURCE];
  if (isDev) sources.push(INLINE_SOURCE, EVAL_SOURCE);
  return sources;
}

function contentSecurityPolicy(isDev: boolean): string {
  const frameSrc = `frame-src http://localhost:*${isDev ? DEV_FRAME_SUFFIX : ""}`;
  const directives = [
    DEFAULT_SRC,
    `script-src ${scriptSourceList(isDev).join(SOURCE_SEPARATOR)}`,
    STYLE_SRC,
    FONT_SRC,
    IMG_SRC,
    MEDIA_SRC,
    CONNECT_SRC,
    frameSrc,
    WORKER_SRC,
    OBJECT_SRC,
    BASE_URI,
    FORM_ACTION,
  ];
  return directives.join(DIRECTIVE_SEPARATOR);
}

export function contentSecurityPolicyPlugin(): Plugin {
  let isDev = false;
  return {
    name: PLUGIN_NAME,
    configResolved(config) {
      isDev = config.command === DEV_COMMAND;
    },
    transformIndexHtml() {
      return [
        {
          tag: META_TAG,
          attrs: {
            [HTTP_EQUIV_ATTR]: POLICY_ATTR,
            content: contentSecurityPolicy(isDev),
          },
          injectTo: INJECT_TO,
        },
      ];
    },
  };
}

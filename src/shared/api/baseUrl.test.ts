import { it, expect, describe } from "vitest";
import * as base from "./baseUrl";

const {
  DEFAULT_PRIMARY_API: FALLBACK,
  isSecureBaseUrl: isSecure,
  resolveApiBaseUrl: resolve,
} = base;

const BLANKS = "  ";
const STAGING_SLASH = "https://staging.example.com/";
const STAGING = "https://staging.example.com";
const LOCALHOST = "http://localhost:1337";
const LOOPBACK_V4 = "http://127.0.0.1:1337";
const LOOPBACK_V6 = "http://[::1]:1337";
const REMOTE_HTTP = "http://api.example.com:10518";
const NOT_URL = "not a url";
const LOOPBACKS = [LOCALHOST, LOOPBACK_V4, LOOPBACK_V6];

const SUITE = "api base url";
const T_PRIMARY = "uses the primary api when no override is set";
const T_HTTPS = "accepts an https override and trims trailing slashes";
const T_LOOPBACK = "accepts plain http only to loopback";
const T_REFUSE = "refuses plain http to a remote host and malformed urls";

describe(SUITE, () => {
  it(T_PRIMARY, () => {
    expect(resolve(undefined)).toBe(FALLBACK);
    expect(resolve(BLANKS)).toBe(FALLBACK);
  });

  it(T_HTTPS, () => {
    expect(resolve(STAGING_SLASH)).toBe(STAGING);
  });

  it(T_LOOPBACK, () => {
    for (const url of LOOPBACKS) {
      expect(isSecure(url)).toBe(true);
      expect(resolve(url)).toBe(url);
    }
  });

  it(T_REFUSE, () => {
    expect(resolve(REMOTE_HTTP)).toBe(FALLBACK);
    expect(resolve(NOT_URL)).toBe(FALLBACK);
  });
});

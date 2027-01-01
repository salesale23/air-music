// Global window typing for the Tauri bridge that replaces the Electron preload.
import type { AirElectronApi } from "./tauri/bridge";

declare global {
  interface Window {
    airElectron?: AirElectronApi;
  }
}

export {};

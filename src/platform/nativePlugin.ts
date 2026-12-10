import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeDownloadProgressEvent {
  taskId: string;
  receivedBytes: number;
  totalBytes: number;
  speedBps: number;
  done?: boolean;
  filePath?: string;
  error?: string;
}

export interface NativeAdBlockedEvent {
  url: string;
  domain: string;
  reason: string;
}

export interface R34VNativePlugin {
  getStorageDirs(): Promise<{ downloadsDir: string }>;
  resolveStreamUrl(options: { url: string; referer?: string }): Promise<{ finalUrl: string }>;
  downloadFile(options: {
    taskId: string;
    url: string;
    fileName: string;
    referer?: string;
  }): Promise<{ filePath: string; totalBytes: number }>;
  cancelDownload(options: { taskId: string }): Promise<void>;
  deleteOfflineFile(options: { filePath: string }): Promise<void>;
  openAuthWebView(options: { url: string; adBlockEnabled?: boolean }): Promise<{ completed: boolean; cookies?: string }>;
  getCookies(options: { url: string }): Promise<{ cookies: string }>;
  clearCookies(): Promise<void>;
  openExternal(options: { url: string }): Promise<void>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: NativeDownloadProgressEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'adBlocked',
    listenerFunc: (event: NativeAdBlockedEvent) => void
  ): Promise<PluginListenerHandle>;
}

export const R34VNative = registerPlugin<R34VNativePlugin>('R34VNative');

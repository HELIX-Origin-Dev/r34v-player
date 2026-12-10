package com.helixorigin.r34v.player;

import android.net.Uri;
import android.os.Environment;
import android.webkit.CookieManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "R34VNative")
public class R34VNativePlugin extends Plugin {

    private static final String SITE = "https://rule34video.com/";
    private static final String UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    private static volatile R34VNativePlugin activeInstance;

    private final ExecutorService pool = Executors.newFixedThreadPool(3);
    private final Map<String, AtomicBoolean> cancelFlags = new ConcurrentHashMap<>();

    @Override
    public void load() {
        activeInstance = this;
    }

    public static void emitAdBlocked(String url, String domain, String reason) {
        R34VNativePlugin inst = activeInstance;
        if (inst == null) return;
        JSObject data = new JSObject();
        data.put("url", url);
        data.put("domain", domain);
        data.put("reason", reason);
        inst.notifyListeners("adBlocked", data);
    }

    private File downloadsDir() {
        File base = getContext().getExternalFilesDir(Environment.DIRECTORY_MOVIES);
        if (base == null) base = new File(getContext().getFilesDir(), "Movies");
        File dir = new File(base, "R34V");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private boolean isHttpsRule34OrCdn(String url) {
        try {
            Uri u = Uri.parse(url);
            if (!"https".equalsIgnoreCase(u.getScheme())) return false;
            String h = u.getHost() == null ? "" : u.getHost().toLowerCase();
            return h.equals("rule34video.com") || h.endsWith(".rule34video.com")
                || h.equals("boomio-cdn.com") || h.endsWith(".boomio-cdn.com");
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isOwned(File target) {
        try {
            return target.getCanonicalPath().startsWith(downloadsDir().getCanonicalPath() + File.separator);
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void getStorageDirs(PluginCall call) {
        JSObject res = new JSObject();
        res.put("downloadsDir", downloadsDir().getAbsolutePath());
        call.resolve(res);
    }

    @PluginMethod
    public void resolveStreamUrl(PluginCall call) {
        final String url = call.getString("url");
        final String referer = call.getString("referer", SITE);
        if (url == null || !isHttpsRule34OrCdn(url)) {
            call.reject("Blocked or invalid URL");
            return;
        }
        pool.execute(() -> {
            try {
                String current = url;
                for (int hop = 0; hop < 5; hop++) {
                    HttpURLConnection c = (HttpURLConnection) new URL(current).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setRequestMethod("HEAD");
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(15000);
                    c.setRequestProperty("User-Agent", UA);
                    c.setRequestProperty("Referer", referer);
                    String cookies = CookieManager.getInstance().getCookie(current);
                    if (cookies != null) c.setRequestProperty("Cookie", cookies);
                    int code = c.getResponseCode();
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    if (code >= 300 && code < 400 && loc != null) {
                        String next = new URL(new URL(current), loc).toString();
                        if (!isHttpsRule34OrCdn(next)) break;
                        current = next;
                        continue;
                    }
                    break;
                }
                JSObject res = new JSObject();
                res.put("finalUrl", current);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Resolve failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void downloadFile(PluginCall call) {
        final String taskId = call.getString("taskId");
        final String url = call.getString("url");
        final String rawName = call.getString("fileName", "video.mp4");
        final String referer = call.getString("referer", SITE);
        if (taskId == null || url == null || !isHttpsRule34OrCdn(url)) {
            call.reject("Missing taskId or disallowed download URL");
            return;
        }
        final String fileName = new File(rawName).getName().replaceAll("[\\\\/:*?\"<>|]", "_");
        final AtomicBoolean cancelled = new AtomicBoolean(false);
        cancelFlags.put(taskId, cancelled);

        pool.execute(() -> {
            File dest = new File(downloadsDir(), fileName);
            File part = new File(downloadsDir(), fileName + ".part");
            try {
                String current = url;
                HttpURLConnection conn = null;
                for (int hop = 0; hop < 5; hop++) {
                    conn = (HttpURLConnection) new URL(current).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", UA);
                    conn.setRequestProperty("Referer", referer);
                    String cookies = CookieManager.getInstance().getCookie(current);
                    if (cookies != null) conn.setRequestProperty("Cookie", cookies);
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null) throw new Exception("Redirect without Location");
                        String next = new URL(new URL(current), loc).toString();
                        if (!isHttpsRule34OrCdn(next)) throw new Exception("Redirect to disallowed host");
                        current = next;
                        conn = null;
                        continue;
                    }
                    break;
                }
                if (conn == null || conn.getResponseCode() != 200) {
                    throw new Exception("HTTP " + (conn == null ? "redirect-loop" : conn.getResponseCode()));
                }

                long total = conn.getContentLengthLong();
                long received = 0;
                long lastTick = System.currentTimeMillis();
                long sinceTick = 0;
                try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (cancelled.get()) throw new Exception("cancelled");
                        out.write(buf, 0, n);
                        received += n;
                        sinceTick += n;
                        long now = System.currentTimeMillis();
                        if (now - lastTick >= 500) {
                            JSObject ev = new JSObject();
                            ev.put("taskId", taskId);
                            ev.put("receivedBytes", received);
                            ev.put("totalBytes", total);
                            ev.put("speedBps", (long) (sinceTick / ((now - lastTick) / 1000.0)));
                            notifyListeners("downloadProgress", ev);
                            lastTick = now;
                            sinceTick = 0;
                        }
                    }
                }
                conn.disconnect();
                if (dest.exists()) dest.delete();
                if (!part.renameTo(dest)) throw new Exception("Could not finalize file");

                JSObject done = new JSObject();
                done.put("taskId", taskId);
                done.put("receivedBytes", dest.length());
                done.put("totalBytes", dest.length());
                done.put("speedBps", 0);
                done.put("done", true);
                done.put("filePath", dest.getAbsolutePath());
                notifyListeners("downloadProgress", done);

                JSObject res = new JSObject();
                res.put("filePath", dest.getAbsolutePath());
                res.put("totalBytes", dest.length());
                call.resolve(res);
            } catch (Exception e) {
                part.delete();
                JSObject ev = new JSObject();
                ev.put("taskId", taskId);
                ev.put("receivedBytes", 0);
                ev.put("totalBytes", 0);
                ev.put("speedBps", 0);
                ev.put("error", String.valueOf(e.getMessage()));
                notifyListeners("downloadProgress", ev);
                call.reject(String.valueOf(e.getMessage()));
            } finally {
                cancelFlags.remove(taskId);
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        String taskId = call.getString("taskId");
        AtomicBoolean flag = taskId == null ? null : cancelFlags.get(taskId);
        if (flag != null) flag.set(true);
        call.resolve();
    }

    @PluginMethod
    public void deleteOfflineFile(PluginCall call) {
        String path = call.getString("filePath");
        if (path == null) {
            call.reject("filePath required");
            return;
        }
        File f = new File(path);
        if (!isOwned(f)) {
            call.reject("Path outside app storage");
            return;
        }
        if (f.exists()) f.delete();
        call.resolve();
    }

    @PluginMethod
    public void getCookies(PluginCall call) {
        String url = call.getString("url", SITE);
        String cookies = CookieManager.getInstance().getCookie(url);
        JSObject res = new JSObject();
        res.put("cookies", cookies == null ? "" : cookies);
        call.resolve(res);
    }

    @PluginMethod
    public void clearCookies(PluginCall call) {
        CookieManager cm = CookieManager.getInstance();
        cm.removeAllCookies(null);
        cm.flush();
        call.resolve();
    }

    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("HTTPS URL required");
            return;
        }
        android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_VIEW, Uri.parse(url));
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void openAuthWebView(PluginCall call) {
        boolean adBlock = Boolean.TRUE.equals(call.getBoolean("adBlockEnabled", true));
        String url = call.getString("url", SITE + "login/");
        if (!isHttpsRule34OrCdn(url)) {
            call.reject("Disallowed URL");
            return;
        }
        android.content.Intent intent = new android.content.Intent(getContext(), SafeAuthActivity.class);
        intent.putExtra("url", url);
        intent.putExtra("adBlock", adBlock);
        startActivityForResult(call, intent, "authResult");
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void authResult(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        res.put("completed", result.getResultCode() == android.app.Activity.RESULT_OK);
        call.resolve(res);
    }
}

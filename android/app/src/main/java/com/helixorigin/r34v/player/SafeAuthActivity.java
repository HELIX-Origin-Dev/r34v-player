package com.helixorigin.r34v.player;

import android.app.Activity;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;

/**
 * Ad-blocked modal WebView for sign-in and DDoS-Guard verification.
 * Only rule34video.com navigation is allowed; ad domains are blocked at request level.
 */
public class SafeAuthActivity extends Activity {

    private static final String[] AD_DOMAINS = new String[] {
        "smartfloralab.com", "ku34bh9la09.com", "sadbaguette.com", "trialhd.com", "jads.co",
        "guidepaparazzisurface.com", "rule34gen.com", "googletagmanager.com", "google-analytics.com",
        "exoclick.com", "exosrv.com", "realsrv.com", "trafficjunky.net", "juicyads.com", "tsyndicate.com",
        "propellerads.com", "popads.net", "popcash.net", "adsterra.com", "doubleclick.net",
        "googlesyndication.com", "magsrv.com", "clickadu.com", "hilltopads.net"
    };

    static boolean isAdHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase();
        for (String d : AD_DOMAINS) {
            if (h.equals(d) || h.endsWith("." + d)) return true;
        }
        return false;
    }

    private static boolean isSiteHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase();
        return h.equals("rule34video.com") || h.endsWith(".rule34video.com");
    }

    private WebView webView;
    private boolean adBlock = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        adBlock = getIntent().getBooleanExtra("adBlock", true);
        String url = getIntent().getStringExtra("url");
        if (url == null) url = "https://rule34video.com/login/";

        webView = new WebView(this);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String host = request.getUrl().getHost();
                if (adBlock && isAdHost(host)) {
                    R34VNativePlugin.emitAdBlocked(request.getUrl().toString(), host, "ad-domain");
                    return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                return !("https".equalsIgnoreCase(u.getScheme()) && isSiteHost(u.getHost()));
            }

            @Override
            public void onPageStarted(WebView view, String pageUrl, Bitmap favicon) {
                super.onPageStarted(view, pageUrl, favicon);
            }

            @Override
            public void onPageFinished(WebView view, String pageUrl) {
                super.onPageFinished(view, pageUrl);
                CookieManager.getInstance().flush();
                Uri u = Uri.parse(pageUrl);
                String path = u.getPath() == null ? "" : u.getPath();
                if (isSiteHost(u.getHost()) && !path.startsWith("/login")) {
                    String ck = CookieManager.getInstance().getCookie(pageUrl);
                    if (ck != null && ck.contains("PHPSESSID")) {
                        setResult(Activity.RESULT_OK);
                    }
                }
            }
        });

        webView.loadUrl(url);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            CookieManager.getInstance().flush();
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}

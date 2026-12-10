package com.helixorigin.r34v.player;

import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(R34VNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        Bridge bridge = getBridge();
        if (bridge != null && bridge.getWebView() != null) {
            bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    String host = request.getUrl().getHost();
                    if (SafeAuthActivity.isAdHost(host)) {
                        R34VNativePlugin.emitAdBlocked(request.getUrl().toString(), host, "ad-domain");
                        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            });
        }
    }
}

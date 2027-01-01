package com.nafeatv.android;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;

public class MainActivity extends Activity {
    private WebView webView;
    private PlayerView playerView;
    private ExoPlayer exoPlayer;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean isPlayingNative = false;

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (isPlayingNative && exoPlayer != null) {
                double cur = exoPlayer.getCurrentPosition() / 1000.0;
                long durMs = exoPlayer.getDuration();
                double dur = (durMs > 0) ? (durMs / 1000.0) : 0;
                boolean playing = exoPlayer.isPlaying();
                webView.evaluateJavascript(
                    "window.onNativeTimeUpdate && window.onNativeTimeUpdate(" + cur + "," + dur + "," + playing + ")",
                    null
                );
                handler.postDelayed(this, 500);
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUI();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#071120"));

        playerView = new PlayerView(this);
        playerView.setUseController(false);
        playerView.setBackgroundColor(Color.BLACK);
        playerView.setVisibility(View.GONE);

        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15000)
            .setReadTimeoutMs(15000);

        exoPlayer = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(this).setDataSourceFactory(httpFactory))
            .build();

        exoPlayer.addListener(new Player.Listener() {
            @Override
            public void onPlayerError(PlaybackException error) {
                runOnUiThread(() -> webView.evaluateJavascript(
                    "window.onNativePlayerError && window.onNativePlayerError()", null
                ));
            }
        });
        playerView.setPlayer(exoPlayer);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#071120"));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new NativePlayerBridge(), "AndroidPlayer");
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient());

        root.addView(playerView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);
        webView.loadUrl("file:///android_asset/www/index.html");
        webView.requestFocus();
    }

    private class NativePlayerBridge {
        @JavascriptInterface
        public void play(String url) {
            runOnUiThread(() -> {
                isPlayingNative = true;
                webView.setBackgroundColor(Color.TRANSPARENT);
                playerView.setVisibility(View.VISIBLE);
                exoPlayer.stop();
                exoPlayer.setMediaItem(MediaItem.fromUri(url));
                exoPlayer.prepare();
                exoPlayer.setPlayWhenReady(true);
                handler.removeCallbacks(progressTicker);
                handler.post(progressTicker);
            });
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> {
                isPlayingNative = false;
                handler.removeCallbacks(progressTicker);
                exoPlayer.stop();
                exoPlayer.clearMediaItems();
                playerView.setVisibility(View.GONE);
                webView.setBackgroundColor(Color.parseColor("#071120"));
            });
        }

        @JavascriptInterface
        public void seekTo(double seconds) {
            runOnUiThread(() -> {
                if (exoPlayer != null) exoPlayer.seekTo(Math.max(0, (long) (seconds * 1000)));
            });
        }

        @JavascriptInterface
        public void togglePlayPause() {
            runOnUiThread(() -> {
                if (exoPlayer != null) {
                    if (exoPlayer.isPlaying()) exoPlayer.pause();
                    else exoPlayer.play();
                }
            });
        }
    }

    private void hideSystemUI() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUI();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (exoPlayer != null) exoPlayer.pause();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        handler.removeCallbacks(progressTicker);
        if (exoPlayer != null) exoPlayer.release();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            webView.evaluateJavascript("window.handleAndroidBack ? window.handleAndroidBack() : false", value -> {
                if (!"true".equals(value)) finish();
            });
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_CHANNEL_UP) {
            webView.evaluateJavascript("window.zapChannel && window.zapChannel(1)", null);
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_CHANNEL_DOWN) {
            webView.evaluateJavascript("window.zapChannel && window.zapChannel(-1)", null);
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }
}

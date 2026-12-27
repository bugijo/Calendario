package br.com.mestrerpg.teste;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * O jogo da pasta web/ numa tela só. Os arquivos saem de dentro do APK, num endereço https inventado:
 * assim fetch, módulos e canvas funcionam como num site, e nada sai para a internet.
 */
public class MainActivity extends Activity {
  private static final String CASA = "jogo.mestrerpg.invalid";
  private static final Map<String, String> TIPOS = new HashMap<>();

  static {
    TIPOS.put("html", "text/html");
    TIPOS.put("js", "text/javascript");
    TIPOS.put("css", "text/css");
    TIPOS.put("json", "application/json");
    TIPOS.put("webp", "image/webp");
    TIPOS.put("png", "image/png");
    TIPOS.put("jpg", "image/jpeg");
    TIPOS.put("svg", "image/svg+xml");
  }

  private WebView tela;

  @Override
  protected void onCreate(Bundle salvo) {
    super.onCreate(salvo);
    WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);
    tela = new WebView(this);
    tela.setBackgroundColor(0xff15181e);
    WebSettings s = tela.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    tela.setWebChromeClient(new WebChromeClient()); // caixas de confirmação
    tela.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest pedido) {
        return abrir(pedido.getUrl());
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest pedido) {
        return !CASA.equals(pedido.getUrl().getHost());
      }
    });
    setContentView(tela);
    tela.loadUrl("https://" + CASA + "/index.html");
  }

  private WebResourceResponse abrir(android.net.Uri url) {
    if ("https".equals(url.getScheme()) && CASA.equals(url.getHost())) {
      String caminho = url.getPath();
      if (caminho.endsWith("/")) caminho += "index.html";
      caminho = caminho.startsWith("/arte/") ? caminho.substring(1) : "web" + caminho;
      String tipo = TIPOS.get(caminho.substring(caminho.lastIndexOf('.') + 1));
      boolean texto = tipo != null && !tipo.startsWith("image/");
      try {
        return new WebResourceResponse(tipo, texto ? "utf-8" : null, getAssets().open(caminho));
      } catch (IOException e) {
        android.util.Log.w("MestreRPG", "Arquivo não está no APK: " + caminho);
      }
    }
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
  }

  /** Voltar fecha a janela aberta (mapa, guarda-roupa); sem janela, minimiza sem perder nada. */
  @Override
  public void onBackPressed() {
    tela.evaluateJavascript("(() => { const d = document.querySelector('dialog[open]'); d?.close(); return !!d; })()", (fechou) -> {
      if ("true".equals(fechou)) return;
      if (tela.canGoBack()) tela.goBack(); // estava na Biblioteca
      else moveTaskToBack(true);
    });
  }

  @Override
  protected void onPause() {
    super.onPause();
    tela.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    tela.onResume();
  }

  @Override
  protected void onDestroy() {
    tela.destroy();
    super.onDestroy();
  }
}

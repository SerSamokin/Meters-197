package ru.samokhin.meters;

import android.app.Activity;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;
    private static final int REQ_FILE = 1001;
    private static final String AUTOBACKUP = "schetchiki-autobackup.json";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);

        web.setWebViewClient(new WebViewClient());

        /* без этого <input type="file"> из JS не открывает выбор файла */
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb,
                                             FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(i, "Файл бэкапа"), REQ_FILE);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        /* мост: запись бэкапа в «Загрузки» и чтение авто-копии */
        web.addJavascriptInterface(new Bridge(), "AndroidSave");

        web.setBackgroundColor(0xFF171210);
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null && data.getData() != null) {
                out = new Uri[]{data.getData()};
            }
            if (filePathCallback != null) filePathCallback.onReceiveValue(out);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public boolean onKeyDown(int code, KeyEvent event) {
        if (code == KeyEvent.KEYCODE_BACK && web != null) {
            if (web.canGoBack()) { web.goBack(); return true; }
            // на главном экране приложения — сворачиваем, а не выходим
            moveTaskToBack(true);
            return true;
        }
        return super.onKeyDown(code, event);
    }

    /** файлы бэкапа в «Загрузках» */
    public class Bridge {
        @JavascriptInterface
        public boolean save(String name, String text) {
            try {
                byte[] bytes = text.getBytes("UTF-8");
                boolean csv = name.toLowerCase().endsWith(".csv");
                String mime = csv ? "text/csv" : "application/json";

                if (Build.VERSION.SDK_INT >= 29) {
                    deleteByName(name); // перезапись того же имени, без «(1)»
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return false;
                    OutputStream os = getContentResolver().openOutputStream(uri);
                    if (os == null) return false;
                    os.write(bytes);
                    os.close();
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    FileOutputStream fos = new FileOutputStream(new File(dir, name), false);
                    fos.write(bytes);
                    fos.close();
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** последняя авто-копия данных; пустая строка, если её нет */
        @JavascriptInterface
        public String loadAutobackup() {
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    Cursor c = getContentResolver().query(collection,
                            new String[]{MediaStore.MediaColumns._ID},
                            MediaStore.MediaColumns.DISPLAY_NAME + "=?",
                            new String[]{AUTOBACKUP}, null);
                    if (c == null) return "";
                    try {
                        if (!c.moveToFirst()) return "";
                        Uri uri = ContentUris.withAppendedId(collection, c.getLong(0));
                        InputStream is = getContentResolver().openInputStream(uri);
                        if (is == null) return "";
                        String text = readAll(is);
                        is.close();
                        return text;
                    } finally {
                        c.close();
                    }
                } else {
                    File f = new File(Environment.getExternalStoragePublicDirectory(
                            Environment.DIRECTORY_DOWNLOADS), AUTOBACKUP);
                    if (!f.exists()) return "";
                    FileInputStream fis = new FileInputStream(f);
                    String text = readAll(fis);
                    fis.close();
                    return text;
                }
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean hasAutobackup() {
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    Cursor c = getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                            new String[]{MediaStore.MediaColumns._ID},
                            MediaStore.MediaColumns.DISPLAY_NAME + "=?",
                            new String[]{AUTOBACKUP}, null);
                    boolean ok = c != null && c.moveToFirst();
                    if (c != null) c.close();
                    return ok;
                }
                return new File(Environment.getExternalStoragePublicDirectory(
                        Environment.DIRECTORY_DOWNLOADS), AUTOBACKUP).exists();
            } catch (Exception e) {
                return false;
            }
        }
    }

    private void deleteByName(String name) {
        try {
            Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
            Cursor c = getContentResolver().query(collection,
                    new String[]{MediaStore.MediaColumns._ID},
                    MediaStore.MediaColumns.DISPLAY_NAME + "=?",
                    new String[]{name}, null);
            if (c == null) return;
            while (c.moveToNext()) {
                getContentResolver().delete(
                        ContentUris.withAppendedId(collection, c.getLong(0)), null, null);
            }
            c.close();
        } catch (Exception ignored) {
        }
    }

    private static String readAll(InputStream is) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int r;
        while ((r = is.read(buf)) > 0) bo.write(buf, 0, r);
        return bo.toString("UTF-8");
    }
}

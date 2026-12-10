package ru.samokhin.meters;

import android.app.Activity;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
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

import com.google.android.gms.tasks.OnFailureListener;
import com.google.android.gms.tasks.OnSuccessListener;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONObject;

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
    private static final int REQ_CAMERA = 1002;
    private static final String AUTOBACKUP = "schetchiki-autobackup.json";

    /* временный снимок для распознавания показаний */
    private Uri cameraUri;
    /* ML Kit распознаватель текста (офлайн, модель зашита в APK) */
    private TextRecognizer recognizer;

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

                /* <input capture="environment"> — съёмка табло счётчика:
                   открываем системную камеру, результат распознаём сами (мост AndroidOcr) */
                try {
                    if (params.isCaptureEnabled()) {
                        return startCameraCapture();
                    }
                } catch (Exception ignored) {
                }

                /* обычный выбор файла (бэкап JSON) — прежнее поведение */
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
        /* мост: офлайн-распознавание текста с фото */
        web.addJavascriptInterface(new OcrBridge(), "AndroidOcr");

        /* ML Kit: модель распознавания зашита в APK, интернет не нужен */
        try {
            recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        } catch (Exception e) {
            recognizer = null;
        }

        web.setBackgroundColor(0xFF171210);
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    /** запускает системную камеру, фото пишется в content:// через MediaStore */
    private boolean startCameraCapture() {
        try {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.Images.Media.DISPLAY_NAME,
                    "schetchiki_" + System.currentTimeMillis() + ".jpg");
            cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            if (Build.VERSION.SDK_INT >= 29) {
                cv.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES);
            }
            cameraUri = getContentResolver().insert(
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
            if (cameraUri == null) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = null;
                return false;
            }
            Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            cam.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
            cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(cam, REQ_CAMERA);
            return true;
        } catch (Exception e) {
            if (filePathCallback != null) filePathCallback.onReceiveValue(null);
            filePathCallback = null;
            return false;
        }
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
        if (req == REQ_CAMERA) {
            /* JS-инпуту файл не отдаём — результат уходит в JS через мост onText */
            if (filePathCallback != null) filePathCallback.onReceiveValue(null);
            filePathCallback = null;
            if (res == RESULT_OK && cameraUri != null) {
                runOcr(cameraUri);
            }
            /* отмена съёмки — просто закрываем, ничего не распознаём */
            return;
        }
        super.onActivityResult(req, res, data);
    }

    /** декодирует снимок и прогоняет через ML Kit, текст уходит в JS */
    private void runOcr(final Uri uri) {
        if (recognizer == null) {
            deliverOcrText("");
            return;
        }
        try {
            Bitmap bmp = decodeSampled(uri, 2048);
            if (bmp == null) {
                deliverOcrText("");
                return;
            }
            bmp = rotateByExif(bmp, uri);
            InputImage image = InputImage.fromBitmap(bmp, 0);
            recognizer.process(image)
                    .addOnSuccessListener(new OnSuccessListener<Text>() {
                        @Override
                        public void onSuccess(Text result) {
                            String all = (result != null) ? result.getText() : "";
                            deliverOcrText(all);
                        }
                    })
                    .addOnFailureListener(new OnFailureListener() {
                        @Override
                        public void onFailure(Exception e) {
                            deliverOcrText("");
                        }
                    });
        } catch (Exception e) {
            deliverOcrText("");
        }
    }

    /** читает битмап с уменьшением, чтобы не ловить OOM на больших фото */
    private Bitmap decodeSampled(Uri uri, int maxDim) {
        try {
            InputStream is = getContentResolver().openInputStream(uri);
            if (is == null) return null;
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeStream(is, null, o);
            is.close();

            int sample = 1;
            while ((o.outWidth / sample) > maxDim || (o.outHeight / sample) > maxDim) {
                sample *= 2;
            }
            BitmapFactory.Options o2 = new BitmapFactory.Options();
            o2.inSampleSize = Math.max(1, sample);

            InputStream is2 = getContentResolver().openInputStream(uri);
            if (is2 == null) return null;
            Bitmap b = BitmapFactory.decodeStream(is2, null, o2);
            is2.close();
            return b;
        } catch (Exception e) {
            return null;
        }
    }

    /** доворачивает фото по EXIF, иначе ML Kit может прочитать табло боком */
    private Bitmap rotateByExif(Bitmap bmp, Uri uri) {
        try {
            InputStream is = getContentResolver().openInputStream(uri);
            if (is == null) return bmp;
            ExifInterface exif = new ExifInterface(is);
            is.close();
            int ori = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL);
            int angle;
            switch (ori) {
                case ExifInterface.ORIENTATION_ROTATE_90: angle = 90; break;
                case ExifInterface.ORIENTATION_ROTATE_180: angle = 180; break;
                case ExifInterface.ORIENTATION_ROTATE_270: angle = 270; break;
                default: return bmp;
            }
            Matrix m = new Matrix();
            m.postRotate(angle);
            Bitmap r = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
            if (r != bmp) bmp.recycle();
            return r;
        } catch (Exception e) {
            return bmp;
        }
    }

    /** отдаёт распознанный текст в JS: window.__onOcrText(text) */
    private void deliverOcrText(final String text) {
        try {
            web.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        web.evaluateJavascript(
                                "window.__onOcrText && window.__onOcrText("
                                        + JSONObject.quote(text) + ");", null);
                    } catch (Exception ignored) {
                    }
                }
            });
        } catch (Exception ignored) {
        }
    }

    /** мост для JS: есть ли на устройстве офлайн-распознавание */
    public class OcrBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            return recognizer != null;
        }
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

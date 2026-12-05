package com.example.amazighcalendar;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import java.io.OutputStream;

/** جسر يستقبل الملفات من الصفحة ويحفظها في مجلد التنزيلات. */
public class AndroidBridge {

    private final Context context;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    public AndroidBridge(Context context) {
        this.context = context.getApplicationContext();
    }

    @JavascriptInterface
    public void saveFile(String fileName, String mimeType, String base64Data) {
        try {
            byte[] data = Base64.decode(base64Data, Base64.DEFAULT);
            String mime = mimeType == null ? "application/octet-stream" : mimeType.split(";")[0].trim();

            ContentResolver resolver = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            values.put(MediaStore.Downloads.MIME_TYPE, mime);
            values.put(MediaStore.Downloads.IS_PENDING, 1);

            Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                showToast(null);
                return;
            }

            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) {
                    showToast(null);
                    return;
                }
                out.write(data);
            }

            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, done, null, null);

            showToast(fileName);
        } catch (Exception e) {
            showToast(null);
        }
    }

    private void showToast(String savedName) {
        mainHandler.post(() -> {
            String msg = savedName == null
                    ? context.getString(R.string.save_failed)
                    : context.getString(R.string.saved_fmt, savedName);
            Toast.makeText(context, msg, Toast.LENGTH_LONG).show();
        });
    }
}

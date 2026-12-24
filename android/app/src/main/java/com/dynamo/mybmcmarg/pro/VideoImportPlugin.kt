package com.dynamo.mybmcmarg.pro

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.IntentCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentLinkedQueue

@CapacitorPlugin(name = "VideoImport")
class VideoImportPlugin : Plugin() {

    companion object {
        private data class PendingSharedItem(
            val mimeType: String,
            val base64Data: String,
            val name: String
        )

        private val pendingQueue = ConcurrentLinkedQueue<PendingSharedItem>()

        fun enqueueSharedIntent(context: Context, intent: Intent?) {
            val action = intent?.action ?: return
            if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return
            val uris = mutableListOf<Uri>()
            if (action == Intent.ACTION_SEND) {
                IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.let { uris.add(it) }
            } else {
                IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.let { uris.addAll(it) }
            }
            for (uri in uris.take(5)) {
                try {
                    val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                    val baseName = queryDisplayName(context, uri)
                    if (mime.startsWith("video/")) {
                        val retriever = MediaMetadataRetriever()
                        try {
                            retriever.setDataSource(context, uri)
                            val durMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 5000L
                            val maxFrames = 4
                            val step = maxOf(2000L, durMs / maxFrames)
                            var tMs = 500L
                            var count = 0
                            while (tMs < durMs && count < maxFrames) {
                                val bmp = retriever.getFrameAtTime(tMs * 1000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                                if (bmp != null) {
                                    val scaled = scaleBitmapMax(bmp, 1280)
                                    val out = ByteArrayOutputStream()
                                    scaled.compress(Bitmap.CompressFormat.JPEG, 84, out)
                                    if (scaled !== bmp) scaled.recycle()
                                    bmp.recycle()
                                    pendingQueue.add(
                                        PendingSharedItem(
                                            mimeType = "image/jpeg",
                                            base64Data = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP),
                                            name = "${baseName}_f${count + 1}.jpg"
                                        )
                                    )
                                    count++
                                }
                                tMs += step
                            }
                        } finally {
                            try {
                                retriever.release()
                            } catch (_: Exception) {
                            }
                        }
                        continue
                    }
                    if (!mime.startsWith("image/")) continue
                    val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: continue
                    if (bytes.size > 12_000_000) continue
                    pendingQueue.add(
                        PendingSharedItem(
                            mimeType = mime,
                            base64Data = Base64.encodeToString(bytes, Base64.NO_WRAP),
                            name = baseName
                        )
                    )
                } catch (_: Exception) {
                }
            }
        }

        private fun queryDisplayName(context: Context, uri: Uri): String {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) return c.getString(0) ?: "shared_media"
            }
            return "shared_media"
        }

        private fun scaleBitmapMax(src: Bitmap, maxDim: Int): Bitmap {
            val longest = maxOf(src.width, src.height)
            if (longest <= maxDim) return src
            val ratio = maxDim.toFloat() / longest.toFloat()
            return Bitmap.createScaledBitmap(
                src,
                maxOf(1, (src.width * ratio).toInt()),
                maxOf(1, (src.height * ratio).toInt()),
                true
            )
        }
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @PluginMethod
    fun consumePendingSharedMedia(call: PluginCall) {
        val arr = JSArray()
        while (true) {
            val item = pendingQueue.poll() ?: break
            arr.put(
                JSObject()
                    .put("mimeType", item.mimeType)
                    .put("base64Data", item.base64Data)
                    .put("name", item.name)
            )
        }
        call.resolve(JSObject().put("items", arr))
    }

    @PluginMethod
    fun pickAndSampleVideo(call: PluginCall) {
        val picker = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "video/*"
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivityForResult(call, picker, "onVideoPicked")
    }

    @ActivityCallback
    private fun onVideoPicked(call: PluginCall, result: ActivityResult) {
        if (result.resultCode != Activity.RESULT_OK || result.data?.data == null) {
            call.resolve(JSObject().put("frames", JSArray()).put("videoName", ""))
            return
        }
        val uri = result.data!!.data!!
        val maxFrames = (call.getInt("maxFrames", 6) ?: 6).coerceIn(1, 12)
        val intervalMs = (call.getInt("intervalMs", 2500) ?: 2500).toLong()

        scope.launch {
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(context, uri)
                val durMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 5000L
                val step = maxOf(intervalMs, durMs / maxFrames)
                val frames = JSArray()
                var tMs = 500L
                var count = 0
                while (tMs < durMs && count < maxFrames) {
                    val bmp = retriever.getFrameAtTime(tMs * 1000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    if (bmp != null) {
                        val scaled = scaleBitmapMax(bmp, 1280)
                        val out = ByteArrayOutputStream()
                        scaled.compress(Bitmap.CompressFormat.JPEG, 84, out)
                        if (scaled !== bmp) scaled.recycle()
                        bmp.recycle()
                        frames.put(
                            JSObject()
                                .put("base64Jpeg", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
                                .put("timestampMs", tMs)
                        )
                        count++
                    }
                    tMs += step
                }
                call.resolve(
                    JSObject()
                        .put("frames", frames)
                        .put("videoName", queryDisplayName(context, uri))
                )
            } catch (e: Exception) {
                call.reject("Video extraction failed: ${e.message}")
            } finally {
                retriever.release()
            }
        }
    }
}

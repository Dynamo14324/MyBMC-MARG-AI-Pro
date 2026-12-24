package com.dynamo.mybmcmarg.pro

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

@CapacitorPlugin(name = "CivicDispatch")
class CivicDispatchPlugin : Plugin() {

    @PluginMethod
    fun getSystemInsets(call: PluginCall) {
        activity.runOnUiThread {
            val density = activity.resources.displayMetrics.density
            val rootInsets = ViewCompat.getRootWindowInsets(activity.window.decorView)
            val bars = rootInsets?.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val topDp = if (bars != null) Math.round(bars.top / density) else 28
            val bottomDp = if (bars != null) Math.round(bars.bottom / density) else 16
            call.resolve(JSObject().put("topPx", topDp).put("bottomPx", bottomDp))
        }
    }

    @PluginMethod
    fun sendEmailWithAttachment(call: PluginCall) {
        val to = call.getString("to") ?: ""
        val subject = call.getString("subject") ?: "Civic Grievance"
        val body = call.getString("body") ?: ""
        val imageB64 = call.getString("imageBase64")
        val fileName = call.getString("fileName") ?: "evidence.jpg"

        val intent = if (!imageB64.isNullOrBlank()) {
            val uri = writeCacheFileUri(Base64.decode(imageB64, Base64.DEFAULT), fileName)
            Intent(Intent.ACTION_SEND).apply {
                type = "image/jpeg"
                putExtra(Intent.EXTRA_EMAIL, arrayOf(to))
                putExtra(Intent.EXTRA_SUBJECT, subject)
                putExtra(Intent.EXTRA_TEXT, body)
                putExtra(Intent.EXTRA_STREAM, uri)
                clipData = ClipData.newRawUri("Evidence", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        } else {
            Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$to")).apply {
                putExtra(Intent.EXTRA_SUBJECT, subject)
                putExtra(Intent.EXTRA_TEXT, body)
            }
        }

        val chooser = Intent.createChooser(intent, "Send Civic Complaint Email").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(chooser)
        call.resolve(JSObject().put("launched", true))
    }

    @PluginMethod
    fun shareToAppWithImage(call: PluginCall) {
        val targetPkg = call.getString("targetPackage")
        val phoneNumber = call.getString("phoneNumber")
        val text = call.getString("text") ?: ""
        val imageB64 = call.getString("imageBase64")
        val fileName = call.getString("fileName") ?: "evidence.jpg"

        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("MyBMC MARG Complaint", text))

        if (!imageB64.isNullOrBlank()) {
            val uri = writeCacheFileUri(Base64.decode(imageB64, Base64.DEFAULT), fileName)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "image/jpeg"
                putExtra(Intent.EXTRA_TEXT, text)
                putExtra(Intent.EXTRA_STREAM, uri)
                clipData = ClipData.newRawUri("Evidence", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                if (!targetPkg.isNullOrBlank() && isPackageInstalled(targetPkg)) {
                    setPackage(targetPkg)
                    if (targetPkg.startsWith("com.whatsapp") && !phoneNumber.isNullOrBlank()) {
                        putExtra("jid", "$phoneNumber@s.whatsapp.net")
                    }
                }
            }
            val chooser = if (intent.`package` != null) intent else Intent.createChooser(intent, "Share Civic Evidence")
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(chooser)
        } else if (!phoneNumber.isNullOrBlank()) {
            val waIntent = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("https://wa.me/$phoneNumber?text=${Uri.encode(text)}")
            ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
            context.startActivity(waIntent)
        }

        call.resolve(JSObject().put("launched", true).put("copiedToClipboard", true))
    }

    @PluginMethod
    fun saveAndShareZip(call: PluginCall) {
        val zipB64 = call.getString("zipBase64") ?: run {
            call.reject("Missing zipBase64")
            return
        }
        val fileName = call.getString("fileName") ?: "MyBMC_Evidence.zip"
        val title = call.getString("title") ?: "Share Evidence ZIP"

        val bytes = Base64.decode(zipB64, Base64.DEFAULT)
        val uri = writeCacheFileUri(bytes, fileName)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "application/zip"
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = ClipData.newRawUri(fileName, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(intent, title).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(chooser)
        call.resolve(JSObject().put("savedPath", uri.toString()))
    }

    private fun writeCacheFileUri(bytes: ByteArray, fileName: String): Uri {
        val dir = File(context.cacheDir, "evidence").apply { mkdirs() }
        val cutoffMs = System.currentTimeMillis() - 86_400_000L
        dir.listFiles()?.forEach { f ->
            if (f.isFile && f.lastModified() < cutoffMs) {
                f.delete()
            }
        }
        val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val file = File(dir, safeName)
        file.writeBytes(bytes)
        return FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    }

    private fun isPackageInstalled(pkg: String): Boolean {
        return try {
            context.packageManager.getPackageInfo(pkg, 0)
            true
        } catch (_: Exception) {
            false
        }
    }
}

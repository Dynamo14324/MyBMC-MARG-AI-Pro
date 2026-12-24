package com.dynamo.mybmcmarg.pro

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File

@CapacitorPlugin(
    name = "DriveMode",
    permissions = [
        Permission(strings = [Manifest.permission.CAMERA], alias = "camera"),
        Permission(
            strings = [Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION],
            alias = "location"
        ),
        Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications")
    ]
)
class DriveModePlugin : Plugin() {

    @PluginMethod
    fun startDriveMode(call: PluginCall) {
        val camOk = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        val locOk = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!camOk || !locOk) {
            requestAllPermissions(call, "onDrivePermissionsResult")
            return
        }
        val notifOk = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!notifOk) {
            requestPermissionForAlias("notifications", call, "onDrivePermissionsResult")
            return
        }
        launchService(call)
    }

    @PermissionCallback
    private fun onDrivePermissionsResult(call: PluginCall) {
        val camOk = getPermissionState("camera") == PermissionState.GRANTED
        val locOk = getPermissionState("location") == PermissionState.GRANTED
        if (!camOk || !locOk) {
            call.reject("Camera & Fine Location permissions are required for Drive Mode.")
            return
        }
        launchService(call)
    }

    private fun launchService(call: PluginCall) {
        val spacing = call.getDouble("spacingMeters", 6.0) ?: 6.0
        val imuEnabled = call.getBoolean("imuTriggerEnabled", true) ?: true
        val imuThreshold = call.getDouble("imuThresholdG", 1.55) ?: 1.55

        val intent = Intent(context, DriveModeService::class.java).apply {
            action = DriveModeService.ACTION_START
            putExtra(DriveModeService.EXTRA_SPACING_M, spacing)
            putExtra(DriveModeService.EXTRA_IMU_ENABLED, imuEnabled)
            putExtra(DriveModeService.EXTRA_IMU_THRESHOLD_G, imuThreshold)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent)
        } else {
            context.startService(intent)
        }
        call.resolve(statusJson())
    }

    @PluginMethod
    fun stopDriveMode(call: PluginCall) {
        val intent = Intent(context, DriveModeService::class.java).apply {
            action = DriveModeService.ACTION_STOP
        }
        context.startService(intent)
        call.resolve(statusJson().put("running", false))
    }

    @PluginMethod
    fun pauseDriveMode(call: PluginCall) {
        call.resolve(statusJson())
    }

    @PluginMethod
    fun resumeDriveMode(call: PluginCall) {
        call.resolve(statusJson())
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        call.resolve(statusJson())
    }

    @PluginMethod
    fun drainCapturedFrames(call: PluginCall) {
        val arr = JSArray()
        while (true) {
            val frame = DriveModeService.frameQueue.poll() ?: break
            val file = File(frame.filePath)
            if (!file.exists()) continue
            val b64 = Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
            file.delete()
            arr.put(
                JSObject()
                    .put("id", frame.id)
                    .put("filePath", frame.filePath)
                    .put("base64Jpeg", b64)
                    .put("lat", frame.lat)
                    .put("lon", frame.lon)
                    .put("accuracyM", frame.accuracyM)
                    .put("speedMs", frame.speedMs)
                    .put("headingDeg", frame.headingDeg)
                    .put("capturedAtMs", frame.capturedAtMs)
                    .apply {
                        frame.imuPeakG?.let { put("imuPeakG", it) }
                    }
            )
        }
        call.resolve(JSObject().put("frames", arr))
    }

    private fun statusJson(): JSObject = JSObject()
        .put("running", DriveModeService.running)
        .put("paused", false)
        .put("sessionId", DriveModeService.sessionId)
        .put("capturedCount", DriveModeService.capturedCount.get())
        .put("analyzedCount", 0)
        .put("detectedCount", DriveModeService.frameQueue.size)
        .put("skippedQualityCount", DriveModeService.skippedQualityCount.get())
        .apply {
            DriveModeService.lastLat?.let { put("lastLat", it) }
            DriveModeService.lastLon?.let { put("lastLon", it) }
            put("lastSpeedMs", DriveModeService.lastSpeedMs)
            DriveModeService.lastError?.let { put("lastError", it) }
        }
}

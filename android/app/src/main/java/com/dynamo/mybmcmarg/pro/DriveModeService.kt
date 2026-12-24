package com.dynamo.mybmcmarg.pro

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.YuvImage
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.os.Build
import android.os.Looper
import android.os.PowerManager
import android.util.Base64
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sqrt

data class CapturedDriveFrame(
    val id: String,
    val filePath: String,
    val lat: Double,
    val lon: Double,
    val accuracyM: Float,
    val speedMs: Float,
    val headingDeg: Float,
    val capturedAtMs: Long,
    val imuPeakG: Double? = null
)

class DriveModeService : LifecycleService(), SensorEventListener {

    companion object {
        const val CHANNEL_ID = "mybmc_drive_mode"
        const val NOTIF_ID = 4101
        const val ACTION_START = "com.dynamo.mybmcmarg.pro.DRIVE_START"
        const val ACTION_STOP = "com.dynamo.mybmcmarg.pro.DRIVE_STOP"
        const val EXTRA_SPACING_M = "spacing_m"
        const val EXTRA_IMU_ENABLED = "imu_enabled"
        const val EXTRA_IMU_THRESHOLD_G = "imu_threshold_g"

        @Volatile
        var running: Boolean = false
        @Volatile
        var sessionId: String? = null
        val capturedCount = AtomicInteger(0)
        val skippedQualityCount = AtomicInteger(0)
        @Volatile
        var lastLat: Double? = null
        @Volatile
        var lastLon: Double? = null
        @Volatile
        var lastSpeedMs: Float = 0f
        @Volatile
        var lastError: String? = null

        val frameQueue = ConcurrentLinkedQueue<CapturedDriveFrame>()
    }

    private var spacingMeters = 6.0
    private var imuEnabled = true
    private var imuThresholdG = 1.55
    private var lastCaptureLocation: Location? = null
    private var latestLocation: Location? = null
    private var lastCaptureTimeMs = 0L
    private val imuTriggeredPending = AtomicBoolean(false)
    @Volatile
    private var pendingImuPeakG: Double? = null

    private lateinit var fusedLocation: FusedLocationProviderClient
    private var locationCallback: LocationCallback? = null
    private var sensorManager: SensorManager? = null
    private var cameraProvider: ProcessCameraProvider? = null
    private val analysisExecutor = Executors.newSingleThreadExecutor()
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onCreate() {
        super.onCreate()
        fusedLocation = LocationServices.getFusedLocationProviderClient(this)
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        createChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        when (intent?.action) {
            ACTION_START -> {
                spacingMeters = intent.getDoubleExtra(EXTRA_SPACING_M, 6.0)
                imuEnabled = intent.getBooleanExtra(EXTRA_IMU_ENABLED, true)
                imuThresholdG = intent.getDoubleExtra(EXTRA_IMU_THRESHOLD_G, 1.55)
                startSession()
            }
            ACTION_STOP -> stopSession()
        }
        return START_NOT_STICKY
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            val ch = NotificationChannel(
                CHANNEL_ID,
                "MyBMC MARG Drive Mode",
                NotificationManager.IMPORTANCE_LOW
            )
            nm.createNotificationChannel(ch)
        }
    }

    private fun buildNotification(text: String): Notification {
        val stopIntent = Intent(this, DriveModeService::class.java).apply { action = ACTION_STOP }
        val stopPi = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val openIntent = Intent(this, MainActivity::class.java)
        val openPi = PendingIntent.getActivity(
            this,
            2,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("MyBMC MARG AI Pro · Drive Mode")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_menu_camera)
            .setOngoing(true)
            .setContentIntent(openPi)
            .addAction(android.R.drawable.ic_media_pause, "Stop", stopPi)
            .build()
    }

    @SuppressLint("MissingPermission")
    private fun startSession() {
        if (running) return
        if (frameQueue.isEmpty()) {
            java.io.File(cacheDir, "drive_frames").listFiles()?.forEach { it.delete() }
        }
        running = true
        sessionId = "drv-${System.currentTimeMillis()}"
        capturedCount.set(0)
        skippedQualityCount.set(0)
        lastError = null
        lastImuTriggerMs = 0L
        imuTriggeredPending.set(false)

        val notif = buildNotification("Monitoring road every ${spacingMeters.toInt()}m + IMU bumps")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIF_ID,
                notif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA or ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            )
        } else {
            startForeground(NOTIF_ID, notif)
        }

        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MyBMCMargAI::DriveMode").apply {
            acquire(2 * 60 * 60 * 1000L)
        }

        startLocationUpdates()
        if (imuEnabled) startImuListener()
        startCameraAnalysis()
    }

    @SuppressLint("MissingPermission")
    private fun startLocationUpdates() {
        val req = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1000L)
            .setMinUpdateIntervalMillis(500L)
            .build()
        val cb = object : LocationCallback() {
            override fun onLocationResult(res: LocationResult) {
                val loc = res.lastLocation ?: return
                latestLocation = loc
                lastLat = loc.latitude
                lastLon = loc.longitude
                lastSpeedMs = loc.speed
            }
        }
        locationCallback = cb
        fusedLocation.requestLocationUpdates(req, cb, Looper.getMainLooper())
    }

    private fun startImuListener() {
        val acc = sensorManager?.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION) ?: return
        sensorManager?.registerListener(this, acc, SensorManager.SENSOR_DELAY_GAME)
    }

    @Volatile
    private var lastImuTriggerMs = 0L

    override fun onSensorChanged(event: SensorEvent?) {
        if (!running || event?.sensor?.type != Sensor.TYPE_LINEAR_ACCELERATION) return
        val ax = event.values[0]
        val ay = event.values[1]
        val az = event.values[2]
        val magG = sqrt((ax * ax + ay * ay + az * az).toDouble()) / 9.81
        val verticalG = abs(az) / 9.81
        val peak = max(magG, verticalG)
        if (peak >= imuThresholdG) {
            val now = System.currentTimeMillis()
            val loc = latestLocation
            val movingOrUnknown = loc == null || !loc.hasSpeed() || loc.speed >= 0.8f
            if (movingOrUnknown && now - lastImuTriggerMs >= 2500L) {
                lastImuTriggerMs = now
                pendingImuPeakG = peak
                imuTriggeredPending.set(true)
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun startCameraAnalysis() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            try {
                val provider = future.get()
                cameraProvider = provider
                val analysis = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                analysis.setAnalyzer(analysisExecutor) { image ->
                    processFrame(image)
                }
                provider.unbindAll()
                provider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, analysis)
            } catch (e: Exception) {
                lastError = e.message ?: "CameraX init failed"
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun processFrame(image: ImageProxy) {
        try {
            if (!running) return
            val now = System.currentTimeMillis()
            val loc = latestLocation ?: return
            if (now - loc.time > 15_000L || (loc.hasAccuracy() && loc.accuracy > 50f)) return
            val imuHit = imuTriggeredPending.getAndSet(false)
            val prevLoc = lastCaptureLocation

            val distM = prevLoc?.distanceTo(loc)?.toDouble() ?: Double.MAX_VALUE
            val movingEnough = loc.speed >= 1.0f && distM >= spacingMeters
            val timeElapsedOk = now - lastCaptureTimeMs >= 900L

            if (!imuHit && (!movingEnough || !timeElapsedOk)) return
            if (frameQueue.size >= 30) {
                val evicted = frameQueue.poll()
                evicted?.let { java.io.File(it.filePath).delete() }
            }

            val jpegBytes = imageProxyToBoundedJpeg(image) ?: return
            if (jpegBytes.size < 12_000) {
                skippedQualityCount.incrementAndGet()
                return
            }

            val dir = File(cacheDir, "drive_frames").apply { mkdirs() }
            val id = UUID.randomUUID().toString().take(8)
            val file = File(dir, "drv_$id.jpg")
            file.writeBytes(jpegBytes)

            val peakG = if (imuHit) pendingImuPeakG else null
            pendingImuPeakG = null

            frameQueue.add(
                CapturedDriveFrame(
                    id = id,
                    filePath = file.absolutePath,
                    lat = loc.latitude,
                    lon = loc.longitude,
                    accuracyM = loc.accuracy,
                    speedMs = loc.speed,
                    headingDeg = loc.bearing,
                    capturedAtMs = now,
                    imuPeakG = peakG
                )
            )
            lastCaptureLocation = loc
            lastCaptureTimeMs = now
            val count = capturedCount.incrementAndGet()
            val nm = getSystemService(NotificationManager::class.java)
            nm.notify(NOTIF_ID, buildNotification("Captured $count road frame(s) · ${loc.speed.toInt()} m/s"))
        } finally {
            image.close()
        }
    }

    private fun imageProxyToBoundedJpeg(image: ImageProxy): ByteArray? {
        val yBuffer = image.planes[0].buffer
        val uBuffer = image.planes[1].buffer
        val vBuffer = image.planes[2].buffer
        val ySize = yBuffer.remaining()
        val uSize = uBuffer.remaining()
        val vSize = vBuffer.remaining()
        val nv21 = ByteArray(ySize + uSize + vSize)
        yBuffer.get(nv21, 0, ySize)
        vBuffer.get(nv21, ySize, vSize)
        uBuffer.get(nv21, ySize + vSize, uSize)

        val yuv = YuvImage(nv21, ImageFormat.NV21, image.width, image.height, null)
        val rawStream = ByteArrayOutputStream()
        yuv.compressToJpeg(Rect(0, 0, image.width, image.height), 82, rawStream)
        val rawBytes = rawStream.toByteArray()
        val bmp = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size) ?: return null
        val rotDeg = image.imageInfo.rotationDegrees
        val rotated = if (rotDeg != 0) {
            val m = Matrix().apply { postRotate(rotDeg.toFloat()) }
            Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true).also {
                if (it !== bmp) bmp.recycle()
            }
        } else {
            bmp
        }
        val out = ByteArrayOutputStream()
        rotated.compress(Bitmap.CompressFormat.JPEG, 82, out)
        rotated.recycle()
        return out.toByteArray()
    }

    private fun stopSession() {
        running = false
        try {
            locationCallback?.let { fusedLocation.removeLocationUpdates(it) }
            sensorManager?.unregisterListener(this)
            cameraProvider?.unbindAll()
            wakeLock?.let { if (it.isHeld) it.release() }
        } catch (_: Exception) {
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        running = false
        analysisExecutor.shutdown()
        super.onDestroy()
    }
}

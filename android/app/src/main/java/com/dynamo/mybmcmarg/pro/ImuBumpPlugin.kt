package com.dynamo.mybmcmarg.pro

import android.annotation.SuppressLint
import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.location.LocationServices
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sqrt

@CapacitorPlugin(name = "ImuBump")
class ImuBumpPlugin : Plugin(), SensorEventListener {

    private var sensorManager: SensorManager? = null
    private var thresholdG: Double = 1.55
    private var active: Boolean = false
    private var lastTriggerMs: Long = 0L
    private var lastLocation: Location? = null
    private val queue = ConcurrentLinkedQueue<JSObject>()

    override fun load() {
        super.load()
        sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    fun startMonitoring(call: PluginCall) {
        thresholdG = call.getDouble("thresholdG", 1.55) ?: 1.55
        val acc = sensorManager?.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)
        if (acc == null) {
            call.resolve(JSObject().put("active", false))
            return
        }
        sensorManager?.registerListener(this, acc, SensorManager.SENSOR_DELAY_GAME)
        active = true
        try {
            LocationServices.getFusedLocationProviderClient(context).lastLocation
                .addOnSuccessListener { loc -> if (loc != null) lastLocation = loc }
        } catch (_: Exception) {
        }
        call.resolve(JSObject().put("active", true))
    }

    @PluginMethod
    fun stopMonitoring(call: PluginCall) {
        active = false
        sensorManager?.unregisterListener(this)
        call.resolve(JSObject().put("active", false))
    }

    @PluginMethod
    fun drainEvents(call: PluginCall) {
        val arr = JSArray()
        while (true) {
            val ev = queue.poll() ?: break
            arr.put(ev)
        }
        call.resolve(JSObject().put("events", arr))
    }

    @SuppressLint("MissingPermission")
    override fun onSensorChanged(event: SensorEvent?) {
        if (!active || event?.sensor?.type != Sensor.TYPE_LINEAR_ACCELERATION) return
        val ax = event.values[0]
        val ay = event.values[1]
        val az = event.values[2]
        val magG = sqrt((ax * ax + ay * ay + az * az).toDouble()) / 9.81
        val peakG = max(magG, abs(az) / 9.81)
        val now = System.currentTimeMillis()
        if (peakG >= thresholdG && now - lastTriggerMs >= 2000L) {
            lastTriggerMs = now
            try {
                LocationServices.getFusedLocationProviderClient(context).lastLocation
                    .addOnSuccessListener { loc -> if (loc != null) lastLocation = loc }
            } catch (_: Exception) {
            }
            val item = JSObject()
                .put("id", "imu-${UUID.randomUUID().toString().take(8)}")
                .put("timestampMs", now)
                .put("peakG", Math.round(peakG * 100.0) / 100.0)
                .put("jerkGPerSec", Math.round(peakG * 12.0) / 10.0)
            lastLocation?.let {
                item.put("lat", it.latitude)
                item.put("lon", it.longitude)
                item.put("speedMs", it.speed)
            }
            if (queue.size < 50) queue.add(item)
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    override fun handleOnDestroy() {
        sensorManager?.unregisterListener(this)
        super.handleOnDestroy()
    }
}

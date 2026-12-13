package org.abyan.correspondence

import android.content.Context
import org.json.JSONObject

internal object DevicePush {
    const val available = false
    fun prefs(c:Context) = c.getSharedPreferences("device-push",Context.MODE_PRIVATE)
    fun configure(c:Context) = Unit
    fun enqueue(c:Context) = Unit
    fun allowed(c:Context) = false
    fun account(c:Context,channel:String,details:JSONObject,logout:Boolean) = Unit
}

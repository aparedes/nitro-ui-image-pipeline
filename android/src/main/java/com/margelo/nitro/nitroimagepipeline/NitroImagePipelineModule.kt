package com.margelo.nitro.nitroimagepipeline

import com.margelo.nitroui.runtime.NitroActivity
import com.margelo.nitroui.runtime.NitroActivityInitializer

/**
 * Starts building the shared Coil loader as soon as the Activity exists, on a background thread.
 * Creating it builds a CronetEngine, an OkHttpClient and the disk cache — well over a frame's worth
 * of work — which the first image on screen would otherwise wait for.
 *
 * Registered through `nitroUI.android.activityInitializer` in package.json. Called once per
 * Activity instance; the warm-up is a no-op once the loader exists.
 */
object NitroImagePipelineModule : NitroActivityInitializer {
  override fun onCreate(activity: NitroActivity) {
    HybridNitroImagePipeline.warmUpImageLoader(activity.applicationContext)
  }
}

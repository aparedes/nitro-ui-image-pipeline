package com.margelo.nitro.nitroimagepipeline

import android.util.Log
import android.view.View
import android.widget.ImageView
import coil3.request.ErrorResult
import coil3.request.SuccessResult
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * The native view behind `<PipelineImage>`: an [ImageView] that loads its own image through the
 * shared pipeline.
 *
 * The load starts once the view is attached, near the visible part of its window (see
 * [ViewportTracker]) and laid out — at its laid-out size — and nothing crosses into JS for it
 * unless `onLoad`/`onError` are set. Detaching, or scrolling far off-screen or being hidden with
 * its screen while still attached, cancels the request and releases the bitmap; the decoded image
 * stays in the shared memory/disk caches, so a recycled list cell that comes back shows it again
 * right away.
 *
 * `blur` and `bitmapCornerRadius` are in points (dp); the view converts them to the pixel-based
 * [Options] of the shared request builder with the display density, so cache keys match an
 * equivalent `loadImage` call. View sizes are already physical pixels on Android.
 *
 * Main thread only, like every renderer view: NitroUI runs JavaScript there.
 */
class HybridPipelineImageView
private constructor(
    private val imageView: ImageView,
    override val nativeState: ViewState,
) : HybridPipelineImageViewSpec(), NativeView, ViewOperations by nativeState {
  /** What identifies a load: the same URL with the same pixel options is the same bitmap. */
  private data class Signature(val url: String, val options: Options)

  // Set by the property setters, consumed by afterUpdate(), so a render that
  // changes several props starts one load, not one per prop.
  private var needsReload = false
  /** The load that is displayed or in flight. */
  private var signature: Signature? = null
  private var job: Job? = null
  /** Whether the view is attached and near the visible part of its window. */
  private var near = false
  private var onLoad: Callback<(Double, Double) -> Unit>? = null
  private var onError: Callback<(String) -> Unit>? = null
  private val mainScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

  private val viewport =
      ViewportTracker.Entry(
          onNear = {
            near = true
            reload()
          },
          onFar = {
            near = false
            release()
          },
          // Only this object ever tracks its view.
          onReplaced = {},
      )

  private val attachListener =
      object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) {
          ViewportTracker.track(v, viewport)
        }

        override fun onViewDetachedFromWindow(v: View) {
          ViewportTracker.untrack(v, viewport)
          near = false
          release()
        }
      }

  // A view attaches before it is laid out, and can be resized later: either
  // way the size the bitmap was (or wasn't yet) requested for is out of date.
  private var laidOutWidth = 0
  private var laidOutHeight = 0
  private val layoutListener = View.OnLayoutChangeListener { view, _, _, _, _, _, _, _, _ ->
    if (view.width != laidOutWidth || view.height != laidOutHeight) {
      laidOutWidth = view.width
      laidOutHeight = view.height
      reload()
    }
  }

  init {
    nativeState.bind(this)
    imageView.scaleType = ImageView.ScaleType.CENTER_CROP
    // CENTER_CROP draws a bitmap whose proportions differ from the view's past the view's bounds —
    // with `allowUpscale: false`, or after a resize until the new size has loaded — and the
    // renderer's containers don't clip their children. The iOS view sets `clipsToBounds` for this.
    imageView.cropToPadding = true
    imageView.addOnAttachStateChangeListener(attachListener)
    imageView.addOnLayoutChangeListener(layoutListener)
  }

  // region Props

  override var url: String? = null
    set(value) {
      if (field == value) return
      field = value
      needsReload = true
    }

  override var blur: Double = 0.0
    set(value) {
      if (field == value) return
      field = value
      needsReload = true
    }

  override var bitmapCornerRadius: Variant_Double_CornerRadii? = null
    set(value) {
      if (field == value) return
      field = value
      needsReload = true
    }

  override var cache: CacheOption? = null
    set(value) {
      if (field == value) return
      field = value
      needsReload = true
    }

  override var resizeMode: ResizeFit = ResizeFit.COVER
    set(value) {
      if (field == value) return
      field = value
      imageView.scaleType =
          when (value) {
            ResizeFit.COVER -> ImageView.ScaleType.CENTER_CROP
            ResizeFit.CONTAIN -> ImageView.ScaleType.FIT_CENTER
            ResizeFit.STRETCH -> ImageView.ScaleType.FIT_XY
            ResizeFit.CENTER -> ImageView.ScaleType.CENTER
          }
      needsReload = true
    }

  override var allowUpscale: Boolean = true
    set(value) {
      if (field == value) return
      field = value
      needsReload = true
    }

  override var resize: ResizeOptions? = null
    set(value) {
      if (field == value) return
      field = value
      needsReload = true
    }

  override fun setOnLoad(callback: Callback<(width: Double, height: Double) -> Unit>?) {
    onLoad = callback
  }

  override fun setOnError(callback: Callback<(message: String) -> Unit>?) {
    onError = callback
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsReload) return
    needsReload = false
    reload()
  }

  override fun dispose() {
    imageView.removeOnAttachStateChangeListener(attachListener)
    imageView.removeOnLayoutChangeListener(layoutListener)
    ViewportTracker.untrack(imageView, viewport)
    near = false
    release()
    mainScope.cancel()
    onLoad = null
    onError = null
    super.dispose()
  }

  // endregion

  /** An explicit `resize` override (pixels), when set and valid. */
  private val explicitResize: ResizeOptions?
    get() = resize?.takeIf { it.width > 0 && it.height > 0 }

  /**
   * The view's point-based props as pixel-based [Options], resolved against the display [scale] and
   * the target size in pixels. The fit comes from the explicit `resize` when it carries one, else
   * from `resizeMode`/`allowUpscale`, which apply to the measured size.
   */
  private fun pixelOptions(scale: Float, width: Double, height: Double): Options {
    val cornerRadius =
        bitmapCornerRadius?.match(
            first = { radius -> Variant_Double_CornerRadii.create(radius * scale) },
            second = { radii ->
              Variant_Double_CornerRadii.create(
                  CornerRadii(
                      topLeft = radii.topLeft?.times(scale),
                      topRight = radii.topRight?.times(scale),
                      bottomLeft = radii.bottomLeft?.times(scale),
                      bottomRight = radii.bottomRight?.times(scale),
                  ),
              )
            },
        )
    return Options(
        blur = if (blur > 0) blur * scale else null,
        cache = cache,
        cornerRadius = cornerRadius,
        resize =
            ResizeOptions(
                width = width,
                height = height,
                fit = explicitResize?.fit ?: resizeMode,
                allowUpscale = explicitResize?.allowUpscale ?: allowUpscale,
            ),
    )
  }

  /** Cancels the load and clears the bitmap; it stays in the shared caches. */
  private fun release() {
    job?.cancel()
    job = null
    signature = null
    imageView.setImageDrawable(null)
  }

  /**
   * Starts the load the current props and size ask for, unless that is what the view already shows
   * or is loading.
   */
  private fun reload() {
    val url = url
    if (url == null) {
      release()
      return
    }
    // Detached or far off-screen: attaching / coming near calls this again.
    if (!near) return

    val explicit = explicitResize
    val width = explicit?.width ?: imageView.width.toDouble()
    val height = explicit?.height ?: imageView.height.toDouble()
    // Attached before its first layout: the layout listener calls this again.
    if (width <= 0 || height <= 0) return

    val next = Signature(url, pixelOptions(nativeState.density, width, height))
    if (next == signature) return
    // A different image must not show the previous one while it loads — a
    // recycled list cell would flash its old content. The same image with
    // new options or a new size keeps showing until the variant lands.
    val isNewImage = signature?.url != url
    job?.cancel()
    signature = next
    if (isNewImage) imageView.setImageDrawable(null)

    val context = HybridNitroImagePipeline.context
    // The result is only ever drawn here, so a transformed one is cached as
    // a hardware bitmap: no texture upload per view that shows it.
    val request =
        HybridNitroImagePipeline.buildRequest(context, url, next.options, hardwareResult = true)
    // On the immediate main dispatcher a memory-cache hit completes inside
    // launch(), before the next frame — the clear above is never drawn.
    job = mainScope.launch {
      // Synchronous once the shared loader exists; otherwise its (slow)
      // creation runs on a background thread instead of here on main.
      val loader = HybridNitroImagePipeline.awaitImageLoader(context)
      val result = loader.execute(request)
      // Cancellation normally surfaces as a CancellationException at the
      // suspension point above, but make it explicit: a load that was
      // released or replaced while the result was in flight must never
      // touch the view.
      if (!isActive || signature != next) return@launch
      when (result) {
        is SuccessResult -> {
          val bitmap = HybridNitroImagePipeline.bitmapOf(result)
          imageView.setImageBitmap(bitmap)
          report { onLoad?.callAndForget(bitmap.width.toDouble(), bitmap.height.toDouble()) }
        }
        is ErrorResult -> {
          // Deliberately no URL in the message — signed URLs and query
          // tokens must not leak into consuming apps' Logcat.
          val throwable = result.throwable
          Log.w(TAG, "Failed to load image", throwable)
          report { onError?.callAndForget(throwable.message ?: throwable.toString()) }
        }
      }
    }
  }

  /**
   * Reports to JS. Calling a JS callback throws if the runtime is already gone — a load can land
   * after it was torn down or reloaded — and an exception escaping this coroutine would reach the
   * thread's uncaught handler and take the app with it. A report nobody is left to receive is not
   * worth a crash.
   */
  private fun report(block: () -> Unit) {
    try {
      block()
    } catch (cancellation: CancellationException) {
      throw cancellation
    } catch (throwable: Throwable) {
      Log.w(TAG, "Image callback failed", throwable)
    }
  }

  companion object : HybridPipelineImageViewSpec.Companion {
    private const val TAG = "PipelineImageView"

    override fun constructor(): HybridPipelineImageView {
      val view = ImageView(AndroidHost.context)
      return HybridPipelineImageView(view, ViewState(view))
    }
  }
}

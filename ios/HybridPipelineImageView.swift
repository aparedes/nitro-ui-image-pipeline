//
//  HybridPipelineImageView.swift
//  NitroImagePipeline
//

import Foundation
import NitroModules
import NitroUIRenderer
import Nuke
import UIKit

/// The native view behind `<PipelineImage>`: a `UIImageView` that loads its
/// own image through the shared pipeline.
///
/// The load starts once the view is in a window and has a size, at that size
/// (× display scale), and nothing crosses into JS for it unless `onLoad` /
/// `onError` are set. Leaving the window cancels the request and releases the
/// bitmap — the decoded image stays in the shared memory/disk caches, so a
/// recycled list cell that comes back shows it again without a frame's delay.
///
/// `blur` and `bitmapCornerRadius` are in points; the view converts them to
/// the pixel-based `Options` of the shared request builder with its display
/// scale, so cache keys match an equivalent `loadImage` call.
///
/// Main thread only, like every renderer view: NitroUI runs JavaScript there,
/// and UIKit calls the view's lifecycle there.
final class HybridPipelineImageView: HybridPipelineImageViewSpec {
    typealias AllowedChildrenType = Never

    let layoutNode = LayoutNode()
    var parentReference: (any HybridViewSpec)?
    var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
    private let imageView = PipelineUIImageView()
    var view: UIImageView { imageView }

    /// What identifies a load: the same URL with the same pixel options
    /// produces the same bitmap, so it is never requested twice in a row.
    private struct Signature: Equatable {
        let url: String
        let options: Options
    }

    // Set by the property setters, consumed by `afterUpdate()`, so a render
    // that changes several props starts one load, not one per prop.
    private var needsReload = false
    /// The load that is displayed or in flight.
    private var signature: Signature?
    private var task: Task<Void, Never>?
    private var onLoad: (any Callback<(Double, Double), Void>)?
    private var onError: (any Callback<(String), Void>)?

    override init() throws {
        try super.init()
        imageView.contentMode = .scaleAspectFill
        // `cover` with `allowUpscale: false` draws a bitmap smaller than the
        // view scaled up past its bounds.
        imageView.clipsToBounds = true
        imageView.onWindowChange = { [weak self] isInWindow in
            if isInWindow {
                self?.reload()
            } else {
                self?.release()
            }
        }
        imageView.onSizeChange = { [weak self] in
            self?.reload()
        }
    }

    // MARK: - Props

    var url: String? {
        didSet {
            guard url != oldValue else { return }
            needsReload = true
        }
    }

    var blur: Double = 0 {
        didSet {
            guard blur != oldValue else { return }
            needsReload = true
        }
    }

    var bitmapCornerRadius: Variant_Double_CornerRadii? {
        didSet {
            guard bitmapCornerRadius != oldValue else { return }
            needsReload = true
        }
    }

    var cache: CacheOption? {
        didSet {
            guard cache != oldValue else { return }
            needsReload = true
        }
    }

    var resizeMode: ResizeFit = .cover {
        didSet {
            guard resizeMode != oldValue else { return }
            imageView.contentMode = Self.contentMode(for: resizeMode)
            needsReload = true
        }
    }

    var allowUpscale: Bool = true {
        didSet {
            guard allowUpscale != oldValue else { return }
            needsReload = true
        }
    }

    var resize: ResizeOptions? {
        didSet {
            guard resize != oldValue else { return }
            needsReload = true
        }
    }

    func setOnLoad(callback: (any Callback<(Double, Double), Void>)?) throws {
        onLoad = callback
    }

    func setOnError(callback: (any Callback<(String), Void>)?) throws {
        onError = callback
    }

    func afterUpdate() throws {
        guard needsReload else { return }
        needsReload = false
        reload()
    }

    func dispose() {
        release()
        onLoad = nil
        onError = nil
        imageView.onWindowChange = nil
        imageView.onSizeChange = nil
    }

    // MARK: - Options

    private static func contentMode(for fit: ResizeFit) -> UIView.ContentMode {
        switch fit {
        case .cover: return .scaleAspectFill
        case .contain: return .scaleAspectFit
        case .stretch: return .scaleToFill
        case .center: return .center
        }
    }

    /// The explicit `resize` override, when set and valid. An invalid one
    /// (a non-positive dimension) is ignored as a whole — its `fit` and
    /// `allowUpscale` included, as on Android — and the view is measured.
    private var explicitResize: ResizeOptions? {
        guard let resize, resize.width > 0, resize.height > 0 else { return nil }
        return resize
    }

    /// The view's point-based props as pixel-based `Options`, resolved against
    /// `scale` and the target size in pixels. The fit comes from the explicit
    /// `resize` when it carries one, else from `resizeMode`/`allowUpscale`,
    /// which apply to the measured size.
    private func pixelOptions(scale: CGFloat, sizePx: CGSize) -> Options {
        let cornerRadius = bitmapCornerRadius.map { radius -> Variant_Double_CornerRadii in
            switch radius {
            case .first(let uniform):
                return .first(uniform * scale)
            case .second(let radii):
                return .second(CornerRadii(
                    topLeft: radii.topLeft.map { $0 * scale },
                    topRight: radii.topRight.map { $0 * scale },
                    bottomLeft: radii.bottomLeft.map { $0 * scale },
                    bottomRight: radii.bottomRight.map { $0 * scale }
                ))
            }
        }
        return Options(
            blur: blur > 0 ? blur * scale : nil,
            cache: cache,
            cornerRadius: cornerRadius,
            resize: ResizeOptions(
                width: Double(sizePx.width),
                height: Double(sizePx.height),
                fit: explicitResize?.fit ?? resizeMode,
                allowUpscale: explicitResize?.allowUpscale ?? allowUpscale
            )
        )
    }

    /// The loaded image as the view should draw it. The pipeline decodes at
    /// scale 1 (1 pt = 1 px); `.center` — the one content mode that draws an
    /// image at its point size — would then show a `center` bitmap at
    /// `scale`× its size on a Retina screen, while Android's
    /// `ScaleType.CENTER` draws it pixel for pixel. Re-wrapping with the
    /// display scale (a wrapper around the same CGImage, not a copy) makes
    /// iOS draw 1 bitmap pixel per device pixel too; the scaling content
    /// modes are unaffected by an image's scale.
    private static func displayImage(_ image: UIImage, scale: CGFloat) -> UIImage {
        guard image.scale != scale, let cgImage = image.cgImage else { return image }
        return UIImage(cgImage: cgImage, scale: scale, orientation: image.imageOrientation)
    }

    // MARK: - Loading

    /// Cancels the load and clears the bitmap; it stays in the shared caches.
    private func release() {
        task?.cancel()
        task = nil
        signature = nil
        imageView.image = nil
    }

    /// Starts the load the current props, size and scale ask for, unless that
    /// is what the view already shows or is loading.
    private func reload() {
        guard let url else {
            release()
            return
        }
        // Not in a window: entering one calls this again.
        guard imageView.window != nil else { return }

        let traitScale = imageView.traitCollection.displayScale
        let scale = traitScale > 0 ? traitScale : 1
        guard let sizePx = targetSize(scale: scale) else { return }

        let next = Signature(url: url, options: pixelOptions(scale: scale, sizePx: sizePx))
        guard next != signature else { return }
        // A different image must not show the previous one while it loads — a
        // recycled list cell would flash its old content. The same image with
        // new options or a new size keeps showing until the variant lands.
        let isNewImage = signature?.url != url
        task?.cancel()
        task = nil
        signature = next

        guard let imageUrl = HybridNitroImagePipeline.url(from: url) else {
            // Android hands a malformed URL to Coil, which reports it as a
            // failed request; report it here too.
            if isNewImage { imageView.image = nil }
            onError?.callAndForget("Invalid URL: \(url)")
            return
        }
        let request = HybridNitroImagePipeline.makeRequest(url: imageUrl, options: next.options)
        let pipeline = HybridNitroImagePipeline.sharedPipeline
        // A memory-cache hit is served synchronously. Going through
        // `pipeline.image(for:)` would resume on Nuke's queue and then hop
        // back to the main actor, so a recycled cell would show empty for a
        // frame or two even though the bitmap is already in memory. The
        // subscript honours the request's `.disableMemoryCacheReads`, so
        // `cache: 'disk'`/`'none'` still miss.
        if !request.options.contains(.disableMemoryCacheReads), let cached = pipeline.cache[request] {
            display(cached.image, scale: scale)
            return
        }
        if isNewImage { imageView.image = nil }
        fetch(request, as: next, scale: scale)
    }

    /// The bitmap size in pixels to load at: the explicit `resize` when set,
    /// else the view's bounds. `nil` while there is no size to load at.
    private func targetSize(scale: CGFloat) -> CGSize? {
        if let explicitResize {
            return CGSize(width: explicitResize.width, height: explicitResize.height)
        }
        let bounds = imageView.bounds.size
        // Mounted at zero size (e.g. a flex child before its container
        // grows): the first real layout calls `reload()` again.
        guard bounds.width > 0, bounds.height > 0 else { return nil }
        return CGSize(width: bounds.width * scale, height: bounds.height * scale)
    }

    /// Loads `request` asynchronously and shows the result, unless `expected`
    /// is no longer what the view asks for by then.
    private func fetch(_ request: ImageRequest, as expected: Signature, scale: CGFloat) {
        let pipeline = HybridNitroImagePipeline.sharedPipeline
        // Cancelling the Task cancels Nuke's request.
        task = Task { @MainActor [weak self] in
            do {
                let image = try await pipeline.image(for: request)
                guard !Task.isCancelled, let self, self.signature == expected else { return }
                self.display(image, scale: scale)
            } catch {
                // A load the view cancelled by leaving the window is not a failure.
                guard !Task.isCancelled, !(error is CancellationError) else { return }
                guard let self, self.signature == expected else { return }
                self.onError?.callAndForget(Self.message(for: error))
            }
        }
    }

    /// What `onError` reports for `error`. Nuke's own errors only have a text
    /// in their `description` — their `localizedDescription` is the system's
    /// "The operation couldn't be completed. (Nuke.ImagePipeline.Error error 0.)"
    /// — and it wraps the error of a failed download, which is the useful one.
    /// The system's errors are the other way round: their `description` dumps
    /// everything they carry, including the URL.
    private static func message(for error: any Error) -> String {
        switch error {
        case let error as ImagePipeline.Error:
            if let cause = error.dataLoadingError { return message(for: cause) }
            return error.description
        case let error as DataLoader.Error:
            return error.description
        default:
            return error.localizedDescription
        }
    }

    /// Shows `image` and reports its size in pixels, when the caller asked
    /// for it. `UIImage.size` is in points, so it needs the image's own scale.
    private func display(_ image: UIImage, scale: CGFloat) {
        imageView.image = Self.displayImage(image, scale: scale)
        onLoad?.callAndForget(image.size.width * image.scale, image.size.height * image.scale)
    }
}

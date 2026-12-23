//
//  HybridNitroImagePipeline.swift
//  Pods
//
//  Created by Alejandro Paredes Alva on 3/31/2026.
//

import Foundation
import NitroModules
import NitroUIRenderer
import Nuke
import UIKit

final class HybridNitroImagePipeline: HybridNitroImagePipelineSpec {
    // One shared pipeline (instead of mutating ImagePipeline.shared) so the
    // prefetcher, loadImage and the views read/write the exact same caches,
    // other Nuke users in the host app are left untouched, and a reloaded
    // JS runtime never puts two DataCache instances on the same directory.
    static let sharedPipeline: ImagePipeline = {
        var configuration = ImagePipeline.Configuration.withDataCache
        // Store processed (blurred/rounded) variants on disk in addition to
        // the original download, so they survive memory eviction and
        // restarts without dropping the original for other variants.
        configuration.dataCachePolicy = .storeAll
        // A private, capped memory cache. The default (ImageCache.shared)
        // sizes itself at 15% of physical RAM — up to 768 MB of decoded
        // bitmaps on modern devices before anything is evicted, which shows
        // up as "high RAM usage" even though it is all evictable cache.
        // 128 MB still holds ~10 full-screen bitmaps or hundreds of list
        // thumbnails, and the LRU cache keeps trimming itself on memory
        // warnings and when the app enters the background.
        let imageCache = ImageCache(
            costLimit: min(ImageCache.defaultCostLimit, 128 * 1024 * 1024)
        )
        // Nuke refuses a bitmap that takes more than this share of the limit,
        // 10% by default: 13.4 MB here, less than one full-screen bitmap on a
        // Pro Max (15.1 MB), and far less after `setMemoryCacheLimit(32 MB)`.
        // Such an image was decoded again every time it was shown. With half
        // the limit it fits in both cases, and a single huge bitmap still
        // can't push everything else out.
        imageCache.entryCostLimit = 0.5
        configuration.imageCache = imageCache
        // Nuke decodes on a serial queue by default, so a screenful of new
        // list cells is decoded one image at a time however many cores the
        // device has. Decode in parallel instead — capped so a burst of
        // full-resolution decodes (no `resize`) can't multiply peak memory
        // by the core count. Processing stays at Nuke's default of 2: the
        // blur allocates several full-size buffers per image.
        configuration.imageDecodingQueue.maxConcurrentOperationCount = min(
            4, max(1, ProcessInfo.processInfo.activeProcessorCount)
        )
        return ImagePipeline(configuration: configuration)
    }()

    // `.diskCache` stores the downloaded data without decoding it, so
    // prefetching N URLs costs network + disk I/O instead of N decoded
    // full-resolution bitmaps parked in the memory cache (the default
    // `.memoryCache` destination). The image is decoded — at the requested
    // target size — only when a loadImage actually displays it.
    private static let sharedPrefetcher = ImagePrefetcher(
        pipeline: sharedPipeline,
        destination: .diskCache
    )

    /// The `URL` for a `url` string as the JS API accepts it: a URL with a
    /// scheme (`https://`, `file://`, …), or a plain absolute file-system
    /// path — the form the renderer's `Image.saveToTemporaryFileAsync`
    /// returns — which becomes a `file://` URL.
    static func url(from string: String) -> URL? {
        if string.hasPrefix("/") {
            return URL(fileURLWithPath: string)
        }
        return URL(string: string)
    }

    /// Whether `url` is fetched over the network, as opposed to read from the
    /// file system (`file://`) or decoded inline (`data:`).
    static func isNetworkURL(_ url: URL) -> Bool {
        switch url.scheme?.lowercased() {
        case "http", "https": true
        default: false
        }
    }

    private static func cacheOptions(for cache: CacheOption?, url: URL) -> ImageRequest.Options {
        var options: ImageRequest.Options = switch cache {
        case .memory: [.disableDiskCache]
        case .disk:   [.disableMemoryCache]
        case .none?:  [.disableDiskCache, .disableMemoryCache]
        default:      []
        }
        // A local source has nothing to gain from the disk cache: the
        // pipeline's `.storeAll` policy would copy the file's bytes into the
        // data cache next to the original. Keep local images in memory only —
        // Coil does the same on Android, where only network fetches are
        // written to disk — so `cache: 'disk'` on a local URL means no cache.
        if !isNetworkURL(url) {
            options.insert(.disableDiskCache)
        }
        return options
    }

    /// The processor that bakes `cornerRadius` into the bitmap, or `nil` when
    /// no corner is actually rounded.
    private static func cornerRadiusProcessor(
        for cornerRadius: Variant_Double_CornerRadii?
    ) -> (any ImageProcessing)? {
        switch cornerRadius {
        case .first(let radius):
            guard radius > 0 else { return nil }
            // `unit: .pixels` is required: Nuke defaults to `.points`, which
            // multiplies the radius by the screen scale. The radius is
            // documented — and implemented on Android and in
            // RoundedCornersProcessor — as bitmap pixels.
            return ImageProcessors.RoundedCorners(radius: radius, unit: .pixels)
        case .second(let radii):
            let roundedCorners = RoundedCornersProcessor(radii: radii)
            return roundedCorners.hasRounding ? roundedCorners : nil
        case nil:
            return nil
        }
    }

    /// The requested resize, or `nil` when there is no (valid) one.
    private static func requestedResize(for options: Options?) -> ResizeOptions? {
        guard let resize = options?.resize, resize.width > 0, resize.height > 0 else {
            return nil
        }
        return resize
    }

    private static func fit(of resize: ResizeOptions) -> ResizeFit { resize.fit ?? .cover }

    private static func allowsUpscale(_ resize: ResizeOptions) -> Bool { resize.allowUpscale ?? true }

    /// The resize as it behaved before `fit` existed — aspect-fill, crop,
    /// upscale — which keeps Nuke's own processor (and its cache keys).
    private static func isDefaultFit(_ resize: ResizeOptions) -> Bool {
        fit(of: resize) == .cover && allowsUpscale(resize)
    }

    private static func processors(for options: Options?) -> [any ImageProcessing] {
        var processors: [any ImageProcessing] = []
        // Resize first: blur sigma and corner radii are defined in pixels
        // of the bitmap they run on, so they must see the final size.
        if let resize = requestedResize(for: options) {
            let size = CGSize(width: resize.width, height: resize.height)
            if isDefaultFit(resize) {
                processors.append(ImageProcessors.Resize(
                    size: size,
                    unit: .pixels,
                    contentMode: .aspectFill,
                    crop: true,
                    upscale: true
                ))
            } else {
                processors.append(FitResizeProcessor(
                    width: size.width,
                    height: size.height,
                    fit: fit(of: resize),
                    allowUpscale: allowsUpscale(resize)
                ))
            }
        }
        if let blur = options?.blur, blur > 0 {
            processors.append(GaussianBlurProcessor(sigma: blur))
        }
        if let roundedCorners = cornerRadiusProcessor(for: options?.cornerRadius) {
            processors.append(roundedCorners)
        }
        return processors
    }

    /// The `ImageRequest` for `url` with `options` applied — shared by
    /// `loadImage` and `HybridPipelineImageView` so both hit the same caches
    /// with identical cache keys.
    static func makeRequest(url: URL, options: Options?) -> ImageRequest {
        var imgRequest = ImageRequest(
            url: url,
            processors: processors(for: options),
            options: cacheOptions(for: options?.cache, url: url)
        )
        // With a target size known, decode near it (aspect-fill, so the
        // decoded image always covers the target) instead of at full
        // resolution — a 48 MP photo displayed as a 300 pt card would
        // otherwise decompress to ~190 MB before Resize shrinks it.
        // Matches Android, where the request's size() drives subsampling;
        // the exact size and crop still come from the resize processor.
        // `contain` decodes aspect-fit: its output follows the smaller scale,
        // and an aspect-fill decode of a wide panorama into a small box would
        // be near the source's full width before the processor shrinks it.
        // Android's Scale.FIT subsampling bounds the decode the same way.
        // `center` never scales, so it must see the source's own pixels: a
        // subsampled decode would crop the wrong ones.
        if let resize = requestedResize(for: options), fit(of: resize) != .center {
            imgRequest.thumbnail = ImageRequest.ThumbnailOptions(
                size: CGSize(width: resize.width, height: resize.height),
                unit: .pixels,
                contentMode: fit(of: resize) == .contain ? .aspectFit : .aspectFill
            )
        }
        return imgRequest
    }

    static func loadImage(url: String, options: Options?) throws -> any Promise<any HybridImageSpec> {
        return .async {
            guard let imageUrl = Self.url(from: url) else {
                throw RuntimeError("Invalid URL: \(url)")
            }

            let imgRequest = Self.makeRequest(url: imageUrl, options: options)
            let image = try await Self.sharedPipeline.image(for: imgRequest)
            return try HybridImage(uiImage: image)
        }
    }

    static func preLoadImage(url: String) throws -> any Promise<Void> {
        return .async {
            guard let imageUrl = Self.url(from: url) else {
                throw RuntimeError("Invalid URL: \(url)")
            }
            Self.prefetch([imageUrl])
        }
    }

    static func preLoadImages(urls: [String]) throws -> any Promise<Void> {
        return .async {
            Self.prefetch(urls.compactMap { Self.url(from: $0) })
        }
    }

    /// Prefetching warms the disk cache with a download; a local source has no
    /// download to warm it with, so those are a no-op (as on Android, where
    /// Coil never writes non-network sources to disk) rather than a copy of
    /// the file into the data cache.
    private static func prefetch(_ urls: [URL]) {
        let networkUrls = urls.filter(Self.isNetworkURL)
        guard !networkUrls.isEmpty else { return }
        sharedPrefetcher.startPrefetching(with: networkUrls)
    }

    static func setMemoryCacheLimit(bytes: Double) throws {
        guard bytes >= 0, bytes.isFinite else {
            throw RuntimeError(
                "Memory cache limit must be a non-negative, finite number of bytes (got \(bytes))"
            )
        }
        guard let cache = sharedPipeline.configuration.imageCache as? ImageCache else { return }
        // Double(Int.max) rounds up to 2^63, so Int(_:) of the clamped value
        // would trap; branch instead of min-ing.
        let limit = bytes >= Double(Int.max) ? Int.max : Int(bytes)
        cache.costLimit = limit
        // Setting the limit only affects future inserts; evict down to it now
        // so the call frees memory immediately.
        cache.trim(toCost: limit)
    }

    static func clearCache() throws -> any Promise<Void> {
        return .async {
            Self.sharedPipeline.cache.removeAll()
        }
    }

    static func gaussianBlur(image: any HybridImageSpec, radius: Double) throws -> any Promise<any HybridImageSpec> {
        // Every renderer image is a `NativeImage`, so its `UIImage` is right there.
        let source = image.uiImage
        return .async {
            guard let blurred = GaussianBlur.apply(to: source, sigma: radius) else {
                throw RuntimeError("Failed to apply gaussian blur")
            }
            return try HybridImage(uiImage: blurred)
        }
    }
}

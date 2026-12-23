# nitro-ui-image-pipeline

[![npm](https://img.shields.io/npm/v/nitro-ui-image-pipeline)](https://www.npmjs.com/package/nitro-ui-image-pipeline)

A high-performance image loading, caching, and processing module for [NitroUI](https://github.com/margelo/nitro-ui), built on [Nuke](https://github.com/kean/Nuke) (iOS) and [Coil](https://github.com/coil-kt/coil) (Android).

> [!NOTE]
> This is the NitroUI port of [`react-native-nitro-image-pipeline`](https://github.com/aparedes/react-native-nitro-image-pipeline). NitroUI is not React Native: it
> renders UIKit and Android views with React, with no React Native runtime underneath. See
> [Coming from the React Native version](#coming-from-the-react-native-version) for what changed.

## Features

- Load images from the network (with built-in memory and disk caching) or the file system
- `<PipelineImage>`: a native view that measures itself, loads at that size and releases its bitmap off screen — no JavaScript runs per image
- Prefetch single or multiple images in the background
- Resize in every `resizeMode` (`cover`, `contain`, `stretch`, `center`) and apply Gaussian blur and rounded corners (uniform or per-corner) at load time
- Apply Gaussian blur to already-loaded images
- Clear the image cache on demand
- `useImage` hook for declarative image loading in components

## Requirements

- A NitroUI app on `nitro-ui-renderer` 0.5.x
- iOS 16 / Android API 26, the NitroUI minimums

## Installation

```bash
bun add nitro-ui-image-pipeline
bun run nitro-ui prepare
```

That is all the linking there is: the NitroUI CLI finds the module among your app's dependencies
(its `nitro.json` says `"environment": "bare"`), generates its bindings and compiles its Swift,
Kotlin and C++ into the app. Rebuild the app afterwards (`bun run ios` / `bun run android`).

The module depends on the exact `nitro-core` version the NitroUI SDK pins, so your app does not need
to list `nitro-core` itself. Each NitroUI SDK release that moves to a new `nitro-core` needs a
matching release of this module; the `nitro-ui-renderer` peer range (`~0.5.0`) makes a mismatch fail
at install instead of at `nitro-ui prepare`.

## Usage

### `<PipelineImage>` component

A native view that loads its own image. Give it a `url` and a layout; it measures itself, asks the
pipeline for a bitmap of exactly that size × the display scale, and shows it:

```tsx
import { PipelineImage } from 'nitro-ui-image-pipeline';

function Avatar({ url }: { url: string }) {
  return (
    <PipelineImage
      url={url}
      layout={{ width: 96, height: 96 }}
      cornerRadius={24} // points, baked into the bitmap
      blur={2} // points
    />
  );
}
```

Everything after mount happens natively: the view starts loading when it is attached and laid
out, reloads when its size changes, cancels when it is detached, and (on Android) drops its bitmap
when it scrolls far off screen or its screen is hidden — covered by another one, or on an inactive
tab — and takes it back from the memory cache when it comes near or is shown again.
A recycled list cell that gets a new `url` is cleared immediately, so it never flashes its previous
image. No JavaScript runs per image unless you pass `onLoad` / `onError`.

`blur` and `cornerRadius` are in **points** here — the view multiplies them by its display scale —
so the same values look the same on every device. Per-corner radii work the same way:

```tsx
<PipelineImage
  url={url}
  cornerRadius={{ topLeft: 24, topRight: 24 }}
  layout={{ width: '100%', aspectRatio: 16 / 9 }}
/>
```

`resizeMode` drives both the bitmap that is produced and how the view draws it, so `contain`
decodes an aspect-fitted bitmap rather than a cropped one that is then letterboxed:

```tsx
<PipelineImage url={url} resizeMode="contain" layout={{ width: 200, height: 200 }} />
```

It takes every shared view prop (`layout`, `style`, `gestureRecognizers`, …), so it animates and
handles touches like any other NitroUI view. `style.cornerRadius` rounds the view rather than the
bitmap and is the cheaper of the two when a uniform radius is all you need.

### `useImage` hook

For when you need the `Image` object itself — to read its pixels, encode it, or hand it to the
renderer's own `<Image>`:

```tsx
import { useImage } from 'nitro-ui-image-pipeline';
import { Image } from 'nitro-ui-renderer';

function Thumbnail({ url }: { url: string }) {
  const { image, error } = useImage({
    url,
    resize: { width: 300, height: 300 }, // bitmap pixels
    cornerRadius: 36, // bitmap pixels
  });
  if (error) return null;
  return <Image image={image} layout={{ width: 100, height: 100 }} />;
}
```

Here every unit is **bitmap pixels**: the hook knows nothing about a view.
`resizeForLayout(width, height, displayScale)` converts a size in points. Pass `enabled: false`
to defer the load.

### Direct API

`NitroImagePipeline` is a class of static methods:

```ts
import { NitroImagePipeline } from 'nitro-ui-image-pipeline';

const image = await NitroImagePipeline.loadImage('https://example.com/photo.jpg', {
  resize: { width: 600, height: 400 },
  blur: 4,
  cornerRadius: { topLeft: 24, topRight: 24 },
  cache: 'disk',
});

await NitroImagePipeline.preLoadImages(urls);
const blurred = await NitroImagePipeline.gaussianBlur(image, 8);
NitroImagePipeline.setMemoryCacheLimit(64 * 1024 * 1024);
await NitroImagePipeline.clearCache();
```

The `Image` it returns is `nitro-ui-renderer`'s own, so it works anywhere the renderer takes one.

### As an `ImageLoader`

Some renderer APIs take an `ImageLoader` rather than a view. `createPipelineImageLoader` wraps a
pipeline request in one:

```tsx
import { createPipelineImageLoader } from 'nitro-ui-image-pipeline';

const loader = createPipelineImageLoader(url, { resize: { width: 160, height: 160 } });
<Image image={loader} layout={{ width: 80, height: 80 }} />;
```

A loader is not told the size of the view it loads for, so its options are bitmap pixels and
nothing is measured. Prefer `<PipelineImage>` wherever a view will do.

## API Reference

### `loadImage(url, options?)`

Loads an image from a URL and returns a `Promise<Image>`. `url` is a string: `http(s)://`, `file://`,
`data:`, or a plain absolute path. The `Image` is `nitro-ui-renderer`'s.

| Option | Type | Default | Description |
|---|---|---|---|
| `blur` | `number` | `0` | Gaussian blur strength applied at load time — see [Blur units](#blur-units) |
| `resize` | `{ width, height, fit?, allowUpscale? }` | source size | Target bitmap box in pixels. By default scales to fill and center-crops (CSS `object-fit: cover`, upscaling if needed); `fit` selects the other modes and `allowUpscale: false` never enlarges the source — see [Resize modes](#resize-modes). Runs before `blur`/`cornerRadius`, so their pixel units refer to the produced bitmap. Typically your display size in points × the display scale — see [`resizeForLayout`](#resizeforlayoutwidth-height-displayscale) |
| `cornerRadius` | `number \| CornerRadii` | `0` | Corner radius in pixels of the produced bitmap — a single number for all four corners, or `{ topLeft?, topRight?, bottomLeft?, bottomRight? }` for independent per-corner radii (omitted corners stay square). Pair with `resize` for radii that match your layout |
| `cache` | `'memory' \| 'disk' \| 'none'` | platform default | Caching strategy |

#### Resize modes

`resize.fit` takes the same four values as `<PipelineImage>`'s `resizeMode`, so the bitmap can be
produced the way the view will display it. With a `w × h` source and a `W × H` box:

| `fit` | Scale | Produced bitmap | Notes |
|---|---|---|---|
| `'cover'` (default) | `max(W/w, H/h)` | exactly `W × H` | Center-cropped. Unchanged from earlier versions, byte for byte |
| `'contain'` | `min(W/w, H/h)` | `round(w·s) × round(h·s)` | Aspect-fit. The bitmap is **not** padded to the box |
| `'stretch'` | `W/w` and `H/h` independently | exactly `W × H` | Aspect ratio ignored |
| `'center'` | `1` | `min(w, W) × min(h, H)` | Never resamples; only center-crops what the box could not show |

`allowUpscale: false` clamps the scale to at most 1 for `cover`, `contain` and `stretch`, so a
source smaller than the box keeps its own size (under `cover` it is only cropped to the box). It
has no effect on `center`, which never scales. Some examples:

| Source → box | `cover` | `contain` | `stretch` | `center` |
|---|---|---|---|---|
| 2000×1000 → 400×400 | 400×400 | 400×200 | 400×400 | 400×400 (cropped) |
| 100×50 → 400×400 | 400×400 | 400×200 | 400×400 | 100×50 |
| 100×50 → 400×400, `allowUpscale: false` | 100×50 | 100×50 | 100×50 | 100×50 |

`blur` and `cornerRadius` apply to the produced bitmap, so under `contain` the corners round the
image's own edges, not the box's. Displaying a `center` bitmap pixel for pixel needs the view's
`resizeMode="center"`, which `<PipelineImage>` draws 1:1 on both platforms; an `Image` from
`loadImage` handed to the renderer's `<Image>` is a scale-1 image that iOS's `center` mode draws at
1 pt per pixel (display-scale× too large on a Retina screen). Both platforms implement the same geometry (down to the
rounding), and the harness suites check every cell of this table on each. How much is decoded before
the resize depends on the mode. `contain` decodes aspect-fit, so the decode is always near the
produced size. `cover` and `stretch` decode aspect-*fill* — the source scaled until it covers the
box — which is near the produced size when the aspect ratios are similar, but a source whose
aspect ratio differs sharply from the box (a panorama into a square) is decoded larger, up to its
full size, before the crop or stretch; `cover` has always worked this way, and `stretch` needs the
fill scale to keep the axis that is shrunk less from being resampled up from a few pixels.
`center` decodes the source at full resolution — it has to see the source's own pixels. Prefer
`contain`, or a box with a similar aspect ratio, for very large images.


### `<PipelineImage>`

Every shared NitroUI view prop, plus:

| Prop | Type | Default | Description |
|---|---|---|---|
| `url` | `string` | — | What to load. `undefined` shows nothing; changing it clears the view until the new image arrives |
| `blur` | `number` | `0` | Gaussian sigma in **points** — see [Blur units](#blur-units) |
| `cornerRadius` | `number \| CornerRadii` | square | Radius in **points**, baked into the bitmap. Compared by value, so inline objects are fine |
| `cache` | `'memory' \| 'disk' \| 'none'` | memory + disk | Caching strategy |
| `resizeMode` | `'cover' \| 'contain' \| 'stretch' \| 'center'` | `'cover'` | Fits both the produced bitmap and how the view draws it — see [Resize modes](#resize-modes) |
| `allowUpscale` | `boolean` | `true` | `false` never enlarges a smaller source when producing the bitmap; the view still draws it per `resizeMode` |
| `resize` | `{ width, height, fit?, allowUpscale? }` | measured | An explicit bitmap size in **pixels**, replacing the measured one. Its own `fit` / `allowUpscale` win over the props above |
| `onLoad` | `(width, height) => void` | — | The view displayed a bitmap of this size in pixels. Fires again after a reload |
| `onError` | `(message) => void` | — | The load failed. `message` is the platform's text for the cause, such as the HTTP status |

`ref` gives you the native view (`PipelineImageRef`).

### `useImage(options)`

`{ url, blur?, cornerRadius?, resize?, cache?, enabled? }` → `{ image, error }`. Options are those of
`loadImage`; `enabled: false` holds the load back until it turns `true`.

### `createPipelineImageLoader(url, options?)`

Returns a renderer `ImageLoader` that runs `loadImage(url, options)` when a view needs the image.
It keeps no copy of its own — the pipeline's caches make the next request cheap.

### `resizeForLayout(width, height, displayScale)`

Converts a layout size in points to a `resize` option in whole bitmap pixels. Returns `undefined`
unless the result is a positive size. `<PipelineImage>` does not need it.

### `preLoadImage(url)`

Prefetches a single image into the **disk cache**, without decoding it. Returns `Promise<void>`.
Local sources (`file://`, paths, resources) have no download to cache and are a no-op.

Prefetching only pays the network and disk I/O cost up front — no bitmap is decoded or held in
memory, so prefetching a long list of URLs doesn't balloon RAM. The image is decoded (at the
`resize` target size, when one is given) the first time `loadImage`/`useImage`/`<PipelineImage>`
actually displays it.

### `preLoadImages(urls)`

Prefetches multiple images into the disk cache — same behavior as `preLoadImage`, for a batch.
Returns `Promise<void>`.

### `gaussianBlur(image, radius)`

Applies a Gaussian blur to an existing `Image` object. Returns `Promise<Image>`. `radius` uses the
same unit as the `blur` option — see [Blur units](#blur-units).

### Blur units

`blur` (and `gaussianBlur`'s `radius`) is the **standard deviation (sigma) of the Gaussian, in
source-image pixels**. The same value on the same source file produces the same result on iOS and
Android — the platforms are calibrated against each other rather than each exposing its native
backend's own idea of "radius".

```ts
// ~11px of blur on both platforms, whatever the device
await NitroImagePipeline.loadImage(url, { blur: 11 });
```

Two things follow from the unit being *source* pixels:

- Blur is measured against the image's own resolution, not the size it is displayed at. A 4000px
  photo at `blur: 11` looks subtler than a 400px thumbnail at `blur: 11`. To keep a feed visually
  consistent, scale the value with the source width.
- `<PipelineImage blur>` is the exception: it is in points, and the view multiplies it by the
  display scale before it reaches the pipeline, because there the bitmap is sized to the view.

Values below ~1 are smaller than the smallest kernel either backend can build and are effectively a
no-op. There is no upper bound.

Implementation: both platforms run the same three box-convolution passes sized to hit the requested
sigma (the standard three-box Gaussian approximation, accurate to a few percent) — iOS through
Accelerate's `vImageBoxConvolve_ARGB8888`, Android through a C++ port of that kernel working directly
on the bitmap's pixels. `bun run verify:blur` compiles both for the host and asserts that they
produce byte-identical output for the same input. Both clamp at the edges, so blurred images keep
their borders instead of fading out.

### `setMemoryCacheLimit(bytes)`

Caps the in-memory cache of decoded bitmaps at `bytes`, evicting least-recently-used entries
immediately if the cache is currently larger. Pass `0` to disable in-memory caching entirely — the
disk cache keeps working. Synchronous; throws on negative or non-finite values. On iOS a single
bitmap may take up to half of the cap; a larger one is not kept in memory.

```ts
// Keep at most 32 MB of decoded bitmaps in RAM
NitroImagePipeline.setMemoryCacheLimit(32 * 1024 * 1024);

// Or opt out of decoded-bitmap caching altogether
NitroImagePipeline.setMemoryCacheLimit(0);
```

### `clearCache()`

Removes all cached images from memory and disk. Returns `Promise<void>` that resolves once both caches are cleared.

## Memory usage

The pipeline is set up so RAM scales with what you display, not with what you download:

- **Pass `resize` (or just use `<PipelineImage>`, which derives it from layout).** With a target
  size known, both platforms decode the source *near that size* instead of at full resolution —
  iOS via a downsampled thumbnail decode, Android via Coil's subsampling. Without `resize`, a
  48 MP photo decompresses to ~190 MB of bitmap no matter how small you display it. "Near that
  size" means the aspect-*fill* decode for `cover` and `stretch` — the source scaled until it
  covers the box, so a panorama into a square box still decodes near its full width — and the
  aspect-fit decode for `contain`, which is always near the produced size. `fit: 'center'` by
  definition needs the source's own pixels and decodes at full resolution before cropping.
- **Android draws transformed images from hardware bitmaps** (API 26+). When `<PipelineImage>` loads its image,
  a resized, blurred or rounded result is uploaded to a `Bitmap.Config.HARDWARE` bitmap once and
  cached like that, so its pixels live in GPU memory instead of the native heap and each view
  drawing it skips a texture upload. In a 200-cell list of rounded thumbnails this cut the app's
  PSS by ~100 MB on a Pixel 6a. Images returned to JavaScript — `loadImage`,
  `useImage` and `createPipelineImageLoader` — skip that step, so their transformed results stay
  software bitmaps with readable pixels (`toRawPixelData`/`toEncodedImageData`); the two paths cache under
  different keys only when that upload step is present.
- **Prefetching stores bytes, not bitmaps.** `preLoadImage(s)` writes the download to the disk
  cache and skips decoding entirely.
- **The in-memory cache is capped and tunable** (defaults: 128 MB on iOS, 25% of the app's memory
  class on Android). It holds decoded bitmaps for instant re-display and evicts
  least-recently-used entries — also in response to memory warnings and backgrounding. Memory
  profilers attribute this cache to the app; a plateau at the cap is expected and evictable, not a
  leak. Lower the cap with [`setMemoryCacheLimit`](#setmemorycachelimitbytes), use `cache: 'disk'`
  or `cache: 'none'` on images you won't show again soon, and `clearCache()` to drop everything.
- **Coming from a setup with no decoded-image cache** (e.g. loading files you downloaded
  yourself)? Steady-state RAM will read higher here *by design*: after screens unmount, the cache
  keeps their bitmaps around for instant re-display. For the old memory profile with the
  pipeline's features intact, pass `cache: 'disk'` on your requests or call
  `setMemoryCacheLimit(0)` once — RAM then holds only the images currently referenced, and
  re-displays decode from the disk cache (cheap, since decodes are subsampled to the target size).
- **Android + `Image.dispose()`:** only call `dispose()` on images loaded with `cache: 'disk'` /
  `cache: 'none'` (or with the memory cache disabled). With the memory cache on, the returned
  image shares its bitmap with the cache, and disposing recycles a bitmap the cache may serve
  again. Without `dispose()`, images are freed by the JS garbage collector — their bitmap size is
  reported to it, so unreferenced images do get collected under pressure.


## Coming from the React Native version

| `react-native-nitro-image-pipeline` | `nitro-ui-image-pipeline` |
|---|---|
| `NitroImagePipeline.loadImage(...)` etc. | Unchanged call sites; `NitroImagePipeline` is now a class of static methods |
| `Image` from `react-native-nitro-image` | `Image` from `nitro-ui-renderer` |
| `<NativePipelineImage>` | `<PipelineImage>` — the one component is now the native-driven one |
| `<PipelineImage>` (measured in JS, `style`) | `<PipelineImage>` (measured natively, `layout`); a `style` border radius is no longer copied into the bitmap — pass `cornerRadius` |
| `createImageLoader` / `usePipelineImageLoader` | `createPipelineImageLoader(url, options)` — pixel units, no view measurement. NitroUI's `ImageLoader` cannot be implemented natively by a module, which is why the native-driven path became a view |
| `require('./photo.jpg')` sources, `resolveImageUrl` | Not supported: `url` is a string. NitroUI imports assets as its own `ImageResource`s, which the renderer's `<Image>` takes directly |
| `resizeForStyle`, `cornerRadiusForStyle` | Removed with `StyleSheet`. `resizeForLayout(width, height, displayScale)` remains |
| Animating with `react-native-reanimated` | Use NitroUI's own animation and gesture APIs on the view |

The pipeline itself is unchanged: the same Nuke and Coil configuration, the same processors and
cache keys, the same resize geometry and the same blur kernel on both platforms.

On Android the module no longer declares the `INTERNET` permission or pulls in Play Services
Cronet: NitroUI apps already have the permission, and the runtime ships an embedded Cronet that the
module's HTTP/3 stack now uses.

## Development

```bash
bun install
bun run codegen      # regenerate nitrogen/generated after changing a spec
bun run lint && bun run typecheck

cd example
bun run nitro-ui prepare   # resolve NitroUI and this module into example/.nitro
bun run ios          # or: bun run android
bun run test:ios     # nitro-ui-harness suites in example/__tests__
```

## Contributing

Pull requests are welcome. For major changes, please open an issue first to discuss what you would like to change.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Install dependencies (root + example workspace)
bun install

# Type-check TypeScript
bun run typecheck

# Lint + check formatting (oxlint + oxfmt)
bun run lint

# Auto-fix lint issues and format
bun run lint:fix

# Run codegen (nitrogen → nitrogen/generated)
bun run codegen

# Codegen + typecheck
bun run build

# Verify both blur kernels agree (macOS + Xcode; runs in the iOS CI job)
bun run verify:blur

# Clean all generated/build artifacts
bun run clean
```

For the example app:
```bash
cd example
bun run nitro-ui prepare   # resolves NitroUI + this module into example/.nitro
bun run ios                # or bun run android
bun run test:ios           # nitro-ui-harness suites in example/__tests__ (or test:android)
```

## Architecture

This is a module for [NitroUI](https://github.com/margelo/nitro-ui) — **not React Native**. NitroUI
renders UIKit / Android views with React and runs Nitro v1 (`nitro-core`) in its `bare`
environment. There is no podspec, no Gradle library module and no autolinking package: the NitroUI
CLI (`nitro-ui prepare`) discovers the module among the app's dependencies by its `nitro.json`
(`"environment": "bare"`), runs nitrogen, and compiles the module's sources into the app.

### Layer Stack

```
TypeScript specs (src/specs/*.nitro.ts — `export declare class X extends HybridObject`)
       ↓  [nitrogen codegen]
nitrogen/generated/   ← NEVER edit these files manually (committed; CI checks they are current)
  ├── shared/c++/        ← cross-platform C++ specs
  ├── shared/javascript/ ← the `#nitro/*` modules the specs re-export
  ├── apple/             ← Swift protocols + C++ ↔ Swift bridge
  └── android/           ← Kotlin abstract classes + JNI bindings
       ↓  [implement]
ios/*.swift                    ← built by SwiftPM from Package.swift
android/src/main/java/**/*.kt  ← compiled inside the NitroUI runtime's Gradle module
android/src/main/cpp/*.cpp     ← compiled into the static lib `NitroImagePipeline`
```

There is no JS build step: `package.json` exports `src/index.ts` directly and the app's bundler
compiles it.

### How the native side is wired

- **iOS**: `Package.swift` owns the targets. The CLI evaluates it from
  `.nitro/native/app-nitroimagepipeline` in the app, next to the SDK's packages — hence the sibling
  `../nitro-core` / `../nitro-ui-renderer` path dependencies. Nuke is a SwiftPM dependency there.
- **Android**: `android/build.gradle` is only a `dependencies {}` block applied to the runtime's
  library module (Kotlin 2.2, minSdk 26). `android/nitro-ui.cmake` is included after the module's
  static library is defined; it links `jnigraphics` and keeps the blur's JNI symbol alive in the
  final shared library (`-Wl,-u,...`) — nothing calls `System.loadLibrary` for the module.
  `nitroUI.android.activityInitializer` in `package.json` names `NitroImagePipelineModule`, which
  warms the Coil loader up when the activity is created.
- The module must resolve the same `nitro-core` / `nitrogen` version as the NitroUI SDK; both are
  pinned exactly in `package.json`. `nitro-core` is a regular **dependency**, not a peer — as in
  the SDK's own packages (`nitro-ui-renderer`, `nitro-ui-glass`). As a `*` peer, apps (which never
  list `nitro-core`) got npm's `latest` (0.x) and `nitro-ui prepare` refused it; a `>=` range can
  overshoot to a newer nightly. `nitro-ui-renderer` is peered as `~0.5.0` so an SDK that moves
  `nitro-core` fails at install; bumping the SDK means bumping both pins and releasing.

### Development Workflow

1. **Modify a spec** in `src/specs/*.nitro.ts`
2. **Run codegen**: `bun run codegen` — regenerates all bridge code in `nitrogen/`
3. **Implement native**: update the Swift and Kotlin `Hybrid*` classes to match
4. **Typecheck**: `bun run typecheck`, then build the example app

### Key Files

| File | Purpose |
|------|---------|
| `src/specs/NitroImagePipeline.nitro.ts` | API contract of the pipeline — a class of **static** methods (`loadImage`, `preLoadImage(s)`, `gaussianBlur`, `setMemoryCacheLimit`, `clearCache`) |
| `src/specs/PipelineImageView.nitro.ts` | The native view's spec (`extends View` from `nitro-ui-renderer/hybrids`). Its bitmap radius is `bitmapCornerRadius` because `View` already has `cornerRadius` |
| `src/types/*.ts` | The option types nitrogen generates structs/enums for (`Options`, `ResizeOptions`, `ResizeFit`, `CornerRadii`, `CacheOption`) |
| `src/PipelineImage.ts` | `registerView('PipelineImage', …)` — maps React props onto the native view; its `blur`/`cornerRadius` are in points |
| `src/useImage.ts` | Hook; `enabled` defers loading |
| `src/createPipelineImageLoader.ts` | Wraps `loadImage` in the renderer's `ImageLoader` (pixel units, no measurement) |
| `src/resizeForLayout.ts` | Points → bitmap-pixel `resize` helper |
| `src/index.ts` | Library entry point — re-exports only |
| `ios/HybridNitroImagePipeline.swift` / `android/.../HybridNitroImagePipeline.kt` | The pipeline: Nuke / Coil setup, request building, caches. Returns the renderer's `HybridImage` |
| `ios/HybridPipelineImageView.swift` / `android/.../HybridPipelineImageView.kt` | The native view: loads at its laid-out size on attach, reloads on resize, cancels on detach; props are points, converted to pixels natively; identical requests are deduplicated by a signature |
| `ios/PipelineUIImageView.swift` | `UIImageView` subclass that reports window and size changes to the hybrid |
| `android/.../ViewportTracker.kt` | Android only: one scroll, layout and pre-draw listener per window that tells a view when it goes far off-screen or is hidden with its screen (release) and when it comes near or is shown again (reload); moves by a transform alone are re-checked within `DRAW_CHECK_DELAY_MS` of the drawn frame |
| `android/.../NitroImagePipelineModule.kt` | `NitroActivityInitializer` that warms the image loader |
| `ios/GaussianBlur.swift` | iOS blur kernel (Accelerate) — no UIKit/Nuke, so `scripts/verify-blur.swift` can compile it on the host |
| `ios/GaussianBlurProcessor.swift` | UIImage + Nuke `ImageProcessing` plumbing around that kernel |
| `scripts/verify-blur.swift` | Host-side blur checks, run by `bun run verify:blur` and in CI |
| `android/src/main/cpp/GaussianBlur.cpp` (+ `include/GaussianBlur.hpp`) | Android blur kernel (C++, no JNI/Android headers) — a port of the iOS one, so `scripts/verify-blur.swift` can compile it on the host too |
| `android/.../transform/BlurTransformation.kt` | Coil `Transformation` around that kernel, via the JNI entry point in `android/src/main/cpp/GaussianBlurJni.cpp` |
| `ios/FitResizeProcessor.swift` / `android/.../transform/FitGeometry.kt` + `ResizeTransformation.kt` | The `resize.fit` geometry (see below); the default `cover` stays on Nuke's / the original Coil path so its bytes and cache keys never change |
| `android/.../transform/PipelineRoundedCornersTransformation.kt` | Rounds at the bitmap's own size (a port of `ios/RoundedCornersProcessor.swift`) for the non-default fits — Coil's own transformation scale-fills to the request size |
| `ios/RoundedCornersProcessor.swift` | Per-corner radii for Nuke, clipped through a hand-built path |
| `Package.swift` | SwiftPM manifest for the iOS side (see above) |
| `android/build.gradle` / `android/nitro-ui.cmake` | Android dependencies and CMake hook (see above) |
| `nitro.json` | Nitrogen config — `environment: bare`, namespace, module names |
| `example/` | NitroUI example app (scaffolded by `create-nitro-ui`); `example/__tests__/*.harness.ts(x)` run inside it via `nitro-ui test`, against `scripts/fixture-server.ts` (listed in `example/app.json`) |
| `.oxlintrc.json` / `.oxfmtrc.json` | Lint and format config (oxlint + oxfmt) |
| `lefthook.yml` | Git hooks — pre-commit formats/lints staged files, pre-push runs the full checks |
| `.swiftlint.yml` | SwiftLint config (excludes `nitrogen/generated`, `.nitro`) |

### NitroUI constraints worth knowing

- The renderer's `ImageLoader` and `ImageView` are closed, concrete classes — a module cannot
  implement its own native `ImageLoader`. That is why the native-driven path is a view
  (`PipelineImageView`) and `createPipelineImageLoader` is only a JS closure around `loadImage`.
- Hybrid views conform to the renderer's `View` (iOS: `layoutNode`, `parentReference`,
  `gestureRecognizers`, `view`; Android: `NativeView` + `ViewOperations by ViewState`).
- Nitro v1 native APIs differ from React Native's Nitro: Swift `any Promise<T>` / `RuntimeError`,
  Kotlin statics on `companion object : XSpec.Companion`, `Callback<…>.callAndForget(…)`.

### Resize geometry is a cross-platform contract

`resize.fit` (`cover` | `contain` | `stretch` | `center`, mirroring nitro-image's `resizeMode`) and
`allowUpscale` produce the same bitmap size on both platforms from one formula, written out in
`ios/FitResizeProcessor.swift`, `android/.../transform/FitGeometry.kt` and — the copy the harness
checks both against — `example/__tests__/fit-geometry.ts`. Keep the three identical, including the
rounding and the order of the divisions. The default (`cover` + upscale) deliberately does **not**
go through that code: it stays on Nuke's `ImageProcessors.Resize` and the original
`ResizeTransformation` branch so its output and cache keys are unchanged from before `fit` existed.
`center` skips the thumbnail decode / Coil subsampling (it must see the source's own pixels),
`contain` decodes aspect-fit / `Scale.FIT` so the decode is bounded near the produced size rather
than the box; `cover` and `stretch` decode aspect-fill / `Scale.FILL` (bounded by the box's fill
scale, i.e. up to full size when the aspect ratios differ sharply — `stretch` needs that scale to
keep its less-shrunk axis from being resampled up, and `cover` has always decoded this way), and
the non-default fits use `Precision.INEXACT` on Android so Coil never upscales the decode.
On iOS the view re-wraps the loaded image with the display scale so `.center` draws one
bitmap pixel per device pixel, as Android's `ScaleType.CENTER` does.

### Blur is a cross-platform contract

`blur` (and `gaussianBlur`'s `radius`) is the **standard deviation (sigma) of the Gaussian, in
source-image pixels**, and the two platforms are calibrated to agree on it. Neither side may pass
the value to its native blur unchanged:

- iOS (`ios/GaussianBlur.swift`) runs three `vImageBoxConvolve_ARGB8888` passes whose widths are
  solved for the requested sigma. `CIGaussianBlur` is deliberately not used — its `inputRadius`
  measures ≈ `1.18 × sigma` and it fades image borders.
- Android (`android/src/main/cpp/GaussianBlur.cpp`) is a port of that kernel: the same
  `boxSizes(forSigma:)` search and the same three passes, each a separable box that rounds to 8 bits
  once, run in place on the `ARGB_8888` bitmap through `AndroidBitmap_lockPixels`. There is no
  RenderScript, no radius cap and no downscaling.

Both clamp at the edges rather than sampling past them: vImage via `kvImageEdgeExtend`, the C++
kernel by clamping the sample coordinate. That is what keeps blurred images from fading out at their
borders.

Changing either kernel means re-checking both against the same sigma — `bun run verify:blur`
compiles both kernels for the host and asserts they pick the same box widths, measure the same sigma
and produce byte-identical output on the same image.

### Nitro Concepts

- **HybridObject**: The core native object type. The spec TypeScript class defines its shape; generated code creates the bridge; native classes implement the actual logic.
- **nitrogen**: CLI code generator that reads the `.nitro.ts` specs and outputs platform-specific bridge code. Run via `bun run codegen`; the NitroUI CLI also runs it during `nitro-ui prepare`.
- **nitro-core**: Nitro v1's runtime, provided by the NitroUI SDK.

## Git Hooks

`bun install` installs [lefthook](https://lefthook.dev) hooks automatically.

- **pre-commit** (staged files only): `oxfmt` and `ktfmt` format and re-stage; `oxlint --deny-warnings` and `swiftlint --strict` block the commit on failure.
- **pre-push**: the above across the whole repo, plus `tsc --noEmit`.

`ktfmt` and `swiftlint` are not npm packages — install them with `brew install ktfmt swiftlint`. Jobs needing a missing tool are skipped, not failed. Bypass a run with `LEFTHOOK=0 git commit`.

Kotlin uses ktfmt's default **Meta** style (2-space blocks, 4-space continuations), which is what the existing sources already follow.

## Requirements

- A NitroUI app (`nitro-ui-renderer` 0.5.x); building it needs Xcode 27 / Swift 6.4 (iOS) and NDK 29.0.14206865, JDK 17 (Android)
- Bun (package manager)
- ktfmt + swiftlint for the native lint hooks (`brew install ktfmt swiftlint`)

## Release

Uses `semantic-release` with conventional commits on `main` branch. Running `bun run release` will version, publish to npm, and update CHANGELOG.md automatically.

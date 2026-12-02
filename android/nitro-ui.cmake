# Included by the NitroUI runtime build after it has created this module's static library
# (NitroImagePipeline) from nitrogen's sources plus android/src/main/cpp/*.cpp.

# AndroidBitmap_lockPixels, for the blur.
target_link_libraries(NitroImagePipeline jnigraphics log)

# Kotlin finds the blur through JNI's by-name lookup, so nothing in the runtime library refers to
# it and the linker would leave its object file in the archive. Ask for the symbol by name.
target_link_options(NitroUIRuntime PRIVATE
  "-Wl,-u,Java_com_margelo_nitro_nitroimagepipeline_transform_BlurTransformation_nativeBlur")

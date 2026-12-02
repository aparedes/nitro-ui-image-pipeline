/**
 * Which of the pipeline's caches a request may read and write — see
 * `Options.cache`. `'memory'` skips the disk cache, `'disk'` skips
 * the in-memory cache of decoded bitmaps, `'none'` skips both. Leaving it
 * unset uses both.
 */
export type CacheOption = 'memory' | 'disk' | 'none';

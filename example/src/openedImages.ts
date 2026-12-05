import type { Image } from 'nitro-ui-renderer/hybrids';

/**
 * Images loaded for a photo screen that is about to open, by shared element id.
 * Kept out of the route params, which have to stay serializable.
 */
export const openedImages = new Map<string, Image>();

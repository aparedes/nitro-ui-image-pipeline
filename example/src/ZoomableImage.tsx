import { NitroImagePipeline } from 'nitro-ui-image-pipeline';
import {
  SharedElement,
  type StackNavigationProp,
  useNavigation,
} from 'nitro-ui-navigation';
import { TapGestureRecognizer } from 'nitro-ui-renderer';
import { type ReactElement, useMemo } from 'react';

import { openedImages } from './openedImages';
import type { RootParams } from './routes';

// Shared by all thumbnails: tapping a second one while the first is still
// loading must not push two screens.
let isOpening = false;

/** A thumbnail that opens full screen when tapped. */
export function ZoomableImage({
  id,
  url,
  title,
  children,
}: RootParams['Photo'] & { children: ReactElement }) {
  const navigation =
    useNavigation<StackNavigationProp<RootParams, 'Gallery'>>();

  const gestures = useMemo(() => {
    const open = async () => {
      if (isOpening) return;
      isOpening = true;
      try {
        // Load before navigating: the transition needs pixels in the
        // destination from its first frame.
        openedImages.set(id, await NitroImagePipeline.loadImage(url));
        navigation.navigate('Photo', { id, url, title });
      } catch (error) {
        console.error(error);
      } finally {
        isOpening = false;
      }
    };
    const tap = new TapGestureRecognizer();
    tap.onTap = () => {
      open().catch(console.error);
    };
    return [tap];
  }, [navigation, id, url, title]);

  return (
    <SharedElement
      id={id}
      gestureRecognizers={gestures}
      layout={{ alignSelf: 'flex-start' }}
    >
      {children}
    </SharedElement>
  );
}

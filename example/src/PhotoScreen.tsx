import { SharedElement } from 'nitro-ui-navigation';
import { Image, View } from 'nitro-ui-renderer';
import { useState } from 'react';

import { openedImages } from './openedImages';
import type { RootParams } from './routes';

/** One photo, uncropped and as large as the screen allows. */
export function PhotoScreen({
  route: { params },
}: {
  route: { params: RootParams['Photo'] };
}) {
  const [image] = useState(() => openedImages.get(params.id));

  return (
    <View
      style={{ background: 'white' }}
      layout={{ flex: 1, justifyContent: 'center' }}
    >
      {image !== undefined && (
        // The element takes the photo's own shape, so the transition lands on
        // the picture itself rather than on a letterboxed screen-sized view.
        <SharedElement id={params.id}>
          <Image
            image={image}
            layout={{ width: '100%', aspectRatio: image.width / image.height }}
          />
        </SharedElement>
      )}
    </View>
  );
}

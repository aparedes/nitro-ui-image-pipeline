import {
  NitroImagePipeline,
  PipelineImage,
  type ResizeFit,
  useImage,
} from 'nitro-ui-image-pipeline';
import { createStackNavigator, NavigationContainer } from 'nitro-ui-navigation';
import {
  Appearance,
  Image,
  ScrollView,
  ScrollViewContent,
  Text,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer';
import { useEffect, useState } from 'react';

import { PhotoScreen } from './PhotoScreen';
import type { RootParams } from './routes';
import { ZoomableImage } from './ZoomableImage';

// Thumbnails and the full-screen view share one URL, so opening a photo decodes
// it from the disk cache instead of downloading it again.
const photo = (seed: number, size = 1200) =>
  `https://picsum.photos/seed/pipeline-${seed}/${size}/${size}`;

const GRID = Array.from({ length: 60 }, (_, index) => photo(index));
const FITS: ResizeFit[] = ['cover', 'contain', 'stretch', 'center'];
const WIDE = 'https://picsum.photos/seed/pipeline-wide/1600/800';

function Heading({ children }: { children: string }) {
  return (
    <Text
      fontSize={20}
      fontWeight="semibold"
      layout={{ marginTop: 24, marginBottom: 8 }}
    >
      {children}
    </Text>
  );
}

/** The fully native path: the view measures itself and loads at that size. */
function NativeViews() {
  const [status, setStatus] = useState('loading…');
  return (
    <View>
      <Heading>PipelineImage</Heading>
      <View layout={{ flexDirection: 'row', gap: 12 }}>
        <ZoomableImage id="plain" url={photo(1)} title="PipelineImage">
          <PipelineImage
            url={photo(1)}
            layout={{ width: 100, height: 100 }}
            onLoad={(width, height) => setStatus(`${width}×${height} px`)}
            onError={(message) => setStatus(message)}
          />
        </ZoomableImage>
        <ZoomableImage id="blur" url={photo(1)} title="blur">
          <PipelineImage
            url={photo(1)}
            blur={6}
            layout={{ width: 100, height: 100 }}
          />
        </ZoomableImage>
        <ZoomableImage id="corners" url={photo(1)} title="cornerRadius">
          <PipelineImage
            url={photo(1)}
            cornerRadius={{
              topLeft: 32,
              topRight: 4,
              bottomLeft: 4,
              bottomRight: 32,
            }}
            layout={{ width: 100, height: 100 }}
          />
        </ZoomableImage>
      </View>
      <Text color={0x666666ff} layout={{ marginTop: 4 }}>
        {`first bitmap: ${status}`}
      </Text>
    </View>
  );
}

function ResizeModes() {
  return (
    <View>
      <Heading>resizeMode</Heading>
      <View layout={{ flexDirection: 'row', gap: 8 }}>
        {FITS.map((fit) => (
          <View key={fit} layout={{ alignItems: 'center' }}>
            <ZoomableImage id={`fit-${fit}`} url={WIDE} title={fit}>
              <PipelineImage
                url={WIDE}
                resizeMode={fit}
                style={{ background: 0xe5e5eaff }}
                layout={{ width: 80, height: 80 }}
              />
            </ZoomableImage>
            <Text fontSize={12} color={0x666666ff}>
              {fit}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The JS path: `useImage` hands an `Image` to the renderer's own view. */
function HookImage() {
  const { image, error } = useImage({
    url: photo(2),
    resize: { width: 300, height: 300 },
    cornerRadius: 48,
  });
  return (
    <View>
      <Heading>useImage</Heading>
      {error === undefined ? (
        <ZoomableImage id="hook" url={photo(2)} title="useImage">
          <Image image={image} layout={{ width: 100, height: 100 }} />
        </ZoomableImage>
      ) : (
        <Text color="red">{error.message}</Text>
      )}
    </View>
  );
}

function Grid() {
  return (
    <View>
      <Heading>60 images</Heading>
      <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {GRID.map((url, index) => (
          <ZoomableImage
            key={url}
            id={`grid-${index}`}
            url={url}
            title={`Photo ${index + 1}`}
          >
            <PipelineImage
              url={url}
              style={{ cornerRadius: 8, background: 0xe5e5eaff }}
              layout={{ width: 84, height: 84 }}
            />
          </ZoomableImage>
        ))}
      </View>
    </View>
  );
}

function GalleryScreen() {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    NitroImagePipeline.preLoadImages(GRID.slice(0, 12)).catch(console.error);
  }, []);

  return (
    <ScrollView style={{ background: 'white' }}>
      <ScrollViewContent
        layout={{
          // The stack's navigation bar already clears the top inset.
          paddingTop: 16,
          paddingBottom: insets.bottom + 16,
          paddingHorizontal: 16,
        }}
      >
        <NativeViews />
        <ResizeModes />
        <HookImage />
        <Grid />
      </ScrollViewContent>
    </ScrollView>
  );
}

const Stack = createStackNavigator<RootParams>();

export function App() {
  // The example's colors are designed for light mode, the native bars included.
  useEffect(() => {
    Appearance.setColorScheme('light');
  }, []);

  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen
          name="Gallery"
          component={GalleryScreen}
          options={{ title: 'Nitro Image Pipeline' }}
        />
        <Stack.Screen
          name="Photo"
          component={PhotoScreen}
          options={({ route }) => ({
            title: route.params.title,
            sharedElementId: route.params.id,
          })}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

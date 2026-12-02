import {
  NitroImagePipeline,
  PipelineImage,
  type ResizeFit,
  useImage,
} from 'nitro-ui-image-pipeline';
import {
  Image,
  ScrollView,
  Text,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer';
import { useEffect, useState } from 'react';

const photo = (seed: number, size = 600) =>
  `https://picsum.photos/seed/pipeline-${seed}/${size}/${size}`;

const GRID = Array.from({ length: 60 }, (_, index) => photo(index, 400));
const FITS: ResizeFit[] = ['cover', 'contain', 'stretch', 'center'];
const WIDE = 'https://picsum.photos/seed/pipeline-wide/800/400';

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
        <PipelineImage
          url={photo(1)}
          layout={{ width: 100, height: 100 }}
          onLoad={(width, height) => setStatus(`${width}×${height} px`)}
          onError={(message) => setStatus(message)}
        />
        <PipelineImage
          url={photo(1)}
          blur={6}
          layout={{ width: 100, height: 100 }}
        />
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
            <PipelineImage
              url={WIDE}
              resizeMode={fit}
              style={{ background: 0xe5e5eaff }}
              layout={{ width: 80, height: 80 }}
            />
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
        <Image image={image} layout={{ width: 100, height: 100 }} />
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
        {GRID.map((url) => (
          <PipelineImage
            key={url}
            url={url}
            style={{ cornerRadius: 8, background: 0xe5e5eaff }}
            layout={{ width: 84, height: 84 }}
          />
        ))}
      </View>
    </View>
  );
}

export function App() {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    NitroImagePipeline.preLoadImages(GRID.slice(0, 12)).catch(console.error);
  }, []);

  return (
    <ScrollView style={{ background: 'white' }}>
      <View
        layout={{
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
          paddingHorizontal: 16,
        }}
      >
        <Text fontSize={28} fontWeight="bold">
          Nitro Image Pipeline
        </Text>
        <NativeViews />
        <ResizeModes />
        <HookImage />
        <Grid />
      </View>
    </ScrollView>
  );
}

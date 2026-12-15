import type { Entry } from '../store';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { color } from '../ui';
import { photoSource, previewRatio, type EntryPhoto } from './entryPhotos';

const GAP = 8;
const MAX_SIDE_INSET = 28;

export function JournalPhotoPeek({
  photos,
  onOpen,
  preview,
}:
  | { preview: Entry; photos?: never; onOpen?: never }
  | {
      preview?: Entry;
      photos: EntryPhoto[];
      onOpen: (index: number) => void;
    }) {
  const [width, setWidth] = useState(0);
  const count = photos?.length ?? preview?.photoCount ?? 0;
  if (!count) return null;

  function card(
    photo: EntryPhoto | undefined,
    index: number,
    sizing: { width: number | '100%'; aspectRatio: number },
  ) {
    if (!photo || !onOpen)
      return (
        <View
          key={index}
          style={[styles.card, sizing]}
          accessible
          accessibilityLabel="사진 불러오는 중"
        />
      );
    return (
      <Pressable
        key={photo.id}
        accessibilityRole="button"
        accessibilityLabel={`사진 ${index + 1} 크게 보기`}
        onPress={() => onOpen(index)}
        style={[styles.card, sizing]}
      >
        <Image
          source={photoSource(photo)}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      </Pressable>
    );
  }

  const aspectRatio = preview
    ? photos
      ? previewRatio(photos)
      : (preview.photoRatio ?? 1)
    : count === 1 && photos
      ? Math.max(1, previewRatio(photos))
      : 1.35;
  if (count === 1) {
    return card(photos?.[0], 0, { width: '100%', aspectRatio });
  }

  const sideInset = Math.min(MAX_SIDE_INSET, width * 0.09);
  const cardWidth = width - sideInset * 2;
  return (
    <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {cardWidth > 0 && (
        <ScrollView
          horizontal
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardWidth + GAP}
          decelerationRate="fast"
          contentContainerStyle={[
            styles.track,
            { paddingHorizontal: sideInset },
          ]}
        >
          {Array.from({ length: count }, (_, index) =>
            card(photos?.[index], index, {
              width: cardWidth,
              aspectRatio,
            }),
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { gap: GAP },
  card: { borderRadius: 14, overflow: 'hidden', backgroundColor: color.pale },
});

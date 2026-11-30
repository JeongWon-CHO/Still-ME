import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { color } from '../ui';
import { photoSource, type EntryPhoto } from './entryPhotos';

const GAP = 8;
const MAX_SIDE_INSET = 28;

export function JournalPhotoPeek({
  photos,
  onOpen,
}: {
  photos: EntryPhoto[];
  onOpen: (index: number) => void;
}) {
  const [width, setWidth] = useState(0);
  if (!photos.length) return null;

  function card(
    photo: EntryPhoto,
    index: number,
    sizing: { width: number | '100%'; aspectRatio: number },
  ) {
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

  if (photos.length === 1) {
    return card(photos[0], 0, {
      width: '100%',
      aspectRatio: Math.max(1, photos[0].width / photos[0].height),
    });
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
          {photos.map((photo, index) =>
            card(photo, index, { width: cardWidth, aspectRatio: 1.35 }),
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

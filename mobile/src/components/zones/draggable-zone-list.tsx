import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { ZoneCard } from '@/components/zones/zone-card';
import { spacing } from '@/theme';
import type { Zone, ZoneId } from '@/types/domain';
import { computeSiblingShift, computeTargetIndex, reorderList } from '@/utils/zone-order';

const DEFAULT_CARD_HEIGHT = 104;
const CARD_GAP = spacing.md;
const LONG_PRESS_MS = 240;

type DragState = {
  fromIndex: number;
  targetIndex: number;
} | null;

type DraggableZoneListProps = {
  zones: Zone[];
  now: number;
  liveChannels: number[];
  simulated: boolean;
  onPressZone: (zone: Zone) => void;
  onEditZone: (zone: Zone) => void;
  onDeleteZone: (zone: Zone) => void;
  onReorder: (zoneIds: ZoneId[]) => void;
  onDraggingChange?: (dragging: boolean) => void;
};

/**
 * Zone Monitor list supporting hold-and-drag reordering with an iOS-style jiggle/shake
 * animation while holding and smooth spring slot shifting for sibling cards.
 */
export function DraggableZoneList({
  zones,
  now,
  liveChannels,
  simulated,
  onPressZone,
  onEditZone,
  onDeleteZone,
  onReorder,
  onDraggingChange,
}: DraggableZoneListProps) {
  const [dragState, setDragState] = useState<DragState>(null);
  const [cardHeight, setCardHeight] = useState(DEFAULT_CARD_HEIGHT);
  const stride = cardHeight + CARD_GAP;

  const startDrag = (index: number) => {
    setDragState({ fromIndex: index, targetIndex: index });
    onDraggingChange?.(true);
  };

  const updateDrag = (fromIndex: number, translationY: number) => {
    const nextTarget = computeTargetIndex(fromIndex, translationY, stride, zones.length);
    setDragState((current) =>
      current && current.targetIndex !== nextTarget ? { ...current, targetIndex: nextTarget } : current,
    );
  };

  const finishDrag = (fromIndex: number, translationY: number, committed: boolean) => {
    const targetIndex = computeTargetIndex(fromIndex, translationY, stride, zones.length);
    setDragState(null);
    onDraggingChange?.(false);
    if (committed && targetIndex !== fromIndex) {
      const nextOrder = reorderList(zones, fromIndex, targetIndex);
      onReorder(nextOrder.map((item) => item.id));
    }
  };

  return (
    <View style={styles.list}>
      {zones.map((zone, index) => (
        <DraggableZoneRow
          key={zone.id}
          zone={zone}
          index={index}
          now={now}
          canDrag={zones.length > 1}
          liveChannel={Boolean(!simulated && liveChannels.includes(zone.sensorChannel))}
          dragState={dragState}
          stride={stride}
          onMeasure={index === 0 ? setCardHeight : undefined}
          onPress={() => onPressZone(zone)}
          onEdit={() => onEditZone(zone)}
          onDelete={() => onDeleteZone(zone)}
          onStartDrag={startDrag}
          onUpdateDrag={updateDrag}
          onFinishDrag={finishDrag}
        />
      ))}
    </View>
  );
}

type DraggableZoneRowProps = {
  zone: Zone;
  index: number;
  now: number;
  canDrag: boolean;
  liveChannel: boolean;
  dragState: DragState;
  stride: number;
  onMeasure?: (height: number) => void;
  onPress: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onStartDrag: (index: number) => void;
  onUpdateDrag: (fromIndex: number, translationY: number) => void;
  onFinishDrag: (fromIndex: number, translationY: number, committed: boolean) => void;
};

function DraggableZoneRow({
  zone,
  index,
  now,
  canDrag,
  liveChannel,
  dragState,
  stride,
  onMeasure,
  onPress,
  onEdit,
  onDelete,
  onStartDrag,
  onUpdateDrag,
  onFinishDrag,
}: DraggableZoneRowProps) {
  const isAnyDragging = dragState !== null;
  const isActive = dragState?.fromIndex === index;
  const shiftTarget = dragState ? computeSiblingShift(index, dragState.fromIndex, dragState.targetIndex, stride) : 0;

  const dragY = useSharedValue(0);
  const shiftY = useSharedValue(0);
  const scale = useSharedValue(1);
  const shakeDeg = useSharedValue(0);

  // Smoothly slide sibling cards up/down to open space for the dragged card.
  useEffect(() => {
    shiftY.value = isAnyDragging
      ? withSpring(shiftTarget, { damping: 20, stiffness: 260, mass: 0.7 })
      : 0;
  }, [isAnyDragging, shiftTarget, shiftY]);

  // Shake / jiggle animation while holding and dragging.
  useEffect(() => {
    if (!isAnyDragging) {
      cancelAnimation(shakeDeg);
      shakeDeg.value = withTiming(0, { duration: 120 });
      scale.value = withTiming(1, { duration: 140 });
      return;
    }

    const angle = isActive ? 1.5 : 0.85;
    const direction = index % 2 === 0 ? 1 : -1;
    const halfCycleMs = isActive ? 68 : 82;

    scale.value = withSpring(isActive ? 1.03 : 0.99, { damping: 18, stiffness: 260 });
    shakeDeg.value = withRepeat(
      withSequence(
        withTiming(angle * direction, { duration: halfCycleMs, easing: Easing.inOut(Easing.sin) }),
        withTiming(-angle * direction, { duration: halfCycleMs * 2, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: halfCycleMs, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
  }, [index, isActive, isAnyDragging, scale, shakeDeg]);

  const pan = Gesture.Pan()
    .enabled(canDrag)
    .activateAfterLongPress(LONG_PRESS_MS)
    .runOnJS(true)
    .onStart(() => {
      dragY.value = 0;
      onStartDrag(index);
    })
    .onUpdate((event) => {
      dragY.value = event.translationY;
      onUpdateDrag(index, event.translationY);
    })
    .onEnd((event) => {
      const finalY = event.translationY;
      dragY.value = 0;
      onFinishDrag(index, finalY, true);
    })
    .onFinalize((_event, success) => {
      if (!success) {
        dragY.value = 0;
        if (isActive) onFinishDrag(index, 0, false);
      }
    });

  const animatedStyle = useAnimatedStyle(() => ({
    zIndex: isActive ? 20 : 1,
    elevation: isActive ? 10 : 0,
    transform: [
      { translateY: isActive ? dragY.value : shiftY.value },
      { scale: scale.value },
      { rotateZ: `${shakeDeg.value}deg` },
    ],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.row, animatedStyle]}
        onLayout={
          onMeasure
            ? (event) => {
                const measured = Math.round(event.nativeEvent.layout.height);
                if (measured > 40) onMeasure(measured);
              }
            : undefined
        }>
        <ZoneCard
          zone={zone}
          now={now}
          liveChannel={liveChannel}
          onPress={onPress}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: CARD_GAP,
  },
  row: {
    position: 'relative',
  },
});

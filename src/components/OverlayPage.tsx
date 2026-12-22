import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { DUR, FLICK, glideMs, timing } from '../motion';
import { C } from '../theme';

type Props = {
  /** Pages slide in from the right; Music rises from the bottom. */
  from: 'right' | 'bottom';
  /** Swipe from the left edge (or pull the top of a bottom page down) to close it. */
  swipe: boolean;
  /** Set by the app when the page should slide away. */
  closing: boolean;
  /** You swiped it away: ask the app to close it. */
  onSwipeClose: () => void;
  /** Finished sliding in. */
  onShown: () => void;
  /** Finished sliding away: the app can remove it. */
  onGone: () => void;
  children: React.ReactNode;
};

/**
 * A full-screen page on top of the tabs. It glides in when opened and glides away when closed,
 * on iOS's own animation thread, so it stays smooth even while the page is loading.
 */
export default function OverlayPage({ from, swipe, closing, onSwipeClose, onShown, onGone, children }: Props) {
  const { width, height } = useWindowDimensions();
  const full = from === 'right' ? width : height;
  // How far the page is pushed off screen: full = hidden, 0 = in place.
  const pos = useSharedValue(full);
  const start = useSharedValue(0);

  // Slide in.
  useEffect(() => {
    pos.value = withTiming(0, timing(DUR.base), (done) => {
      if (done) runOnJS(onShown)();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Slide away (from wherever it is: a swipe may have taken it most of the way already).
  useEffect(() => {
    if (!closing) return;
    pos.value = withTiming(full, timing(glideMs(full - pos.value, 0) || 1), (done) => {
      if (done) runOnJS(onGone)();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const horizontal = from === 'right';
  // Only from the left edge (or the top of a bottom page), so it never fights maps, lists or sliders.
  const base = horizontal
    ? Gesture.Pan().hitSlop({ left: 0, width: 28 }).activeOffsetX(10).failOffsetY([-20, 20])
    : Gesture.Pan().hitSlop({ top: 0, height: 90 }).activeOffsetY(10).failOffsetX([-20, 20]);
  const pan = base
    .enabled(swipe && !closing)
    .onStart(() => {
      start.value = pos.value;
    })
    .onUpdate((e) => {
      const moved = horizontal ? e.translationX : e.translationY;
      pos.value = Math.max(0, Math.min(full, start.value + moved));
    })
    .onEnd((e) => {
      const v = horizontal ? e.velocityX : e.velocityY;
      const close = v > FLICK ? true : v < -FLICK ? false : pos.value > full / 2;
      const to = close ? full : 0;
      pos.value = withTiming(to, timing(glideMs(to - pos.value, v) || 1), (done) => {
        if (done && close) runOnJS(onSwipeClose)();
      });
    });

  const style = useAnimatedStyle(() => ({
    transform: horizontal ? [{ translateX: pos.value }] : [{ translateY: pos.value }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        pointerEvents={closing ? 'none' : 'auto'}
        style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }, style]}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

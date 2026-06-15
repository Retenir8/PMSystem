import { onBeforeUnmount, ref, unref, watch } from "vue";
import type { Ref } from "vue";

type MaybeNumberRef = number | Ref<number>;

export const useAnimatedNumber = (target: MaybeNumberRef, duration = 700) => {
  const displayValue = ref(0);
  let timer: ReturnType<typeof setInterval> | null = null;

  const animate = (nextValue: number) => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }

    const start = displayValue.value;
    const delta = nextValue - start;
    const frames = Math.max(1, Math.round(duration / 16));
    let currentFrame = 0;

    timer = setInterval(() => {
      currentFrame += 1;
      const progress = currentFrame / frames;
      displayValue.value = start + delta * progress;

      if (currentFrame >= frames && timer) {
        clearInterval(timer);
        timer = null;
        displayValue.value = nextValue;
      }
    }, 16);
  };

  watch(
    () => unref(target),
    (value) => animate(value),
    { immediate: true }
  );

  onBeforeUnmount(() => {
    if (timer) {
      clearInterval(timer);
    }
  });

  return displayValue;
};

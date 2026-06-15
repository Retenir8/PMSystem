import { onBeforeUnmount, ref, unref, watch } from "vue";
import type { Ref } from "vue";

type MaybeTextRef = string | Ref<string>;

export const useTypewriter = (source: MaybeTextRef, interval = 22) => {
  const output = ref("");
  let timer: ReturnType<typeof setInterval> | null = null;

  const start = (value: string) => {
    output.value = "";

    if (timer) {
      clearInterval(timer);
      timer = null;
    }

    if (!value) {
      return;
    }

    let index = 0;
    timer = setInterval(() => {
      index += 1;
      output.value = value.slice(0, index);
      if (index >= value.length && timer) {
        clearInterval(timer);
        timer = null;
      }
    }, interval);
  };

  watch(
    () => unref(source),
    (value) => start(value),
    { immediate: true }
  );

  onBeforeUnmount(() => {
    if (timer) {
      clearInterval(timer);
    }
  });

  return output;
};

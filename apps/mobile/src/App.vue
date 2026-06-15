<script setup lang="ts">
import { onHide, onLaunch, onShow } from "@dcloudio/uni-app";

onLaunch(() => {
  console.log("PMSystem mobile launch");
});

onShow(() => {
  console.log("PMSystem mobile visible");
});

onHide(() => {
  console.log("PMSystem mobile hidden");
});
</script>

<style lang="scss">
@use "@/styles/global.scss";
</style>

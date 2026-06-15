console.error(`
当前移动端工程包含 UTS Android 原生混编插件：
  uni_modules/pm-vision-inference/utssdk/app-android/PMVisionInferenceNative.kt

不要使用 uni build -p app-plus 生成 dist/build/app 后再导入 HBuilderX。
这条 CLI 链路不会把 Kotlin 混编类编进 APK，端上会出现：
  PMVisionInferenceNative is not defined
  uts_pmvision_android is not defined

正确真机运行/打包步骤：
  1. pnpm prepare:app-plus
  2. 用 HBuilderX 5.07+ 打开源码工程：D:/Desktop/PMSystem/apps/mobile
  3. 运行 -> 运行到手机或模拟器 -> 选择 Android 设备运行
     或 发行 -> 原生 App 云打包

注意：打开的是 apps/mobile 源码工程，不是 dist/build/app。
`);

process.exit(1);

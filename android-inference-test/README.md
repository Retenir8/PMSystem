# 端侧推理真机测试包

这个目录是独立的 Android 真机测试工程，只包含拍照、选择图片、ONNX 端侧图像分类和性能信息展示，不依赖 `apps/mobile` 主应用页面。

## 包含内容

- `app/src/main/assets/models/my_mobilenet_v3_small.onnx`
- `app/src/main/assets/models/my_mobilenet_v3_small.onnx.data`
- `HazardClassifier.kt`：ONNX Runtime Android 推理、图片解码、EXIF 方向校正、归一化、TopK 后处理
- `MainActivity.kt`：拍照/相册入口、图片预览、推理耗时和模型信息面板

## 端侧可见信息

APK 页面会直接展示：

- 模型推理耗时 `inferenceMs`
- 端侧总耗时 `totalMs`
- 模型加载/复用耗时 `sessionLoadMs`
- 图片解码、方向校正、预处理、后处理耗时
- 原图尺寸、模型输入尺寸、输出维度
- TopK 类别、softmax score、raw score
- runtime、model id、模型资产路径、标签顺序

## 构建 APK

推荐直接用 Android Studio 打开本目录：

1. 打开 `D:\Desktop\PMSystem\android-inference-test`
2. 等待 Gradle Sync 完成
3. 选择 `app` 配置运行到 Android 真机，或执行 `Build > Build APK(s)`

如果本机已经安装 Gradle/JDK/Android SDK，也可以在本目录运行：

```powershell
gradle :app:assembleDebug
```

生成的调试包位置：

```text
android-inference-test/app/build/outputs/apk/debug/app-debug.apk
```

安装到已连接手机：

```powershell
adb install -r android-inference-test/app/build/outputs/apk/debug/app-debug.apk
```

## 测试建议

- 先直接点“拍照推理”，首轮数据可以观察冷启动模型加载成本。
- 再点“模型预热”，之后再次拍照，观察热启动推理耗时。
- 如果要用固定样张对比，点“选择图片”可以避免相机成像差异。

当前标签顺序与 `edge_computing_model/mobilenet/main.py` 的 `ImageFolder(root=dataset).classes` 保持一致。`ImageFolder` 会按数据集子目录名排序，因此部署模型的真实输出顺序是：

```text
0 channel_risk          通道风险
1 fire                  山火/烟火
2 ice_covered           覆冰
3 normal                正常巡检画面
4 substation_equipment  变电设备
```

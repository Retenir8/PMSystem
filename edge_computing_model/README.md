# Edge Computing Model

该目录保存输电线路隐患分类模型的训练、评估、对比和 ONNX 导出代码。

## 目录说明

- `mobilenet/`：MobileNetV3-Small 训练、图像质量处理、结果分析和 ONNX 导出
- `lightweight_classification/`：MobileNetV3-Small、MobileNetV2、EfficientNet-Lite0、ResNet18 对比训练
- `summary/`：模型对比结果图表与汇总数据
- `requirements.txt`：Python 依赖

## Git 资产策略

仓库保留源码、评估指标、结果图表和移动端部署所需的 ONNX 文件。以下内容体积较大或可由训练流程重新生成，因此由根目录 `.gitignore` 排除：

- `workspace.zip`
- `mobilenet/dataset/`
- `mobilenet/quality_dataset/`
- `lightweight_classification/outputs/`
- 所有 `*.pth` PyTorch 检查点

训练前请将数据集放入 `mobilenet/dataset/`，并保持各分类子目录名称与端侧标签顺序一致。部署模型的权威副本位于 `apps/mobile/my_mobilenet_v3_small.onnx` 及对应的 `.onnx.data` 文件。

## 安装依赖

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

具体训练参数和入口请查看 `mobilenet/main.py` 与 `lightweight_classification/train.py`。

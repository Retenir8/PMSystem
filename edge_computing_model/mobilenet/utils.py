from __future__ import annotations

from PIL import Image
import torch
import torchvision.models as models
import onnx
from onnx_tf.backend import prepare
import tensorflow as tf


def pth2onnx() -> None:
    num_classes = 5  # 和训练时一样
    model = models.mobilenet_v3_small(pretrained=False)
    model.classifier[3] = torch.nn.Linear(model.classifier[3].in_features, num_classes)
    checkpoint = torch.load("./best_mobilenetv3_small.pth")
    model.load_state_dict(checkpoint["model_state_dict"]) 
    model.eval()

    # 2. 导出为 ONNX
    dummy_input = torch.randn(1, 3, 224, 224)
    torch.onnx.export(model, dummy_input, "my_mobilenet_v3_small.onnx")

def onnx2tflite(onnx_path="mobilenet_v3_small_320.onnx"):
    # 1. 加载 ONNX
    onnx_model = onnx.load(onnx_path)
    
    # 2. 转 TF 模型
    tf_rep = prepare(onnx_model)
    
    # 3. 导出为 SavedModel
    tf_rep.export_graph("saved_model")
    
    # 4. 转 TFLite
    converter = tf.lite.TFLiteConverter.from_saved_model("saved_model")
    tflite_model = converter.convert()
    
    # 5. 保存最终文件
    with open("mobilenet_v3_smalonnnxl_320.tflite", "wb") as f:
        f.write(tflite_model)
    
    print("✅ TFLite 导出成功！")
    print("📄 文件：mobilenet_v3_small_320.tflite")
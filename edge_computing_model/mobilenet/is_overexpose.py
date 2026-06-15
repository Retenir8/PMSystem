# coding=utf-8
from imutils import paths
import argparse
import cv2
import numpy as np

def check_exposure(gray):
    '''
    计算灰度直方图，判断过曝 / 欠曝 / 正常
    '''
    hist = cv2.calcHist([gray], [0], None, [256], [0, 256]).flatten()
    total = gray.size

    # 统计暗部（0~50）和亮部（200~255）占比
    dark_ratio = np.sum(hist[0:50]) / total
    bright_ratio = np.sum(hist[200:256]) / total

    # 判断曝光
    if bright_ratio > 0.2:
        return "Over Exposed", bright_ratio  # 过曝
    elif dark_ratio > 0.3:
        return "Under Exposed", dark_ratio   # 欠曝
    else:
        return "Normal Exposure", max(dark_ratio, bright_ratio)  # 正常

if __name__ == '__main__':
    # 命令行参数（和你上一个模糊检测代码完全一样）
    ap = argparse.ArgumentParser()
    ap.add_argument("-i", "--images", required=True, help="输入图片文件夹路径")
    args = vars(ap.parse_args())

    # 遍历图片
    for imagePath in paths.list_images(args["images"]):
        # 读取 + 灰度
        image = cv2.imread(imagePath)
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)

        # 判断曝光
        text, ratio = check_exposure(gray)

        # 把结果写在图片上（和模糊代码风格一样）
        cv2.putText(image, "{}: {:.1%}".format(text, ratio),
                    (10, 50), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 0, 255), 3)

        # 显示
        cv2.imshow("Exposure Check", image)
        key = cv2.waitKey(0)
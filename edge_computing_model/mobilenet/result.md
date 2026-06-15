# 阶段性报告

## 图片质量分析

### 模糊型判断

基于拉普拉斯方差实现图片模糊性判断，[相关论文](https://optica.csic.es/papers/icpr2k.pdf)

* 针对客户端

```javascript
/**
 * 拉普拉斯方差 检测图片模糊度 方差值越低越模糊
 * @param {HTMLImageElement | HTMLCanvasElement} img 图片/画布对象
 * @param {number} threshold 模糊阈值 默认100
 * @returns {Object} { score: 方差值, isBlurry: 是否模糊 }
 */
function detectBlurByLaplacian(img, threshold = 100.0) {
    // 1. 创建Mat
    const src = cv.imread(img);
    const gray = new cv.Mat();
    // 转灰度
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

    // 2. 拉普拉斯算子
    const lap = new cv.Mat();
    cv.Laplacian(gray, lap, cv.CV_64F);

    // 3. 计算均值、方差
    const mean = new cv.Mat();
    const std = new cv.Mat();
    cv.meanStdDev(lap, mean, std);
    const score = Math.pow(std.doubleAt(0, 0), 2);

    // 4. 判断是否模糊
    const isBlurry = score < threshold;

    // 释放内存
    src.delete();
    gray.delete();
    lap.delete();
    mean.delete();
    std.delete();

    return { score, isBlurry };
}
```

使用前提: 引入js下的opencv库

```html
<script src="https://docs.opencv.org/4.5.5/opencv.js"></script>
```

### 是否欠曝

基于明暗直方图实现判断。[相关文章](https://blog.51cto.com/u_12226/14200021)

```javascript
/**
 * 检测图片曝光（欠曝 / 正常 / 过曝）
 * @param {HTMLCanvasElement} canvas 图片绘制后的 canvas
 * @returns { status: string, ratio: number } status: Under Exposed / Normal Exposure / Over Exposed
 */
function checkExposure(canvas) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;

  // 获取图片所有像素
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // 统计灰度直方图 0~255
  const hist = new Array(256).fill(0);
  const total = width * height;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // 灰度化
    const gray = (0.299 * r + 0.587 * g + 0.114 * b) | 0;
    hist[gray]++;
  }

  // 计算暗部(0~50) + 亮部(200~255) 占比
  let dark = 0, bright = 0;
  for (let v = 0; v <= 50; v++) dark += hist[v];
  for (let v = 200; v <= 255; v++) bright += hist[v];

  const darkRatio = dark / total;
  const brightRatio = bright / total;

  // 判断逻辑
  let status;
  if (brightRatio > 0.2) {
    status = "Over Exposed";
  } else if (darkRatio > 0.3) {
    status = "Under Exposed";
  } else {
    status = "Normal Exposure";
  }

  return {
    status,
    darkRatio,
    brightRatio,
    ratio: Math.max(darkRatio, brightRatio)
  };
}
```

缺点，在特殊情况下可能会失灵，如旁边有灯光可能会使亮部信息提高，从而被误判断为过曝。

在当前数据集下测试，准确率预估在99%以上。

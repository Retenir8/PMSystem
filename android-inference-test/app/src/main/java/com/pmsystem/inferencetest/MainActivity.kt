package com.pmsystem.inferencetest

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.FileProvider
import java.io.File
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class MainActivity : Activity() {
  private val classifier by lazy { HazardClassifier(this) }
  private val executor: ExecutorService = Executors.newSingleThreadExecutor()

  private lateinit var statusText: TextView
  private lateinit var topResultText: TextView
  private lateinit var metricText: TextView
  private lateinit var predictionText: TextView
  private lateinit var modelText: TextView
  private lateinit var imageView: ImageView
  private lateinit var cameraButton: Button
  private lateinit var pickButton: Button
  private lateinit var warmupButton: Button

  private var currentPhotoUri: Uri? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.statusBarColor = SURFACE_COLOR
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
    }
    setContentView(buildContentView())
    renderIdle()
  }

  override fun onDestroy() {
    classifier.close()
    executor.shutdown()
    super.onDestroy()
  }

  @Deprecated("Deprecated in Java")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (resultCode != RESULT_OK) {
      setBusy(false)
      statusText.text = "已取消，本次没有执行推理。"
      return
    }

    val uri = when (requestCode) {
      REQUEST_CAMERA -> currentPhotoUri
      REQUEST_PICK_IMAGE -> data?.data
      else -> null
    }

    if (uri == null) {
      renderError("没有拿到可读取的图片 URI。", null)
      return
    }

    imageView.setImageURI(uri)
    runInference(uri)
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<out String>,
    grantResults: IntArray,
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == REQUEST_CAMERA_PERMISSION) {
      if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
        launchCamera()
      } else {
        renderError("缺少相机权限，无法拍照测试。", null)
      }
    }
  }

  private fun buildContentView(): View {
    val scrollView = ScrollView(this).apply {
      setBackgroundColor(SURFACE_COLOR)
      setFillViewport(true)
    }
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(18), dp(18), dp(18), dp(24))
    }
    scrollView.addView(root, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)

    root.addView(TextView(this).apply {
      text = "端侧图像分类真机测试"
      setTextColor(TEXT_COLOR)
      textSize = 24f
      typeface = Typeface.DEFAULT_BOLD
    })
    root.addView(TextView(this).apply {
      text = "MobileNetV3-Small ONNX / 输电巡检图像 5 分类"
      setTextColor(MUTED_COLOR)
      textSize = 13f
      setPadding(0, dp(6), 0, dp(14))
    })

    val actions = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
    }
    cameraButton = primaryButton("拍照推理").apply { setOnClickListener { ensureCameraPermissionThenLaunch() } }
    pickButton = secondaryButton("选择图片").apply { setOnClickListener { launchImagePicker() } }
    warmupButton = secondaryButton("模型预热").apply { setOnClickListener { runWarmup() } }
    actions.addView(cameraButton, LinearLayout.LayoutParams(0, dp(46), 1f).withEnd(dp(8)))
    actions.addView(pickButton, LinearLayout.LayoutParams(0, dp(46), 1f).withEnd(dp(8)))
    actions.addView(warmupButton, LinearLayout.LayoutParams(0, dp(46), 1f))
    root.addView(actions)

    imageView = ImageView(this).apply {
      setBackgroundColor(Color.WHITE)
      scaleType = ImageView.ScaleType.CENTER_CROP
      adjustViewBounds = true
    }
    root.addView(panel(imageView), blockParams(top = dp(14), height = dp(240)))

    statusText = TextView(this).apply {
      setTextColor(MUTED_COLOR)
      textSize = 14f
    }
    root.addView(panel(statusText), blockParams(top = dp(14)))

    topResultText = TextView(this).apply {
      setTextColor(TEXT_COLOR)
      textSize = 20f
      typeface = Typeface.DEFAULT_BOLD
    }
    root.addView(panel(topResultText), blockParams(top = dp(12)))

    metricText = TextView(this).apply {
      setTextColor(TEXT_COLOR)
      textSize = 13f
      typeface = Typeface.MONOSPACE
      setTextIsSelectable(true)
    }
    root.addView(panel(metricText), blockParams(top = dp(12)))

    predictionText = TextView(this).apply {
      setTextColor(TEXT_COLOR)
      textSize = 14f
      setTextIsSelectable(true)
    }
    root.addView(panel(predictionText), blockParams(top = dp(12)))

    modelText = TextView(this).apply {
      setTextColor(MUTED_COLOR)
      textSize = 12f
      typeface = Typeface.MONOSPACE
      setTextIsSelectable(true)
    }
    root.addView(panel(modelText), blockParams(top = dp(12)))

    return scrollView
  }

  private fun renderIdle() {
    statusText.text = "等待拍照或选择图片。首次推理会包含模型加载耗时，点击“模型预热”后可观察热启动推理耗时。"
    topResultText.text = "暂无推理结果"
    metricText.text = "推理耗时: --\n总耗时: --\n模型加载: --"
    predictionText.text = "TopK: --"
    modelText.text = buildString {
      appendLine("runtime: ${HazardClassifier.RUNTIME}")
      appendLine("model: powerline-scene-classifier-mobilenet-v3-small")
      appendLine("asset: models/my_mobilenet_v3_small.onnx")
      append("input: 224 x 224 / NCHW / RGB")
    }
  }

  private fun ensureCameraPermissionThenLaunch() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
      checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
    ) {
      requestPermissions(arrayOf(Manifest.permission.CAMERA), REQUEST_CAMERA_PERMISSION)
      return
    }
    launchCamera()
  }

  private fun launchCamera() {
    val imageFile = createCameraImageFile()
    val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", imageFile)
    currentPhotoUri = uri

    val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
      putExtra(MediaStore.EXTRA_OUTPUT, uri)
      clipData = ClipData.newUri(contentResolver, "capture", uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
    }

    if (intent.resolveActivity(packageManager) == null) {
      renderError("当前设备没有可用的相机应用。", null)
      return
    }

    setBusy(true)
    statusText.text = "正在打开相机..."
    startActivityForResult(intent, REQUEST_CAMERA)
  }

  private fun launchImagePicker() {
    val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
      type = "image/*"
      addCategory(Intent.CATEGORY_OPENABLE)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    setBusy(true)
    statusText.text = "正在选择图片..."
    startActivityForResult(Intent.createChooser(intent, "选择测试图片"), REQUEST_PICK_IMAGE)
  }

  private fun runWarmup() {
    setBusy(true)
    statusText.text = "正在加载模型并执行一次空输入预热..."
    executor.execute {
      val result = runCatching { classifier.warmup() }
      runOnUiThread {
        setBusy(false)
        result
          .onSuccess { renderWarmup(it) }
          .onFailure { renderError("模型预热失败。", it) }
      }
    }
  }

  private fun runInference(uri: Uri) {
    setBusy(true)
    statusText.text = "正在端侧读取图片、预处理并执行 ONNX 推理..."
    executor.execute {
      val result = runCatching { classifier.classify(uri) }
      runOnUiThread {
        setBusy(false)
        result
          .onSuccess { renderInference(it) }
          .onFailure { renderError("单图推理失败。", it) }
      }
    }
  }

  private fun renderWarmup(result: WarmupResult) {
    statusText.text = "模型预热完成。sessionReused=${result.sessionReused}，时间=${result.analyzedAt}"
    topResultText.text = "预热推理 ${result.dummyInferenceMs.ms()}"
    metricText.text = buildString {
      appendLine("dummy 推理: ${result.dummyInferenceMs.ms()}")
      appendLine("模型加载/复用: ${result.sessionLoadMs.ms()}")
      appendLine("预热总耗时: ${result.totalMs.ms()}")
      appendLine("输入尺寸: ${result.inputWidth} x ${result.inputHeight}")
      append("Session 复用: ${if (result.sessionReused) "是" else "否"}")
    }
    predictionText.text = "预热只跑空输入，用于观察模型加载与热启动成本；正式结果请拍照或选择图片。"
    modelText.text = buildModelInfo(result.modelId, result.runtime, result.inputWidth, result.inputHeight)
  }

  private fun renderInference(result: InferenceResult) {
    val top = result.topPrediction
    statusText.text = "推理完成。结果只来自手机端 ONNX Runtime，本次没有上传图片。"
    topResultText.text = if (top == null) {
      "无超过阈值的类别"
    } else {
      "${top.labelDisplay}  ${top.score.percent()}"
    }
    metricText.text = buildString {
      appendLine("模型推理: ${result.inferenceMs.ms()}")
      appendLine("端侧总耗时: ${result.totalMs.ms()}")
      appendLine("模型加载/复用: ${result.sessionLoadMs.ms()} (${if (result.sessionReused) "已复用" else "冷启动"})")
      appendLine("图片解码: ${result.decodeMs.ms()}")
      appendLine("方向校正: ${result.orientationMs.ms()}")
      appendLine("预处理: ${result.preprocessMs.ms()}")
      appendLine("后处理: ${result.postprocessMs.ms()}")
      appendLine("原图尺寸: ${result.sourceWidth} x ${result.sourceHeight}")
      appendLine("输入尺寸: ${result.inputWidth} x ${result.inputHeight}")
      appendLine("输出维度: ${result.outputSize}")
      append("完成时间: ${result.analyzedAt}")
    }
    predictionText.text = if (result.predictions.isEmpty()) {
      "TopK: 当前得分均低于阈值 0.12"
    } else {
      result.predictions.joinToString(separator = "\n") { prediction ->
        "#${prediction.classIndex} ${prediction.labelDisplay}  score=${prediction.score.percent()}  raw=${prediction.rawScore.format4()}"
      }
    }
    modelText.text = buildModelInfo(result.modelId, result.runtime, result.inputWidth, result.inputHeight)
  }

  private fun renderError(message: String, error: Throwable?) {
    setBusy(false)
    statusText.text = message
    topResultText.text = "测试失败"
    metricText.text = error?.message ?: "没有更多错误信息。"
    predictionText.text = error?.stackTraceToString() ?: ""
  }

  private fun buildModelInfo(modelId: String, runtime: String, width: Int, height: Int): String {
    return buildString {
      appendLine("runtime: $runtime")
      appendLine("model_id: $modelId")
      appendLine("model_format: onnx")
      appendLine("model_asset: models/my_mobilenet_v3_small.onnx")
      appendLine("external_data: models/my_mobilenet_v3_small.onnx.data")
      appendLine("input: $width x $height / NCHW / RGB")
      appendLine("normalization: mean=[0.485,0.456,0.406], std=[0.229,0.224,0.225]")
      append("labels: channel_risk, fire, ice_covered, normal, substation_equipment")
    }
  }

  private fun createCameraImageFile(): File {
    val dir = File(cacheDir, "camera").apply {
      if (!exists()) {
        mkdirs()
      }
    }
    return File.createTempFile("pm_inference_", ".jpg", dir)
  }

  private fun setBusy(busy: Boolean) {
    cameraButton.isEnabled = !busy
    pickButton.isEnabled = !busy
    warmupButton.isEnabled = !busy
  }

  private fun primaryButton(label: String): Button {
    return Button(this).apply {
      text = label
      textSize = 14f
      setTextColor(Color.WHITE)
      isAllCaps = false
      backgroundTintList = ColorStateList.valueOf(ACCENT_COLOR)
    }
  }

  private fun secondaryButton(label: String): Button {
    return Button(this).apply {
      text = label
      textSize = 14f
      setTextColor(TEXT_COLOR)
      isAllCaps = false
      backgroundTintList = ColorStateList.valueOf(Color.WHITE)
    }
  }

  private fun panel(child: View): LinearLayout {
    return LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = GradientDrawable().apply {
        setColor(Color.WHITE)
        cornerRadius = dp(8).toFloat()
        setStroke(1, 0xFFE5E7EB.toInt())
      }
      setPadding(dp(14), dp(12), dp(14), dp(12))
      val childHeight = if (child is ImageView) {
        ViewGroup.LayoutParams.MATCH_PARENT
      } else {
        ViewGroup.LayoutParams.WRAP_CONTENT
      }
      addView(child, ViewGroup.LayoutParams.MATCH_PARENT, childHeight)
    }
  }

  private fun blockParams(top: Int, height: Int = ViewGroup.LayoutParams.WRAP_CONTENT): LinearLayout.LayoutParams {
    return LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height).apply {
      topMargin = top
    }
  }

  private fun LinearLayout.LayoutParams.withEnd(margin: Int): LinearLayout.LayoutParams {
    marginEnd = margin
    return this
  }

  private fun Double.ms(): String = String.format(Locale.US, "%.2f ms", this)

  private fun Float.percent(): String = String.format(Locale.US, "%.2f%%", this * 100f)

  private fun Float.format4(): String = String.format(Locale.US, "%.4f", this)

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

  companion object {
    private const val REQUEST_CAMERA = 1001
    private const val REQUEST_PICK_IMAGE = 1002
    private const val REQUEST_CAMERA_PERMISSION = 1003

    private val SURFACE_COLOR = 0xFFF5F7FB.toInt()
    private val TEXT_COLOR = 0xFF111827.toInt()
    private val MUTED_COLOR = 0xFF6B7280.toInt()
    private val ACCENT_COLOR = 0xFF0F766E.toInt()
  }
}

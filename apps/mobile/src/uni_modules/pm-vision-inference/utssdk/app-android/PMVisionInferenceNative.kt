package uts.sdk.modules.pmVisionInference

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import io.dcloud.uts.UTSAndroid
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.FloatBuffer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.exp

object PMVisionInferenceNative {

  private data class LabelSpec(
    val id: String,
    val displayName: String,
  )

  private data class ModelOptions(
    val modelId: String,
    val modelFormat: String,
    val modelAssetPath: String,
    val externalDataAssetPath: String?,
    val preferredInputWidth: Int,
    val preferredInputHeight: Int,
    val inputLayout: String,
    val colorMode: String,
    val applySoftmax: Boolean,
    val topK: Int,
    val scoreThreshold: Float,
    val mean: FloatArray,
    val std: FloatArray,
    val labels: List<LabelSpec>,
  )

  private data class SessionHolder(
    val signature: String,
    val options: ModelOptions,
    val session: OrtSession,
    val inputName: String,
    val outputName: String,
    val inputShape: LongArray,
  )

  private val environment: OrtEnvironment by lazy { OrtEnvironment.getEnvironment() }
  private var cachedSession: SessionHolder? = null

  fun getVisionCapabilityJson(): String {
    return JSONObject()
      .put("supported", true)
      .put("status", "ready")
      .put("platform", "app-android")
      .put("runtime", "onnxruntime-android")
      .put("modelFormat", "onnx")
      .put("supportsSingleImage", true)
      .put("supportsRealtime", false)
      .put("message", "Android 原生 ONNX 单图推理可用，适合输电巡检图像分类。")
      .toString()
  }

  fun warmupVisionClassifierJson(configJson: String): String {
    return runCatching {
      val options = parseOptions(configJson)
      val startedAt = System.nanoTime()
      val holder = ensureSession(options)
      val latencyMs = (System.nanoTime() - startedAt) / 1_000_000.0
      JSONObject()
        .put("supported", true)
        .put("status", "ready")
        .put("platform", "app-android")
        .put("runtime", "onnxruntime-android")
        .put("modelId", holder.options.modelId)
        .put("modelFormat", holder.options.modelFormat)
        .put("message", "端侧视觉模型已完成预热。")
        .put("latencyMs", latencyMs)
        .put("inputWidth", resolveInputWidth(holder))
        .put("inputHeight", resolveInputHeight(holder))
        .toString()
    }.getOrElse { error ->
      buildFailureJson(error, "模型预热失败")
    }
  }

  fun classifyHazardImageJson(optionsJson: String): String {
    return runCatching {
      val payload = JSONObject(optionsJson)
      val imagePath = payload.optString("imagePath")
      if (imagePath.isBlank()) {
        throw IllegalArgumentException("imagePath is required")
      }

      val imageAssetId = payload.optString("imageAssetId", "")
      val options = parseOptions(optionsJson)
      val holder = ensureSession(options)
      val inputWidth = resolveInputWidth(holder)
      val inputHeight = resolveInputHeight(holder)
      val bitmap = decodeBitmap(imagePath)
      val normalizedBitmap = bitmap.normalizeOrientation(imagePath).scaleTo(inputWidth, inputHeight)
      val inputTensorData = normalizedBitmap.toFloatTensor(
        width = inputWidth,
        height = inputHeight,
        inputLayout = options.inputLayout,
        colorMode = options.colorMode,
        mean = options.mean,
        std = options.std,
      )

      val scoresStartedAt = System.nanoTime()
      val rawScores = runInference(holder, inputTensorData, inputWidth, inputHeight)
      val processedScores = if (options.applySoftmax) softmax(rawScores) else rawScores
      val predictions = topPredictions(processedScores, rawScores, options.labels, options.topK, options.scoreThreshold)
      val topPrediction = if (predictions.length() > 0) predictions.optJSONObject(0) else null
      val latencyMs = (System.nanoTime() - scoresStartedAt) / 1_000_000.0

      JSONObject()
        .put("supported", true)
        .put("status", "succeeded")
        .put("platform", "app-android")
        .put("runtime", "onnxruntime-android")
        .put("modelId", options.modelId)
        .put("modelFormat", options.modelFormat)
        .put("imageAssetId", imageAssetId.ifBlank { JSONObject.NULL })
        .put("title", topPrediction?.optString("title") ?: "端侧预判完成")
        .put("latencyMs", latencyMs)
        .put("topPrediction", topPrediction ?: JSONObject.NULL)
        .put("predictions", predictions)
        .put("inputWidth", inputWidth)
        .put("inputHeight", inputHeight)
        .put("analyzedAt", timestamp())
        .put("message", if (predictions.length() > 0) "端侧图像分类模型已完成当前首图推理。" else "模型推理完成，但未达到当前置信度阈值。")
        .toString()
    }.getOrElse { error ->
      buildFailureJson(error, "单图推理失败")
    }
  }

  private fun parseOptions(rawJson: String): ModelOptions {
    val payload = JSONObject(rawJson)
    val mean = payload.optJSONArray("mean").toFloatArray(floatArrayOf(0.485f, 0.456f, 0.406f))
    val std = payload.optJSONArray("std").toFloatArray(floatArrayOf(0.229f, 0.224f, 0.225f))
    val labels = payload.optJSONArray("labels").toLabelSpecs()

    return ModelOptions(
      modelId = payload.optString("modelId", "powerline-scene-classifier-mobilenet-v3-small"),
      modelFormat = payload.optString("modelFormat", "onnx"),
      modelAssetPath = payload.optString("modelAssetPath"),
      externalDataAssetPath = payload.optString("externalDataAssetPath").takeIf { it.isNotBlank() },
      preferredInputWidth = payload.optInt("preferredInputWidth", 224),
      preferredInputHeight = payload.optInt("preferredInputHeight", 224),
      inputLayout = payload.optString("inputLayout", "NCHW"),
      colorMode = payload.optString("colorMode", "RGB"),
      applySoftmax = payload.optBoolean("applySoftmax", true),
      topK = payload.optInt("topK", 3).coerceAtLeast(1),
      scoreThreshold = payload.optDouble("scoreThreshold", 0.0).toFloat(),
      mean = mean,
      std = std,
      labels = labels,
    )
  }

  private fun ensureSession(options: ModelOptions): SessionHolder {
    val signature = buildSessionSignature(options)
    val cached = cachedSession
    if (cached != null && cached.signature == signature) {
      return cached
    }

    cachedSession?.session?.close()

    val context = requireNotNull(UTSAndroid.getAppContext()) { "App context is unavailable" }
    options.externalDataAssetPath?.let { copyAssetToLocal(context, it) }
    val modelFile = copyAssetToLocal(context, options.modelAssetPath)

    val sessionOptions = OrtSession.SessionOptions()
    val session = environment.createSession(modelFile.absolutePath, sessionOptions)
    val inputName = session.inputNames.iterator().next()
    val outputName = session.outputNames.iterator().next()
    val inputInfo = session.inputInfo[inputName]?.info as TensorInfo
    val holder = SessionHolder(
      signature = signature,
      options = options,
      session = session,
      inputName = inputName,
      outputName = outputName,
      inputShape = inputInfo.shape,
    )
    cachedSession = holder
    return holder
  }

  private fun runInference(holder: SessionHolder, inputTensorData: FloatArray, width: Int, height: Int): FloatArray {
    val shape = if (holder.options.inputLayout == "NHWC") {
      longArrayOf(1, height.toLong(), width.toLong(), 3)
    } else {
      longArrayOf(1, 3, height.toLong(), width.toLong())
    }

    OnnxTensor.createTensor(environment, FloatBuffer.wrap(inputTensorData), shape).use { tensor ->
      holder.session.run(mapOf(holder.inputName to tensor)).use { results ->
        val outputTensor = results[0] as OnnxTensor
        val flattened = ArrayList<Float>()
        flattenTensorValue(outputTensor.value, flattened)
        return flattened.toFloatArray()
      }
    }
  }

  private fun topPredictions(
    normalizedScores: FloatArray,
    rawScores: FloatArray,
    labels: List<LabelSpec>,
    topK: Int,
    scoreThreshold: Float,
  ): JSONArray {
    val indexed = normalizedScores.mapIndexed { index, score ->
      Triple(index, score, rawScores.getOrElse(index) { score })
    }
      .sortedByDescending { it.second }
      .filter { it.second >= scoreThreshold }
      .take(topK)

    val results = JSONArray()
    indexed.forEach { (classIndex, score, rawScore) ->
      val label = labels.getOrNull(classIndex)
      val labelId = label?.id ?: "class_$classIndex"
      val labelDisplay = label?.displayName ?: labelId
      val title = buildPredictionTitle(labelId, labelDisplay)
      results.put(
        JSONObject()
          .put("classIndex", classIndex)
          .put("labelId", labelId)
          .put("labelDisplay", labelDisplay)
          .put("title", title)
          .put("score", score)
          .put("rawScore", rawScore),
      )
    }
    return results
  }

  private fun buildPredictionTitle(labelId: String, labelDisplay: String): String {
    return when (labelId) {
      "normal" -> "正常巡检画面"
      "substation_equipment" -> "变电设备画面待复核"
      else -> "$labelDisplay 待复核"
    }
  }

  private fun resolveInputWidth(holder: SessionHolder): Int {
    return when {
      holder.inputShape.size >= 4 && holder.options.inputLayout == "NHWC" && holder.inputShape[2] > 0 -> holder.inputShape[2].toInt()
      holder.inputShape.size >= 4 && holder.options.inputLayout != "NHWC" && holder.inputShape[3] > 0 -> holder.inputShape[3].toInt()
      else -> holder.options.preferredInputWidth
    }
  }

  private fun resolveInputHeight(holder: SessionHolder): Int {
    return when {
      holder.inputShape.size >= 4 && holder.options.inputLayout == "NHWC" && holder.inputShape[1] > 0 -> holder.inputShape[1].toInt()
      holder.inputShape.size >= 4 && holder.options.inputLayout != "NHWC" && holder.inputShape[2] > 0 -> holder.inputShape[2].toInt()
      else -> holder.options.preferredInputHeight
    }
  }

  private fun buildSessionSignature(options: ModelOptions): String {
    return listOf(
      options.modelId,
      options.modelAssetPath,
      options.externalDataAssetPath ?: "",
      options.preferredInputWidth,
      options.preferredInputHeight,
      options.inputLayout,
      options.colorMode,
      options.applySoftmax,
      options.topK,
      options.scoreThreshold,
    ).joinToString("|")
  }

  private fun copyAssetToLocal(context: android.content.Context, assetPath: String): File {
    if (assetPath.isBlank()) {
      throw IllegalArgumentException("modelAssetPath is required")
    }

    val targetDir = File(context.filesDir, "pm-vision-models")
    if (!targetDir.exists()) {
      targetDir.mkdirs()
    }

    val fileName = assetPath.substringAfterLast("/")
    val targetFile = File(targetDir, fileName)
    val assetLength = runCatching { context.assets.openFd(assetPath).length }.getOrDefault(-1L)
    if (targetFile.exists() && targetFile.length() > 0L && (assetLength <= 0L || targetFile.length() == assetLength)) {
      return targetFile
    }

    context.assets.open(assetPath).use { input ->
      FileOutputStream(targetFile).use { output ->
        input.copyTo(output)
      }
    }

    return targetFile
  }

  private fun decodeBitmap(imagePath: String): Bitmap {
    val context = requireNotNull(UTSAndroid.getAppContext()) { "App context is unavailable" }

    openImageStream(context, imagePath).use { stream ->
      return BitmapFactory.decodeStream(stream) ?: throw IllegalStateException("Unable to decode image bitmap")
    }
  }

  private fun Bitmap.normalizeOrientation(imagePath: String): Bitmap {
    val context = UTSAndroid.getAppContext() ?: return this
    val exif = runCatching {
      openImageStream(context, imagePath).use { stream ->
        ExifInterface(stream)
      }
    }.getOrNull() ?: return this

    val orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    val matrix = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
      else -> return this
    }
    return Bitmap.createBitmap(this, 0, 0, width, height, matrix, true)
  }

  private fun openImageStream(context: android.content.Context, imagePath: String): InputStream {
    val normalizedPath = normalizeReadablePath(imagePath)
    val uri = Uri.parse(normalizedPath)
    return when {
      normalizedPath.startsWith("content://") -> context.contentResolver.openInputStream(uri)
      normalizedPath.startsWith("file://") -> FileInputStream(File(requireNotNull(uri.path)))
      uri.scheme == ContentResolver.SCHEME_CONTENT -> context.contentResolver.openInputStream(uri)
      uri.scheme == ContentResolver.SCHEME_FILE -> FileInputStream(File(requireNotNull(uri.path)))
      else -> FileInputStream(File(normalizedPath))
    } ?: throw IllegalStateException("Unable to open image stream for inference: $imagePath")
  }

  private fun normalizeReadablePath(imagePath: String): String {
    val trimmedPath = imagePath.trim()
    if (trimmedPath.startsWith("content://") || trimmedPath.startsWith("file://")) {
      return trimmedPath
    }

    val convertedPath = runCatching {
      UTSAndroid.convert2AbsFullPath(trimmedPath)
    }.getOrNull()
    return convertedPath?.takeIf { it.isNotBlank() } ?: trimmedPath
  }

  private fun Bitmap.scaleTo(width: Int, height: Int): Bitmap {
    if (this.width == width && this.height == height) {
      return this
    }
    return Bitmap.createScaledBitmap(this, width, height, true)
  }

  private fun Bitmap.toFloatTensor(
    width: Int,
    height: Int,
    inputLayout: String,
    colorMode: String,
    mean: FloatArray,
    std: FloatArray,
  ): FloatArray {
    val pixels = IntArray(width * height)
    getPixels(pixels, 0, width, 0, 0, width, height)
    val output = if (inputLayout == "NHWC") {
      FloatArray(width * height * 3)
    } else {
      FloatArray(3 * width * height)
    }

    val wh = width * height
    var nhwcIndex = 0
    for (y in 0 until height) {
      for (x in 0 until width) {
        val pixel = pixels[y * width + x]
        val red = ((pixel shr 16) and 0xFF) / 255.0f
        val green = ((pixel shr 8) and 0xFF) / 255.0f
        val blue = (pixel and 0xFF) / 255.0f

        val c0 = if (colorMode == "BGR") blue else red
        val c1 = green
        val c2 = if (colorMode == "BGR") red else blue

        val n0 = (c0 - mean[0]) / std[0]
        val n1 = (c1 - mean[1]) / std[1]
        val n2 = (c2 - mean[2]) / std[2]

        if (inputLayout == "NHWC") {
          output[nhwcIndex++] = n0
          output[nhwcIndex++] = n1
          output[nhwcIndex++] = n2
        } else {
          val base = y * width + x
          output[base] = n0
          output[wh + base] = n1
          output[(wh * 2) + base] = n2
        }
      }
    }

    return output
  }

  private fun flattenTensorValue(value: Any?, output: MutableList<Float>) {
    when (value) {
      is FloatArray -> value.forEach { output.add(it) }
      is DoubleArray -> value.forEach { output.add(it.toFloat()) }
      is IntArray -> value.forEach { output.add(it.toFloat()) }
      is Number -> output.add(value.toFloat())
      is Array<*> -> value.forEach { flattenTensorValue(it, output) }
      else -> throw IllegalStateException("Unsupported output tensor type: ${value?.javaClass?.name ?: "null"}")
    }
  }

  private fun softmax(values: FloatArray): FloatArray {
    if (values.isEmpty()) {
      return values
    }

    val maxValue = values.maxOrNull() ?: 0f
    val expValues = FloatArray(values.size)
    var sum = 0.0
    for (index in values.indices) {
      val expValue = exp((values[index] - maxValue).toDouble()).toFloat()
      expValues[index] = expValue
      sum += expValue.toDouble()
    }

    if (sum == 0.0) {
      return values
    }

    for (index in expValues.indices) {
      expValues[index] = (expValues[index] / sum).toFloat()
    }
    return expValues
  }

  private fun JSONArray?.toFloatArray(fallback: FloatArray): FloatArray {
    if (this == null || length() == 0) {
      return fallback
    }

    return FloatArray(length()) { index ->
      optDouble(index, fallback.getOrElse(index) { 0.0f }.toDouble()).toFloat()
    }
  }

  private fun JSONArray?.toLabelSpecs(): List<LabelSpec> {
    if (this == null || length() == 0) {
      return emptyList()
    }

    val results = ArrayList<LabelSpec>()
    for (index in 0 until length()) {
      val entry = optJSONObject(index) ?: continue
      val id = entry.optString("id")
      if (id.isBlank()) {
        continue
      }
      val displayName = entry.optString("displayName", id)
      results.add(LabelSpec(id = id, displayName = displayName))
    }
    return results
  }

  private fun buildFailureJson(error: Throwable, fallbackMessage: String): String {
    return JSONObject()
      .put("supported", true)
      .put("status", "failed")
      .put("platform", "app-android")
      .put("runtime", "onnxruntime-android")
      .put("modelFormat", "onnx")
      .put("modelId", "")
      .put("imageAssetId", JSONObject.NULL)
      .put("title", "")
      .put("latencyMs", 0)
      .put("topPrediction", JSONObject.NULL)
        .put("predictions", JSONArray())
        .put("inputWidth", 0)
        .put("inputHeight", 0)
        .put("analyzedAt", timestamp())
        .put("message", error.message ?: fallbackMessage)
        .put("error", error.stackTraceToString())
        .toString()
  }

  private fun timestamp(): String {
    return SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.CHINA).format(Date())
  }
}

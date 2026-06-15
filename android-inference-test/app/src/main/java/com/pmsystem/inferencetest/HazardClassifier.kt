package com.pmsystem.inferencetest

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import android.content.ContentResolver
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.FloatBuffer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.exp

data class LabelSpec(
  val id: String,
  val displayName: String,
)

data class ModelConfig(
  val modelId: String = "powerline-scene-classifier-mobilenet-v3-small",
  val modelFormat: String = "onnx",
  val modelAssetPath: String = "models/my_mobilenet_v3_small.onnx",
  val externalDataAssetPath: String = "models/my_mobilenet_v3_small.onnx.data",
  val preferredInputWidth: Int = 224,
  val preferredInputHeight: Int = 224,
  val inputLayout: String = "NCHW",
  val colorMode: String = "RGB",
  val applySoftmax: Boolean = true,
  val topK: Int = 3,
  val scoreThreshold: Float = 0.12f,
  val mean: FloatArray = floatArrayOf(0.485f, 0.456f, 0.406f),
  val std: FloatArray = floatArrayOf(0.229f, 0.224f, 0.225f),
  val labels: List<LabelSpec> = listOf(
    LabelSpec("channel_risk", "通道风险"),
    LabelSpec("fire", "山火/烟火"),
    LabelSpec("ice_covered", "覆冰"),
    LabelSpec("normal", "正常巡检画面"),
    LabelSpec("substation_equipment", "变电设备"),
  ),
)

data class Prediction(
  val classIndex: Int,
  val labelId: String,
  val labelDisplay: String,
  val score: Float,
  val rawScore: Float,
)

data class WarmupResult(
  val modelId: String,
  val runtime: String,
  val inputWidth: Int,
  val inputHeight: Int,
  val sessionLoadMs: Double,
  val dummyInferenceMs: Double,
  val totalMs: Double,
  val sessionReused: Boolean,
  val analyzedAt: String,
)

data class InferenceResult(
  val modelId: String,
  val runtime: String,
  val modelFormat: String,
  val inputWidth: Int,
  val inputHeight: Int,
  val sourceWidth: Int,
  val sourceHeight: Int,
  val outputSize: Int,
  val sessionLoadMs: Double,
  val decodeMs: Double,
  val orientationMs: Double,
  val preprocessMs: Double,
  val inferenceMs: Double,
  val postprocessMs: Double,
  val totalMs: Double,
  val sessionReused: Boolean,
  val topPrediction: Prediction?,
  val predictions: List<Prediction>,
  val analyzedAt: String,
)

class HazardClassifier(private val context: Context, private val config: ModelConfig = ModelConfig()) {
  private data class SessionHolder(
    val signature: String,
    val session: OrtSession,
    val inputName: String,
    val outputName: String,
    val inputShape: LongArray,
  )

  private data class DecodedBitmap(
    val bitmap: Bitmap,
    val sourceWidth: Int,
    val sourceHeight: Int,
  )

  private val appContext = context.applicationContext
  private val environment: OrtEnvironment by lazy { OrtEnvironment.getEnvironment() }
  private var cachedSession: SessionHolder? = null

  fun warmup(): WarmupResult {
    val totalStartedAt = nowNs()
    val sessionWasCached = isCurrentSessionCached()
    val (holder, sessionMs) = timed { ensureSession() }
    val inputWidth = resolveInputWidth(holder)
    val inputHeight = resolveInputHeight(holder)
    val tensorSize = if (config.inputLayout.equals("NHWC", true)) {
      inputWidth * inputHeight * 3
    } else {
      3 * inputWidth * inputHeight
    }
    val (_, dummyInferenceMs) = timed {
      runInference(holder, FloatArray(tensorSize), inputWidth, inputHeight)
    }

    return WarmupResult(
      modelId = config.modelId,
      runtime = RUNTIME,
      inputWidth = inputWidth,
      inputHeight = inputHeight,
      sessionLoadMs = sessionMs,
      dummyInferenceMs = dummyInferenceMs,
      totalMs = elapsedMs(totalStartedAt),
      sessionReused = sessionWasCached,
      analyzedAt = timestamp(),
    )
  }

  fun classify(imageUri: Uri): InferenceResult {
    val totalStartedAt = nowNs()
    val sessionWasCached = isCurrentSessionCached()
    val (holder, sessionMs) = timed { ensureSession() }
    val inputWidth = resolveInputWidth(holder)
    val inputHeight = resolveInputHeight(holder)

    val (decoded, decodeMs) = timed { decodeBitmap(imageUri, inputWidth, inputHeight) }
    val (orientedBitmap, orientationMs) = timed { decoded.bitmap.normalizeOrientation(imageUri) }
    val (inputTensorData, preprocessMs) = timed {
      val scaledBitmap = orientedBitmap.scaleTo(inputWidth, inputHeight)
      val tensorData = scaledBitmap.toFloatTensor(
        width = inputWidth,
        height = inputHeight,
        inputLayout = config.inputLayout,
        colorMode = config.colorMode,
        mean = config.mean,
        std = config.std,
      )
      recycleDistinct(scaledBitmap, orientedBitmap, decoded.bitmap)
      tensorData
    }

    val (rawScores, inferenceMs) = timed { runInference(holder, inputTensorData, inputWidth, inputHeight) }
    val (predictions, postprocessMs) = timed {
      val processedScores = if (config.applySoftmax) softmax(rawScores) else rawScores
      topPredictions(processedScores, rawScores)
    }

    return InferenceResult(
      modelId = config.modelId,
      runtime = RUNTIME,
      modelFormat = config.modelFormat,
      inputWidth = inputWidth,
      inputHeight = inputHeight,
      sourceWidth = decoded.sourceWidth,
      sourceHeight = decoded.sourceHeight,
      outputSize = rawScores.size,
      sessionLoadMs = sessionMs,
      decodeMs = decodeMs,
      orientationMs = orientationMs,
      preprocessMs = preprocessMs,
      inferenceMs = inferenceMs,
      postprocessMs = postprocessMs,
      totalMs = elapsedMs(totalStartedAt),
      sessionReused = sessionWasCached,
      topPrediction = predictions.firstOrNull(),
      predictions = predictions,
      analyzedAt = timestamp(),
    )
  }

  fun close() {
    cachedSession?.session?.close()
    cachedSession = null
  }

  private fun ensureSession(): SessionHolder {
    val signature = buildSessionSignature()
    cachedSession?.let { cached ->
      if (cached.signature == signature) {
        return cached
      }
    }

    cachedSession?.session?.close()
    copyAssetToLocal(config.externalDataAssetPath)
    val modelFile = copyAssetToLocal(config.modelAssetPath)
    val sessionOptions = OrtSession.SessionOptions()
    val session = environment.createSession(modelFile.absolutePath, sessionOptions)
    val inputName = session.inputNames.iterator().next()
    val outputName = session.outputNames.iterator().next()
    val inputInfo = session.inputInfo[inputName]?.info as? TensorInfo
      ?: error("Unable to read ONNX input tensor info")

    return SessionHolder(
      signature = signature,
      session = session,
      inputName = inputName,
      outputName = outputName,
      inputShape = inputInfo.shape,
    ).also {
      cachedSession = it
    }
  }

  private fun runInference(
    holder: SessionHolder,
    inputTensorData: FloatArray,
    width: Int,
    height: Int,
  ): FloatArray {
    val shape = if (config.inputLayout.equals("NHWC", true)) {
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

  private fun topPredictions(normalizedScores: FloatArray, rawScores: FloatArray): List<Prediction> {
    return normalizedScores
      .mapIndexed { index, score -> Triple(index, score, rawScores.getOrElse(index) { score }) }
      .sortedByDescending { it.second }
      .filter { it.second >= config.scoreThreshold }
      .take(config.topK.coerceAtLeast(1))
      .map { (classIndex, score, rawScore) ->
        val label = config.labels.getOrNull(classIndex)
        Prediction(
          classIndex = classIndex,
          labelId = label?.id ?: "class_$classIndex",
          labelDisplay = label?.displayName ?: "class_$classIndex",
          score = score,
          rawScore = rawScore,
        )
      }
  }

  private fun resolveInputWidth(holder: SessionHolder): Int {
    return when {
      holder.inputShape.size >= 4 && config.inputLayout.equals("NHWC", true) && holder.inputShape[2] > 0 ->
        holder.inputShape[2].toInt()

      holder.inputShape.size >= 4 && !config.inputLayout.equals("NHWC", true) && holder.inputShape[3] > 0 ->
        holder.inputShape[3].toInt()

      else -> config.preferredInputWidth
    }
  }

  private fun resolveInputHeight(holder: SessionHolder): Int {
    return when {
      holder.inputShape.size >= 4 && config.inputLayout.equals("NHWC", true) && holder.inputShape[1] > 0 ->
        holder.inputShape[1].toInt()

      holder.inputShape.size >= 4 && !config.inputLayout.equals("NHWC", true) && holder.inputShape[2] > 0 ->
        holder.inputShape[2].toInt()

      else -> config.preferredInputHeight
    }
  }

  private fun decodeBitmap(uri: Uri, inputWidth: Int, inputHeight: Int): DecodedBitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    openImageStream(uri).use { stream ->
      BitmapFactory.decodeStream(stream, null, bounds)
    }

    val sourceWidth = bounds.outWidth.takeIf { it > 0 } ?: inputWidth
    val sourceHeight = bounds.outHeight.takeIf { it > 0 } ?: inputHeight
    val options = BitmapFactory.Options().apply {
      inPreferredConfig = Bitmap.Config.ARGB_8888
      inSampleSize = calculateInSampleSize(sourceWidth, sourceHeight, inputWidth * 2, inputHeight * 2)
    }

    val bitmap = openImageStream(uri).use { stream ->
      BitmapFactory.decodeStream(stream, null, options)
    } ?: error("Unable to decode image bitmap")

    return DecodedBitmap(bitmap = bitmap, sourceWidth = sourceWidth, sourceHeight = sourceHeight)
  }

  private fun openImageStream(uri: Uri): InputStream {
    return when (uri.scheme) {
      ContentResolver.SCHEME_CONTENT -> appContext.contentResolver.openInputStream(uri)
      ContentResolver.SCHEME_FILE -> FileInputStream(File(requireNotNull(uri.path)))
      null -> FileInputStream(File(uri.toString()))
      else -> appContext.contentResolver.openInputStream(uri)
    } ?: error("Unable to open image stream: $uri")
  }

  private fun Bitmap.normalizeOrientation(uri: Uri): Bitmap {
    val orientation = runCatching {
      openImageStream(uri).use { stream ->
        ExifInterface(stream).getAttributeInt(
          ExifInterface.TAG_ORIENTATION,
          ExifInterface.ORIENTATION_NORMAL,
        )
      }
    }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)

    val matrix = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
      else -> return this
    }
    return Bitmap.createBitmap(this, 0, 0, width, height, matrix, true)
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

    val isNhwc = inputLayout.equals("NHWC", true)
    val isBgr = colorMode.equals("BGR", true)
    val output = if (isNhwc) {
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

        val c0 = if (isBgr) blue else red
        val c1 = green
        val c2 = if (isBgr) red else blue
        val n0 = (c0 - mean[0]) / std[0]
        val n1 = (c1 - mean[1]) / std[1]
        val n2 = (c2 - mean[2]) / std[2]

        if (isNhwc) {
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

  private fun copyAssetToLocal(assetPath: String): File {
    if (assetPath.isBlank()) {
      error("Asset path is required")
    }

    val targetDir = File(appContext.filesDir, "pm-vision-models").apply {
      if (!exists()) {
        mkdirs()
      }
    }
    val targetFile = File(targetDir, assetPath.substringAfterLast("/"))
    val assetLength = runCatching { appContext.assets.openFd(assetPath).length }.getOrDefault(-1L)
    if (targetFile.exists() && targetFile.length() > 0L && (assetLength <= 0L || targetFile.length() == assetLength)) {
      return targetFile
    }

    appContext.assets.open(assetPath).use { input ->
      FileOutputStream(targetFile).use { output ->
        input.copyTo(output)
      }
    }
    return targetFile
  }

  private fun buildSessionSignature(): String {
    return listOf(
      config.modelId,
      config.modelAssetPath,
      config.externalDataAssetPath,
      config.preferredInputWidth,
      config.preferredInputHeight,
      config.inputLayout,
      config.colorMode,
      config.applySoftmax,
      config.topK,
      config.scoreThreshold,
    ).joinToString("|")
  }

  private fun isCurrentSessionCached(): Boolean {
    return cachedSession?.signature == buildSessionSignature()
  }

  private fun flattenTensorValue(value: Any?, output: MutableList<Float>) {
    when (value) {
      is FloatArray -> value.forEach { output.add(it) }
      is DoubleArray -> value.forEach { output.add(it.toFloat()) }
      is IntArray -> value.forEach { output.add(it.toFloat()) }
      is Number -> output.add(value.toFloat())
      is Array<*> -> value.forEach { flattenTensorValue(it, output) }
      else -> error("Unsupported output tensor type: ${value?.javaClass?.name ?: "null"}")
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

  private fun calculateInSampleSize(width: Int, height: Int, reqWidth: Int, reqHeight: Int): Int {
    var sample = 1
    while (height / (sample * 2) >= reqHeight && width / (sample * 2) >= reqWidth) {
      sample *= 2
    }
    return sample
  }

  private fun recycleDistinct(vararg bitmaps: Bitmap) {
    val seen = HashSet<Bitmap>()
    bitmaps.forEach { bitmap ->
      if (!bitmap.isRecycled && seen.add(bitmap)) {
        bitmap.recycle()
      }
    }
  }

  private inline fun <T> timed(block: () -> T): Pair<T, Double> {
    val startedAt = nowNs()
    val value = block()
    return value to elapsedMs(startedAt)
  }

  private fun nowNs(): Long = System.nanoTime()

  private fun elapsedMs(startedAt: Long): Double {
    return (System.nanoTime() - startedAt) / 1_000_000.0
  }

  private fun timestamp(): String {
    return SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.CHINA).format(Date())
  }

  companion object {
    const val RUNTIME = "onnxruntime-android"
  }
}

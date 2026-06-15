plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
}

android {
  namespace = "com.pmsystem.inferencetest"
  compileSdk = 35

  defaultConfig {
    applicationId = "com.pmsystem.inferencetest"
    minSdk = 23
    targetSdk = 35
    versionCode = 1
    versionName = "0.1.0"
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_1_8
    targetCompatibility = JavaVersion.VERSION_1_8
  }

  androidResources {
    noCompress += listOf("onnx", "data")
  }
}

kotlin {
  compilerOptions {
    jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_1_8)
  }
}

dependencies {
  implementation("androidx.core:core:1.13.1")
  implementation("androidx.exifinterface:exifinterface:1.3.7")
  implementation("com.microsoft.onnxruntime:onnxruntime-android:1.20.0")
}

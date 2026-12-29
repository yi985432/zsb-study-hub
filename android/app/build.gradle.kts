plugins {
    alias(libs.plugins.android.application)
}

android {
    namespace = "com.huilu.app"
    compileSdk {
        version = release(37)
    }

    defaultConfig {
        applicationId = "com.huilu.app"
        minSdk = 24
        targetSdk = 37
        // 1.0.0 正式版：versionCode 必须大于之前的 debug 版（1），才能直接覆盖安装并保留本机 SQLite 数据
        versionCode = 2
        versionName = "1.0.0"
    }

    signingConfigs {
        create("release") {
            // 正式版沿用本机调试签名（与已安装的 debug 版同一个证书）：
            // 这样正式版可以直接覆盖安装到旧 debug 版上，不需要卸载，学习记录/断点/排期全部保留。
            storeFile = file(System.getProperty("user.home") + "/.android/debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isDebuggable = false
            signingConfig = signingConfigs.getByName("release")
        }
        debug {
            // 调试版保持原样，供脚本通过 adb forward 9225 做 WebView 自动化验收
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    // 离线环境没有缓存 lint-gradle，正式包不跑 release lint 检查
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

dependencies {
    implementation(libs.androidx.appcompat)
    implementation(libs.material)
    implementation("androidx.webkit:webkit:1.18.0")
}

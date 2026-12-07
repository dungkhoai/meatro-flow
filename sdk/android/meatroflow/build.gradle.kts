// Module thư viện tùy chọn. Cách nhanh hơn: copy MeatroFlow.kt vào module app.
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "dev.meatroflow"
    compileSdk = 35
    defaultConfig { minSdk = 23 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    // Dùng phiên bản Compose của app (BOM), không kéo thêm phiên bản riêng.
    compileOnly(platform("androidx.compose:compose-bom:2024.10.00"))
    compileOnly("androidx.compose.ui:ui")
}

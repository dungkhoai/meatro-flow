// Optional library module. Faster: copy MeatroFlow.kt into the app module.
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
    // Uses the app's Compose version (BOM) and does not pull in its own.
    compileOnly(platform("androidx.compose:compose-bom:2024.10.00"))
    compileOnly("androidx.compose.ui:ui")
}

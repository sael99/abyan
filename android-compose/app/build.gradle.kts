buildscript {
    if (file("google-services.json").exists()) {
        dependencies { classpath("com.google.gms:google-services:4.4.3") }
    }
}
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
val pushEnabled = file("google-services.json").exists()
if (pushEnabled) apply(plugin = "com.google.gms.google-services")
android {
    if (pushEnabled) {
        for (variant in listOf("debug", "release")) {
            sourceSets[variant].manifest.srcFile("src/push/AndroidManifest.xml")
        }
    }
    System.getenv("KEYSTORE_PATH")?.let { path ->
        val production = signingConfigs.create("production") {
            storeFile = file(path)
            storePassword = System.getenv("STORE_PASSWORD")
            keyAlias = System.getenv("KEY_ALIAS")
            keyPassword = System.getenv("KEY_PASSWORD")
        }
        buildTypes.getByName("release").signingConfig = production
    }
    sourceSets["main"].java.srcDir(if (pushEnabled) "src/push/java" else "src/plain/java")

    namespace = "org.abyan.correspondence"
    compileSdk = 35
    buildToolsVersion = "35.0.1"
    defaultConfig {
        applicationId = "org.abyan.correspondence.compose"
        minSdk = 26
        targetSdk = 35
        versionCode = System.getenv("APP_VERSION_CODE")?.toInt() ?: 5
        versionName = System.getenv("APP_VERSION_NAME") ?: "1.3.1"
    }
    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
dependencies {
    if (pushEnabled) {
        implementation(platform("com.google.firebase:firebase-bom:33.16.0"))
        implementation("com.google.firebase:firebase-config")
        implementation("com.google.firebase:firebase-messaging")
        implementation("androidx.fragment:fragment:1.8.5")
    }
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.compose.material3:material3")
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-tooling-preview")
}


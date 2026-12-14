import java.net.URI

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

// Override only at build time, e.g. -PabyanOrigin=https://fixture.invalid
fun checkedOrigin(value: String): String {
    val uri = URI(value)
    val port = if (uri.port == -1) "" else ":${uri.port}"
    require(uri.scheme == "https" && !uri.host.isNullOrBlank() &&
        uri.rawAuthority == uri.host + port && (uri.port == -1 || uri.port in 1..65535) &&
        uri.rawPath in listOf("", "/") && uri.rawQuery == null && uri.rawFragment == null) {
        "abyanOrigin must be an HTTPS origin without credentials, path, query or fragment"
    }
    return "https://${uri.rawAuthority}"
}
val apiOrigin = checkedOrigin(providers.gradleProperty("abyanOrigin").orElse("https://188.245.14.17").get())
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
        buildConfigField("String", "API_ORIGIN", "\"$apiOrigin\"")
        minSdk = 26
        targetSdk = 35
        versionCode = System.getenv("APP_VERSION_CODE")?.toInt() ?: 12
        versionName = System.getenv("APP_VERSION_NAME") ?: "1.6.2"
    }
    buildFeatures { compose = true; buildConfig = true }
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


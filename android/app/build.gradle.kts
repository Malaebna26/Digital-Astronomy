plugins {
    id("com.android.application")
}

val keystorePath: String? = System.getenv("KEYSTORE_PATH")

android {
    namespace = "com.example.amazighcalendar"
    compileSdk = 35

    defaultConfig {
        // غيّر هذا المعرّف قبل أول نشر على Google Play، ولا يمكن تغييره بعد النشر.
        applicationId = "com.example.amazighcalendar"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    signingConfigs {
        if (keystorePath != null) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS")
                keyPassword = System.getenv("KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (keystorePath != null) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

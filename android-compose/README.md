# منصة أبين للمراسلات على Android

افتح هذا المجلد في Android Studio باستخدام JDK 17 وAndroid SDK 35 وBuild Tools 35.0.1. يدعم التطبيق Android 8.0 فأحدث. للبناء من هذا المجلد استخدم `./gradlew :app:assembleDebug` أو `.\gradlew.bat :app:assembleDebug` في PowerShell. يظهر الملف في `app/build/outputs/apk/debug/app-debug.apk`.

## المكونات

- معرّف التثبيت `org.abyan.correspondence.compose`، ومساحة أسماء الكود `org.abyan.correspondence`. يتطلب التحديث فوق نسخة مثبتة الشهادة نفسها ورقم إصدار مناسبًا.
- تنطلق الواجهة من `NewsActivity` إلى خدمات المواطنين والموظفين. الواجهات الأصلية تستخدم Kotlin وJetpack Compose. تفتح الروابط الخارجية عبر المتصفح. يستخدم قارئ الأخبار ملفات محلية وJobScheduler، وتتطلب القراءة بلا اتصال تنزيل المحتوى مسبقًا.
- يعتمد تسجيل دخول الموظفين على خدمة المراسلات المهيأة لـ PostgreSQL. يحدد `AbyanTheme.kt` عنوان الخدمة.
- تفعّل نسخة Firebase عند وجود `app/google-services.json` بعميل مطابق لمعرّف التثبيت. في GitHub استخدم سر `ANDROID_GOOGLE_SERVICES_JSON`. عند غياب الإعداد يُستخدم `src/plain` دون إشعارات Firebase الفورية. يتضمن `src/push` خدمة استقبال الإشعارات وتغيير الأيقونة عبر Remote Config.

## البناء والتحقق

يبني مسار GitHub Actions المسمى Android APK المشروع ويرفع الحزمة باسم `abyan-android`. يقرأ اختبار `checks/offline_smoke.py` الأخبار العامة ويتحقق من عرضها بعد قطع الاتصال. يستعمل اختبار `checks/staff_screens.py` بيانات اصطناعية في نسخة مستقلة. نفّذ خطوة `--prepare` في مساحة اختبار مؤقتة فقط لأنها تستبدل شيفرة الاتصال داخل تلك النسخة.

لإعادة فحص حزمة Debug سابقة، شغّل Existing Compose APK smoke وحدد رقم تشغيل Android APK. يختلف هذا الرقم عن رقم الإصدار. يتطلب الاختبار جهاز محاكاة معزولًا والوصول إلى خدمة الأخبار العامة.

لإصدار موقّع من وسم `android-v*` اضبط أسرار `ANDROID_KEYSTORE_BASE64` و`ANDROID_STORE_PASSWORD` و`ANDROID_KEY_ALIAS` و`ANDROID_KEY_PASSWORD`. احتفظ بمفتاح التوقيع خارج المستودع.

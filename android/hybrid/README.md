# تطبيق أبين لأندرويد
الحزمة الإنتاجية `org.abyan.correspondence` منفصلة عن حزمة العرض المحلية. افتح هذا المجلد في Android Studio أو استخدم Java 17 وGradle 8.10.2 ثم نفّذ `gradle assembleDebug`. النسخة التي تُبنى دون إعداد Firebase تفتح البوابة وتستخدم الأيقونة الأساسية.

سجّل حزمة Android في مشروع Firebase `abyan-cd475`. ضع ملف تطبيق Android في `android/hybrid/google-services.json` للبناء المحلي، وضع محتواه في سر المستودع `ANDROID_GOOGLE_SERVICES_JSON` للبناء الآلي.

في Firebase Remote Config انشر قيمة `launcher_icon` باختيار `main` للأيقونة الرئيسية، أو `gold` للذهبية، أو `mint` للنعناعية. تظل قيمة `standard` السابقة مرادفة للرئيسية. تحدد `start_section` صفحة البداية بقيمة `portal` أو `correspondence` أو `operations`. يستخدم التطبيق آخر إعدادات مفعلة عند بدء التشغيل ويحترم فترة الجلب الافتراضية لـFirebase.

للاشتراك افتح إعدادات الإشعارات داخل التطبيق وسجّل الفئة المناسبة. يتولى الجسر طلب إذن Android وتوفير رمز FCM لصفحة الاشتراك على نطاق المنصة. بعد مسح بيانات التطبيق أو تبدّل رمز الجهاز أعد الاشتراك. اضغط على إشعار صادر من المنصة لفتح العنصر المرتبط به.

من Actions شغّل Android APK لتنزيل بناء الاختبار من Artifacts. لإصدار APK قابل للتحديث استخدم مفتاح التوقيع نفسه في كل إصدار. اضبط أسرار المستودع `ANDROID_KEYSTORE_BASE64` و`ANDROID_STORE_PASSWORD` و`ANDROID_KEY_ALIAS` و`ANDROID_KEY_PASSWORD`. يؤدي رفع وسم مثل `android-v1.0.0` إلى بناء APK موقّع ونشره في GitHub Releases. احتفظ بنسخة خاصة من مفتاح التوقيع.

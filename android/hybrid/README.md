# تطبيق Android السابق

المشروع المعتمد هو [android-compose](../../android-compose/README.md). افتحه في Android Studio لتشغيل التطبيق وتعديله. بقيت ملفات `src` و`checks` هنا كمرجع تاريخي.

تُحوّل أوامر Gradle القديمة مثل `gradle -p android/hybrid assembleDebug` إلى مهمة `:app:assembleDebug` في المشروع المعتمد. يوجد الناتج في `android-compose/app/build/outputs/apk/debug/app-debug.apk`، وقد توجد في مجلد البناء القديم ملفات من إصدارات سابقة.

استخدم التطبيق القديم الحزمة `org.abyan.correspondence` وبعض شاشات WebView وRoom وWorkManager. للتطبيق الموحد معرّف حزمة مختلف، لذا يثبّته Android بجانب التطبيق القديم ولا تنتقل الجلسات والمسودات تلقائيًا. يلزم إعداد Firebase خاص بالحزمة الجديدة.

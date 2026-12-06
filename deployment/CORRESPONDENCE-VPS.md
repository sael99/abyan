# تشغيل منصة المراسلات على VPS باستخدام PostgreSQL

ثبّت Node.js وBun وPostgreSQL. اختُبر البناء والتشغيل باستخدام Node.js 26.13.0.

1. أنشئ قاعدة PostgreSQL ودورًا محدود الصلاحيات يملكها. عند الاتصال عبر مأخذ Unix بمصادقة النظام، طابق اسم دور PostgreSQL مع اسم مستخدم نظام التشغيل الذي يشغّل الخدمة.
2. ثبّت التبعيات وابنِ الواجهة. استخدم بادئة البناء نفسها في إعداد Nginx، واحذفها عند تمرير المسار إلى Express.

   ```sh
   bun install --frozen-lockfile
   VITE_ABYAN_CITIZEN_URL=/citizen/ bun run build -- --base /correspondence/
   ```

3. اضبط متغيرات البيئة في ملف خاص بخدمة التطبيق. عيّن سرًا عشوائيًا ثابتًا في `ABYAN_CITIZEN_PHONE_SECRET`. احتفظ به عند إعادة النشر حتى تبقى الطلبات السابقة قابلة للتتبع. عيّن سرًا مستقلاً وثابتًا في `ABYAN_CITIZEN_CONTACT_KEY` لتشفير بيانات الاتصال اللازمة للمراجعة المقيدة ومحاكاة الرسائل.

   ```text
   NODE_ENV=production
   HOST=127.0.0.1
   PORT=3002
   ABYAN_TRUST_LOOPBACK_PROXY=true
   ABYAN_POSTGRES_HOST=/var/run/postgresql
   ABYAN_POSTGRES_DATABASE=abyan_correspondence
   ABYAN_OCR_ENABLED=true
ABYAN_CITIZEN_MESSAGE_SIMULATION=true
   ```

4. يهيئ الخادم الجداول وسجل المكاتب عند التشغيل الأول. لإنشاء الحسابات، شغّل الأوامر التالية بهوية مستخدم الخدمة وبيئة PostgreSQL نفسها. مرّر JSON من ملف خاص عبر الإدخال القياسي، ثم شغّل الخادم بخدمة systemd. عدّل المسارات في `abyan-correspondence.service` بحسب الخادم.

   ```sh
   node --import tsx scripts/bootstrapPostgres.ts admin < private-admin.json
   node --import tsx scripts/bootstrapPostgres.ts office-user < private-user.json
   node --import tsx server.ts
   ```

   حقول الحساب هي `email` و`password` و`displayName`. يقبل حساب المكتب أيضًا `officeId` و`role`. تتطلب تهيئة الحساب كلمة مرور لا تقل عن 16 حرفًا.

5. أتح الواجهة عبر HTTPS ووجّه `/api/` إلى Express. اضبط `X-Forwarded-For` على `$remote_addr` في Nginx كي تطبق الخدمة حدود الطلبات على عنوان الزائر. أضف رابط المراسلات إلى إعداد بوابة أبين `portal-config.js`.

يدعم المصدر إعداد Firebase السابق للتوافق مع بيئات التطوير القديمة. يستخدم وضع PostgreSQL قاعدة البيانات نفسها للحسابات والجلسات والمرفقات والسجلات، ويعمل من دون تهيئة خدمة Firebase.

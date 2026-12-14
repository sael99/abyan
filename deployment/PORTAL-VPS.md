# رفع بوابة أبين الإلكترونية على VPS

مجلد `public/` جاهز للرفع كما هو. موقع البوابة يعمل من جذر نطاق أو نطاق فرعي مستقل.

1. فك الحزمة في `/var/www/abyan-portal` بحيث يكون الملف `/var/www/abyan-portal/public/index.html` موجودًا.
2. انسخ `portal.nginx.conf` إلى `/etc/nginx/sites-available/abyan-portal` وعيّن عنوان الموقع في `server_name`. للاختبار عبر IP استخدم عنوان IP نفسه. فعّل الإعداد ثم تحقق منه وأعد تحميل Nginx.

   ```sh
   sudo ln -s /etc/nginx/sites-available/abyan-portal /etc/nginx/sites-enabled/abyan-portal
   sudo nginx -t
   sudo systemctl reload nginx
   ```

3. اضبط روابط المنصات المنشورة في `public/portal-config.js`. اترك رابط أي منصة فارغًا إلى أن يتوفر عنوان لها. لا يلزم إعادة بناء البوابة بعد تغيير الروابط.
4. تعمل الصفحة الرئيسية مباشرة. لتجربة تقديم الشكاوى ومتابعتها، شغّل حزمة المراسلات المرافقة على نفس الخادم عند `127.0.0.1:3000` أو حدّث `proxy_pass` إلى عنوان الخادم الداخلي. يمرر Nginx مسارات التقديم والمتابعة والاستكمال فقط. تتطلب الخدمة قاعدة بيانات ومفتاح تتبع ثابت. يدعم خادم المراسلات PostgreSQL في نسخة VPS.
5. فعّل HTTPS قبل إدخال أرقام جوال حقيقية. إعداد Nginx المرفق يستخدم HTTP لتجربة الرفع الأولية.

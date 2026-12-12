# بوابة طلب المشاريع الرقمية

تطبيق Node.js وExpress بواجهة عربية RTL لاستقبال طلبات بناء المواقع وتطبيقات الهاتف. ينشئ التطبيق ملف PDF عربياً لكل طلب ويرفعه إلى مجلد Google Drive المحدد. تعمل ملفات PDF المؤقتة في مجلد النظام المؤقت وتُحذف بعد انتهاء محاولة الرفع.

## المتطلبات

- Node.js 20 أو 22 للاختبار والتشغيل المحلي.
- حساب Google Cloud مع Google Drive API مفعّلة، وحساب خدمة لديه صلاحية محرر على مجلد Drive المستهدف.
- Docker عند النشر إلى Render باستخدام ملف `render.yaml`.

## تشغيل محلي

1. انسخ `.env.example` إلى `.env` وأضف بيانات حساب الخدمة. يحمّل التطبيق الملف محلياً تلقائياً؛ لا ترفع `.env` إلى Git.
2. ثبّت الاعتماديات وشغّل الخادم:

   ```sh
   npm install
   npm start
   ```

3. افتح `http://localhost:3000`.

للتطوير مع إعادة تشغيل تلقائية استخدم `npm run dev`.

## إعداد Google Drive

1. افتح [Google Cloud Console](https://console.cloud.google.com/) وأنشئ مشروعاً أو اختر مشروعاً قائماً.
2. من **APIs & Services → Library** فعّل **Google Drive API**.
3. من **IAM & Admin → Service Accounts** أنشئ حساب خدمة. أنشئ مفتاح JSON واحفظه بأمان؛ لا تضع الملف في المستودع.
4. انسخ البريد الإلكتروني لحساب الخدمة إلى `GOOGLE_CLIENT_EMAIL`، وخذ قيمة `private_key` من ملف JSON إلى `GOOGLE_PRIVATE_KEY`. عند إدخالها في Render، ألصق المفتاح متعدد الأسطر كما هو؛ يتعامل التطبيق أيضاً مع قيمة تحتوي على `\n` حرفية.
5. شارك مجلد Drive ذي المعرّف `18FVEPvWU108Yj6KMrRpVJkr7BLtvEQxd` مع بريد حساب الخدمة واجعله **Editor**. يجب أن يكون المجلد متاحاً للحساب نفسه الذي تنشئ به بيانات الاعتماد.
6. اضبط `GOOGLE_DRIVE_FOLDER_ID` على معرّف المجلد. تتم المصادقة بنطاق `drive.file` ويظل الملف مقيّداً بصلاحيات المجلد؛ لا ينشر التطبيق الملفات للعامة.

## النشر على Render

1. ارفع المشروع إلى مستودع GitHub دون `.env` أو أي مفتاح خدمة.
2. في Render اختر **New → Blueprint** واربط المستودع الذي يحتوي `render.yaml`. يُنشأ Web Service باستخدام Dockerfile، ويُثبّت Puppeteer/Chromium ومتطلبات Linux وخط Noto العربي لتوليد PDF بـ RTL.
3. من **Environment** في الخدمة أضف `GOOGLE_CLIENT_EMAIL` و`GOOGLE_PRIVATE_KEY` كقيم سرية. قيمة المجلد موجودة مسبقاً في Blueprint ويمكن تعديلها إن لزم.
4. انشر الخدمة وافتح رابط Render. يستخدم الخادم `process.env.PORT` الذي يمرره Render، مع منفذ 3000 محلياً.

يمكن إنشاء Web Service يدوياً أيضاً باختيار Docker كبيئة البناء؛ يتولى Dockerfile تثبيت المتطلبات وتشغيل `npm start`.

## واجهة API

`POST /api/submit-request` يستقبل JSON بالحقول التالية:

```json
{
  "fullName": "الاسم الكامل",
  "email": "client@example.com",
  "phone": "+966 5X XXX XXXX",
  "projectType": "website",
  "projectTitle": "اسم الفكرة",
  "description": "تفاصيل الفكرة والمميزات المطلوبة",
  "budget": "undecided",
  "timeline": "1_3_months",
  "notes": "ملاحظات اختيارية"
}
```

أنواع المشروع: `website`, `mobile_app`, `both`, `other`. حقلا الميزانية والمدة اختياريان ويجب أن يطابقا القيم التي يوفرها النموذج. يعيد النجاح HTTP `201` مع `requestId` و`driveFileId`. الأخطاء تعيد رسالة عربية وحالة HTTP مناسبة. النموذج محدد بعشرة طلبات لكل عنوان IP خلال 15 دقيقة.

## التحقق

```sh
npm run check
```

# محاكي 3ENG.s على سيرفر VPS

المحاكي فقط. تسجيل الدخول والدورات والدفع بتضل على Firebase، والمحاكي الحالي على جوجل بيضل شغّال لحد آخر خطوة.

## المرحلة الأولى: اختبار السرعة (ما بتأثر على الطلاب)

**1. مفتاح SSH على جهازك** (إذا ما عندك واحد). اضغط Enter على كل الأسئلة:

```powershell
ssh-keygen -t ed25519
```

اعرض المفتاح العام وانسخه:

```powershell
Get-Content $HOME\.ssh\id_ed25519.pub
```

**2. السيرفر:** من Hetzner Cloud اعمل سيرفر جديد:
- الموقع: ألمانيا أو فنلندا
- النظام: Ubuntu 24.04
- النوع: CX33 (4 معالجات و8GB). لازم x86، والأنواع CAX (ARM) ما بتشتغل.
- SSH key: الصق المفتاح العام
- لا تحط أي كلمات سر أو مفاتيح في خانة Cloud config

**3. التجهيز والنسخ والاختبار.** من مجلد `E:\3engs\velxio-src\vps-3engs`، وحط IP السيرفر بدل `1.2.3.4`:

```powershell
powershell -ExecutionPolicy Bypass -File .\vps.ps1 setup -Ip 1.2.3.4
```

```powershell
powershell -ExecutionPolicy Bypass -File .\vps.ps1 pull -Ip 1.2.3.4
```

```powershell
powershell -ExecutionPolicy Bypass -File .\vps.ps1 bench -Ip 1.2.3.4
```

الأمر الأخير بيطبع جدول يقارن السيرفر الجديد مع جوجل (`bench-google.json`). إذا السرعة مش مناسبة، احذف السيرفر وخلص، وما تغيّر إشي على الموقع.

## المرحلة الثانية: التشغيل للطلاب (بعد نجاح الاختبار)

**4. دالة `simGate`** في `functions/index.js`، بعد تعريف `ADMINS`:

```js
exports.simGate = onRequest({ region: "us-central1" }, require("./sim-gate")({ db, auth: getAuth(), FieldValue, admins: ADMINS }));
```

وبعدها نشر `simGate` لحالها.

**5. سجل DNS:** نوع `A`، الاسم `sim`، القيمة IP السيرفر.

**6. صورة جديدة للمحاكي** فيها `backend/app/threeengs_remote.py` (`build-test-3engs.ps1 -Fast`، بتنشر على `velxio-test` فقط)، وبعدها `pull` مرة ثانية.

**7. نسخ الأمثلة الجاهزة والتشغيل:**

```powershell
powershell -ExecutionPolicy Bypass -File .\vps.ps1 cache -Ip 1.2.3.4
```

```powershell
powershell -ExecutionPolicy Bypass -File .\vps.ps1 live -Ip 1.2.3.4
```

**8. تحويل الموقع:** تغيير `SIM` في `cad/esp32/index.html` والرابط في `cad/index.html` إلى `https://sim.3engs.com`. للرجوع لجوجل: رجّع الرابط القديم.

## الأمان
- **ما في أي مفتاح جوجل على السيرفر.** كود الطلاب بيترجم هون، والمترجم ممكن ينجبر يطبع محتوى أي ملف بيقدر يقراه. عشان هيك الرصيد والإحصاءات بتمر عن طريق `simGate` برمز دخول الطالب نفسه.
- أمر `pull` بيستخدم رمز جوجل مؤقت (ساعة) وبيحذفه من السيرفر بعد السحب. وأمر `cache` بينزّل الأمثلة مباشرة من جوجل على السيرفر برمز مؤقت بالذاكرة فقط، وما بيشتغل إذا في محاكي شغّال.
- لا تحط على هالسيرفر أي إشي ثاني (مواقع، ملفات زباين، مفاتيح).
- وضع `bench` بدون تسجيل دخول، عشان هيك مفتوح على `localhost` بس وبينطفي لحاله بعد الاختبار.
- رفض تسجيل الدخول (`login`) ما بينحسب بالإحصاءات في هالوضع، لأنه بدون مستخدم.

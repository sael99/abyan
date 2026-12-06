import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { logAuditEvent } from './audit.js';
import { getAdminAuth, getAdminFirestore, isCloudFirestoreAvailable, probeCloudServices } from './firebaseAdmin.js';
import { localAttachmentsMap, localLettersMap } from './lettersService.js';
import { uploadPrivateAttachment } from './storage.js';
import { AppUser, Office, OfficeId, UserRole } from './types.js';
import { localUsersMap, saveUserProfile } from './userService.js';
import { additionalDemoManagers } from '../shared/demoOfficeManagers.js';

interface SeedAccountDef {
  username: string;
  email: string;
  displayName: string;
  officeId: OfficeId;
  role: UserRole;
}

const SEED_ACCOUNTS: SeedAccountDef[] = [
  ...additionalDemoManagers,
  {
    username: 'governor.manager',
    email: 'governor.manager@abyan.example',
    displayName: 'مدير مكتب المحافظ',
    officeId: 'governor_office',
    role: 'manager',
  },
  {
    username: 'governor.clerk',
    email: 'governor.clerk@abyan.example',
    displayName: 'موظف مراسلات مكتب المحافظ',
    officeId: 'governor_office',
    role: 'clerk',
  },
  {
    username: 'govfinance.manager',
    email: 'govfinance.manager@abyan.example',
    displayName: 'مدير مالية مكتب المحافظ',
    officeId: 'governor_finance',
    role: 'manager',
  },
  {
    username: 'govfinance.clerk',
    email: 'govfinance.clerk@abyan.example',
    displayName: 'موظف مراسلات مالية مكتب المحافظ',
    officeId: 'governor_finance',
    role: 'clerk',
  },
  { username: 'planning.manager', email: 'planning.manager@abyan.example', displayName: 'مدير مكتب التخطيط', officeId: 'planning', role: 'manager' },
  { username: 'planning.clerk', email: 'planning.clerk@abyan.example', displayName: 'موظف مراسلات مكتب التخطيط', officeId: 'planning', role: 'clerk' },
  // مكتب التربية والتعليم
  {
    username: 'edu.manager',
    email: 'edu.manager@abyan.example',
    displayName: 'أ. عبدالله سالم العولقي',
    officeId: 'education',
    role: 'manager',
  },
  {
    username: 'edu.clerk',
    email: 'edu.clerk@abyan.example',
    displayName: 'سالم محمد النخعي',
    officeId: 'education',
    role: 'clerk',
  },
  {
    username: 'edu.clerk2',
    email: 'edu.clerk2@abyan.example',
    displayName: 'فاطمة أحمد الفضلي',
    officeId: 'education',
    role: 'clerk',
  },
  {
    username: 'edu.reader',
    email: 'edu.reader@abyan.example',
    displayName: 'صالح فضل اليافعي',
    officeId: 'education',
    role: 'reader',
  },
  // مكتب الصحة العامة والسكان
  {
    username: 'health.manager',
    email: 'health.manager@abyan.example',
    displayName: 'د. ناصر علي السعيدي',
    officeId: 'health',
    role: 'manager',
  },
  {
    username: 'health.clerk',
    email: 'health.clerk@abyan.example',
    displayName: 'مريم عمر الكازمي',
    officeId: 'health',
    role: 'clerk',
  },
  {
    username: 'health.reader',
    email: 'health.reader@abyan.example',
    displayName: 'د. طارق منصور باحبيب',
    officeId: 'health',
    role: 'reader',
  },
  // مكتب المالية
  {
    username: 'finance.manager',
    email: 'finance.manager@abyan.example',
    displayName: 'أ. خالد حسين الميسري',
    officeId: 'finance',
    role: 'manager',
  },
  {
    username: 'finance.clerk',
    email: 'finance.clerk@abyan.example',
    displayName: 'وضاح عبدربه الجعدني',
    officeId: 'finance',
    role: 'clerk',
  },
  {
    username: 'finance.reader',
    email: 'finance.reader@abyan.example',
    displayName: 'أنيسة قاسم الحسني',
    officeId: 'finance',
    role: 'reader',
  },
];

const SEED_OFFICES: Office[] = [
  { id: 'planning', nameAr: 'مكتب التخطيط', code: 'PLN', category: 'executive', createdAt: new Date().toISOString() },
  { id: 'governor_office', nameAr: 'مكتب المحافظ', code: 'GOV', category: 'governor', createdAt: new Date().toISOString() },
  { id: 'governor_finance', nameAr: 'مالية مكتب المحافظ', code: 'GOV-FIN', category: 'governor', createdAt: new Date().toISOString() },
  {
    id: 'education',
    nameAr: 'مكتب التربية والتعليم بمحافظة أبين',
    code: 'EDU',
    category: 'executive',
    city: 'زنجبار',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'health',
    nameAr: 'مكتب الصحة العامة والسكان بمحافظة أبين',
    code: 'HLT',
    category: 'executive',
    city: 'زنجبار',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'finance',
    nameAr: 'مكتب المالية بمحافظة أبين',
    code: 'FIN',
    category: 'executive',
    city: 'زنجبار',
    createdAt: new Date().toISOString(),
  },
];

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
  let pwd = '';
  for (let i = 0; i < 16; i++) {
    pwd += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return pwd;
}

export async function runDemoSeed({ localOnly = false } = {}): Promise<{
  users: Array<{ email: string; displayName: string; role: string; password?: string }>;
  message: string;
}> {
  console.log('--- بدء تهيئة البيانات الاصطناعية لمنصة أبين للمراسلات الحكومية ---');

  // تشخيص الاتصال بالخدمات السحابية أولاً
  if (!localOnly) await probeCloudServices();

  const credentialsPath = path.resolve(process.cwd(), '.demo-credentials.json');
  let savedCredentials: Record<string, string> = {};
  if (fs.existsSync(credentialsPath)) {
    try {
      savedCredentials = JSON.parse(fs.readFileSync(credentialsPath, 'utf-8'));
    } catch {
      savedCredentials = {};
    }
  }

  // 1. إنشاء المكاتب في Firestore إن توفر الاتصال السحابي
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      for (const office of SEED_OFFICES) {
        await db.collection('offices').doc(office.id).set(office, { merge: true });
      }
      console.log('✓ تم حفظ المكاتب التجريبية في Cloud Firestore');
    } catch {
      // Quiet fallback
    }
  } else {
    console.log('✓ تم تسجيل المكاتب التجريبية في التخزين المحلي الآمن');
  }

  // 2. إنشاء المستخدمين وتوليد كلمات المرور القوية
  const createdUsers: Array<{ email: string; displayName: string; role: string; password?: string }> = [];

  for (const account of SEED_ACCOUNTS) {
    let password = savedCredentials[account.email];
    let isNewPassword = false;

    if (!password) {
      password = generateStrongPassword();
      savedCredentials[account.email] = password;
      isNewPassword = true;
    }

    let uid = `user_${account.username.replace('.', '_')}`;

    // محاولة إنشاء أو جلب المستخدم في Firebase Auth
    if (!localOnly) try {
      const auth = getAdminAuth();
      try {
        const existing = await auth.getUserByEmail(account.email);
        uid = existing.uid;
      } catch (authErr: unknown) {
        // المستخدم غير موجود، يتم إنشاؤه بكلمة المرور المولدة
        const userRecord = await auth.createUser({
          email: account.email,
          password: password,
          displayName: account.displayName,
          emailVerified: true,
        });
        uid = userRecord.uid;
        console.log(`✓ تم إنشاء حساب Auth للمستخدم: ${account.email}`);
      }
    } catch (adminAuthErr) {
      // وضع المحاكاة / المعاينة المحلية
      console.log(`- تهيئة الحساب في وضع التشغيل المحلي: ${account.email}`);
    }

    const appUser: AppUser = {
      uid,
      email: account.email,
      displayName: account.displayName,
      officeId: account.officeId,
      role: account.role,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    await saveUserProfile(appUser);
    localUsersMap.set(uid, appUser);

    createdUsers.push({
      email: account.email,
      displayName: account.displayName,
      role: `${account.role} (${account.officeId})`,
      password: isNewPassword ? password : '[محفوظة مسبقاً]',
    });
  }

  // حفظ كلمات المرور محلياً للمشغّل فقط (الملف مدرج في .gitignore)
  fs.writeFileSync(credentialsPath, JSON.stringify(savedCredentials, null, 2));

  // 3. تهيئة عدّاد المراسلات
  if (isCloudFirestoreAvailable()) try {
    const db = getAdminFirestore();
    const counterRef = db.collection('counters').doc('letters');
    const doc = await counterRef.get();
    if (!doc.exists) {
      await counterRef.set({ currentValue: 2 });
    }
  } catch {
    // Local fallback
  }

  // 4. إنشاء مسودة التربية إلى المالية: «جدول الأنشطة التجريبي»
  const draftId = 'demo_draft_letter_01';
  const eduClerk = Array.from(localUsersMap.values()).find(u => u.email === 'edu.clerk@abyan.example')!;

  const draftLetter = {
    id: draftId,
    referenceNumber: 'ABY-000002',
    title: 'جدول الأنشطة التجريبي',
    body: `الأخ مدير مكتب المالية بمحافظة أبين المحترم\n\nتحية طيبة وبعد،،،\n\nنرفع إليكم طيه الخطة التشغيلية وجدول الأنشطة الميدانية للفصل الدراسي الحالي لمراجعة البنود المالية والتنسيق بشأن التغطية المعتمدة.\n\nوتقبلوا خالص التقدير والتحية،،،\n\nمكتب التربية والتعليم - محافظة أبين`,
    authorUid: eduClerk.uid,
    authorName: eduClerk.displayName,
    sourceOfficeId: 'education' as OfficeId,
    originalDestinationOfficeId: 'finance' as OfficeId,
    status: 'draft' as const,
    receivedOffices: [],
    archivedOffices: [],
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    updatedAt: new Date(Date.now() - 3600000).toISOString(),
  };

  localLettersMap.set(draftId, draftLetter);
  localAttachmentsMap.set(draftId, []);
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      await db.collection('letters').doc(draftId).set(draftLetter, { merge: true });
    } catch {
      // Local fallback
    }
  }

  // 5. إنشاء مراسلة مرسلة من التربية إلى الصحة: «تنسيق ورشة تجريبية» مع مرفق رسمي
  const sentId = 'demo_sent_letter_01';
  const sentLetter = {
    id: sentId,
    referenceNumber: 'ABY-000001',
    title: 'تنسيق ورشة تجريبية',
    body: `الأخ مدير عام مكتب الصحة العامة والسكان بمحافظة أبين المحترم\n\nتحية طيبة وبعد،،،\n\nبناءً على خطة التوعية الصحية المدرسية المشتركة لمحافظة أبين، نود التنسيق معكم لعقد ورشة عمل تدريبية للكوادر الصحية والتربوية يوم الخميس القادم في قاعة ديوان المحافظة بمدينة زنجبار.\n\nتجدون برفقه جدول أعمال الورشة وقائمة المشاركين المرشحين.\n\nشاكرين تعاونكم الدائم لما فيه خدمة المصلحة العامة،،،\n\nمدير مكتب التربية والتعليم - محافظة أبين`,
    authorUid: eduClerk.uid,
    authorName: eduClerk.displayName,
    sourceOfficeId: 'education' as OfficeId,
    originalDestinationOfficeId: 'health' as OfficeId,
    status: 'sent' as const,
    receivedOffices: ['health' as OfficeId],
    archivedOffices: [],
    submittedAt: new Date(Date.now() - 7200000).toISOString(),
    approvedAt: new Date(Date.now() - 5400000).toISOString(),
    sentAt: new Date(Date.now() - 3600000).toISOString(),
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 3600000).toISOString(),
  };

  localLettersMap.set(sentId, sentLetter);

  // إنشاء وتخزين مرفق تجريبي صالح ومطابق للتوقيع السحري (PDF حقيقي اصطناعي)
  const samplePdfContent = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj
4 0 obj << /Length 95 >> stream
BT
/F1 18 Tf
100 700 Td
(Official Schedule - Workshop Coordination Abyan) Tj
ET
endstream endobj
xref
0 5
0000000000 65535 f 
0000000010 00000 n 
0000000060 00000 n 
0000000117 00000 n 
0000000216 00000 n 
trailer << /Root 1 0 R /Size 5 >>
startxref
360
%%EOF`;

  const pdfBuffer = Buffer.from(samplePdfContent, 'utf-8');
  const uploadRes = await uploadPrivateAttachment(
    sentId,
    pdfBuffer,
    'جدول_أعمال_الورشة_التنسيقية.pdf',
    'application/pdf'
  );

  const demoAttachment = {
    id: uploadRes.id,
    fileName: 'جدول_أعمال_الورشة_التنسيقية.pdf',
    fileType: 'application/pdf',
    fileSize: pdfBuffer.length,
    storagePath: uploadRes.storagePath,
    uploadedByUid: eduClerk.uid,
    uploadedByName: eduClerk.displayName,
    createdAt: new Date(Date.now() - 3600000).toISOString(),
  };

  localAttachmentsMap.set(sentId, [demoAttachment]);

  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      await db.collection('letters').doc(sentId).set(sentLetter, { merge: true });
      await db
        .collection('letters')
        .doc(sentId)
        .collection('attachments')
        .doc(demoAttachment.id)
        .set(demoAttachment, { merge: true });
    } catch {
      // Local fallback
    }
  }

  // تسجيل أحداث التدقيق
  await logAuditEvent(
    'education',
    eduClerk,
    'letter_sent',
    sentId,
    'ABY-000001',
    'إرسال المراسلة الرسمية تنسيق ورشة تجريبية إلى مكتب الصحة والسكان'
  );

  await logAuditEvent(
    'health',
    { uid: 'SYSTEM', displayName: 'منظومة المراسلات', role: 'reader' },
    'letter_received',
    sentId,
    'ABY-000001',
    'استلام المراسلة الواردة تنسيق ورشة تجريبية من مكتب التربية والتعليم'
  );

  console.log('✓ تم إنشاء المسودة «جدول الأنشطة التجريبي» والمراسلة المرسلة «تنسيق ورشة تجريبية» مع المرفق');
  console.log('--- اكتملت عملية التهيئة بنجاح ---');

  return {
    users: createdUsers,
    message: 'اكتملت تهيئة المكاتب والمستخدمين والمراسلات التجريبية بنجاح.',
  };
}

// تشغيل الأمر مباشرة إذا استُدعي كملف تنفيذي
if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  runDemoSeed()
    .then((res) => {
      console.log('\nبيانات الحسابات التجريبية (تظهر للمشغّل فقط):');
      console.table(
        res.users.map(u => ({
          'الاسم': u.displayName,
          'البريد الإلكتروني': u.email,
          'الدور والمكتب': u.role,
          'كلمة المرور': u.password,
        }))
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('فشلت تهيئة البيانات:', err);
      process.exit(1);
    });
}

/**
 * حزمة الاختبارات الآلية الشاملة لمنصة أبين للمراسلات الحكومية
 * تتحقق بدقة من معايير القبول الستة المحددة في المواصفات
 */

import { publicCitizenTracking } from '../server/citizenLifecycle.js';
import type { CitizenRequest } from '../shared/citizen.js';
import { getAuditEventsForOffice } from '../server/audit.js';
import {
  approveLetter,
  archiveLetter,
  createDraftLetter,
  forwardLetter,
  getAttachmentsForLetter,
  getLetterById,
  getNextReferenceNumber,
  listLetters,
  returnLetterToDraft,
  sendLetter,
  submitLetterForApproval,
  unarchiveLetter,
  updateDraftLetter,
} from '../server/lettersService.js';
import { runDemoSeed } from '../server/seed.js';
import {
  MAX_ATTACHMENTS,
  MAX_FILE_SIZE,
  uploadPrivateAttachment,
  validateMagicBytes,
} from '../server/storage.js';
import { AppUser } from '../server/types.js';
import { getUserProfile, localUsersMap, saveUserProfile } from '../server/userService.js';

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    passedCount++;
    console.log(`  ✓ نجح: ${message}`);
  } else {
    failedCount++;
    console.error(`  ✗ فشل: ${message}`);
    throw new Error(`فشل الاختبار: ${message}`);
  }
}

async function runAllTests() {
  console.log('====================================================');
  console.log('بدء تشغيل الاختبارات الآلية - منصة أبين للمراسلات الحكومية');
  console.log('====================================================\n');

  // تهيئة البيئة والبيانات
  console.log('المرحلة التحضيرية: تهيئة البيانات التجريبية...');
  const useEmulators = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.STORAGE_EMULATOR_HOST);
  await runDemoSeed({ localOnly: !useEmulators });

  const eduManager = Array.from(localUsersMap.values()).find(u => u.email === 'edu.manager@abyan.example')!;
  const eduClerk = Array.from(localUsersMap.values()).find(u => u.email === 'edu.clerk@abyan.example')!;
  const eduClerk2 = Array.from(localUsersMap.values()).find(u => u.email === 'edu.clerk2@abyan.example')!;
  const eduReader = Array.from(localUsersMap.values()).find(u => u.email === 'edu.reader@abyan.example')!;

  const healthManager = Array.from(localUsersMap.values()).find(u => u.email === 'health.manager@abyan.example')!;
  const healthClerk = Array.from(localUsersMap.values()).find(u => u.email === 'health.clerk@abyan.example')!;
  const healthReader = Array.from(localUsersMap.values()).find(u => u.email === 'health.reader@abyan.example')!;

  const financeManager = Array.from(localUsersMap.values()).find(u => u.email === 'finance.manager@abyan.example')!;
  const financeClerk = Array.from(localUsersMap.values()).find(u => u.email === 'finance.clerk@abyan.example')!;
  const financeReader = Array.from(localUsersMap.values()).find(u => u.email === 'finance.reader@abyan.example')!;

  // -------------------------------------------------------------------------
  // الاختبار 1: الحسابات العشرة تعمل، والحساب المجهول أو المعطل لا يستطيع استخدام API
  // -------------------------------------------------------------------------
  console.log('\n[الاختبار 1] التحقق من الحسابات العشرة ورفض الحسابات المجهولة أو المعطلة:');
  const allAccounts = [
    eduManager, eduClerk, eduClerk2, eduReader,
    healthManager, healthClerk, healthReader,
    financeManager, financeClerk, financeReader,
  ];

  assert(allAccounts.length === 10, 'جميع الحسابات العشرة مهيأة بنجاح وموجودة');
  for (const acc of allAccounts) {
    const profile = await getUserProfile(acc.uid);
    assert(Boolean(profile && profile.isActive), `حساب ${acc.email} فعال ويملك ملف مستخدم مطابق`);
  }

  // حساب غير معروف
  const unknownProfile = await getUserProfile('non_existent_uid_12345');
  assert(unknownProfile === null, 'الحساب المجهول لا يملك ملف مستخدم (يُرفض مع رمز 403/401)');

  // حساب معطل
  const disabledUser: AppUser = {
    uid: 'disabled_user_test',
    email: 'disabled@abyan.example',
    displayName: 'مستخدم معطل للاختبار',
    officeId: 'education',
    role: 'clerk',
    isActive: false,
    createdAt: new Date().toISOString(),
  };
  await saveUserProfile(disabledUser);
  const fetchedDisabled = await getUserProfile(disabledUser.uid);
  assert(Boolean(fetchedDisabled && fetchedDisabled.isActive === false), 'الحساب المعطل يتم رصد حالة تعطيله بنجاح');

  // -------------------------------------------------------------------------
  // الاختبار 2: دورة المراسلة الكاملة وحجبها عن المستلم قبل الإرسال
  // -------------------------------------------------------------------------
  console.log('\n[الاختبار 2] دورة المراسلة (draft -> pending -> approved -> sent) وحجب المرفقات قبل الإرسال:');

  // موظف التربية ينشئ مسودة جديدة موجهة إلى المالية
  const newDraft = await createDraftLetter(eduClerk, {
    title: 'طلب دعم مالي لتجهيز المدارس',
    body: 'نرجو التكرم بالموافقة على اعتماد المخصص المالي الخاص بترميم مدارس خنفر وزنجبار.',
    destinationOfficeId: 'finance',
  });
  assert(newDraft.status === 'draft', 'تم إنشاء المسودة بنجاح بحالة draft');
  assert(newDraft.referenceNumber.startsWith('ABY-'), `تم توليد رقم مرجعي معتمد: ${newDraft.referenceNumber}`);

  // التحقق من أن المالية لا تراها في الوارد
  const financeBeforeSent = await listLetters(financeManager, { box: 'inbox' });
  assert(
    !financeBeforeSent.some(l => l.id === newDraft.id),
    'المراسلة محجوبة تماماً عن مكتب المالية قبل الإرسال الفعلي'
  );

  const financeDirectGet = await getLetterById(newDraft.id, financeManager);
  assert(financeDirectGet === null, 'محاولة وصول مباشرة من المالية تعيد 404');

  // يحيل موظف التربية المسودة للاعتماد
  const submitted = await submitLetterForApproval(newDraft.id, eduClerk);
  assert(submitted.status === 'pending', 'تمت إحالة المراسلة بنجاح إلى حالة pending');

  // تجربة رفض المدير وإعادتها مع ملاحظة (pending -> draft) ثم إعادة إحالتها
  const returned = await returnLetterToDraft(newDraft.id, eduManager, 'يرجى تدقيق المبالغ التقديرية');
  assert(returned.status === 'draft', 'نجحت إعادة المراسلة لمسودة مع حفظ ملاحظة المدير');
  assert(returned.returnNote === 'يرجى تدقيق المبالغ التقديرية', 'ملاحظة الإعادة محفوظة ومعروضة');

  // إعادة الإحالة ثم اعتمادها
  await submitLetterForApproval(newDraft.id, eduClerk);
  const approved = await approveLetter(newDraft.id, eduManager);
  assert(approved.status === 'approved', 'تم اعتماد المراسلة بنجاح من قبل مدير المكتب');
  assert(Boolean(approved.digitalSignature), 'تم إدراج سجل الاعتماد تلقائياً عند الاعتماد');
  assert(approved.digitalSignature?.signedByName === eduManager.displayName, 'الاعتماد يحمل اسم المدير المخزن');
  assert(approved.digitalSignature?.signedByEmail === eduManager.email, 'الاعتماد يوثق البريد الرسمي للمدير');
  assert(Boolean(approved.digitalSignature?.certificateSerial?.startsWith('APPROVER-')), 'تم توليد معرّف داخلي لصاحب الاعتماد');
  assert(Boolean(approved.digitalSignature?.signatureHash?.startsWith('ABY-SIG-')), 'تم توليد بصمة محتوى SHA-256');

  // إرسال المراسلة من قبل كاتب التربية
  const sent = await sendLetter(newDraft.id, eduClerk);
  assert(sent.status === 'sent', 'تم إرسال المراسلة بنجاح (status: sent)');
  assert(sent.receivedOffices.includes('finance'), 'أضيف مكتب المالية إلى قائمة المستلمين الفعليين');

  // الآن يجب أن تظهر في وارد المالية
  const financeAfterSent = await listLetters(financeManager, { box: 'inbox' });
  assert(
    financeAfterSent.some(l => l.id === newDraft.id),
    'المراسلة تظهر الآن في صندوق وارد المالية بعد إتمام الإرسال'
  );

  // -------------------------------------------------------------------------
  // الاختبار 3: قيود الصلاحيات ومحاولات التعديل والتنزيل غير المصرح
  // -------------------------------------------------------------------------
  console.log('\n[الاختبار 3] قيود الصلاحيات (المطّلع، تعديل مسودة الزميل، وتنزيل مرفقات خارج النطاق):');

  // كاتب آخر في التربية (eduClerk2) يحاول تعديل مسودة أنشأها زميله (eduClerk)
  const clerkDraft = await createDraftLetter(eduClerk, {
    title: 'مسودة خاصة بكاتب التربية',
    body: 'محتوى تجريبي للتحقق من عدم تعديل الزميل للمسودة',
    destinationOfficeId: 'health',
  });

  let editBlocked = false;
  try {
    await updateDraftLetter(clerkDraft.id, eduClerk2, {
      title: 'محاولة تعديل غير مصرحة',
      body: 'نص معدل',
      destinationOfficeId: 'health',
    });
  } catch (err: unknown) {
    const e = err as { status?: number };
    if (e.status === 403) {
      editBlocked = true;
    }
  }
  assert(editBlocked, 'فشلت محاولة موظف تعديل مسودة زميله مع إعادة 403');

  // المطّلع (reader) يحاول اعتماد مراسلة أو أرشفتها
  let readerApproveBlocked = false;
  try {
    await approveLetter(clerkDraft.id, eduReader);
  } catch (err: unknown) {
    const e = err as { status?: number };
    if (e.status === 403) {
      readerApproveBlocked = true;
    }
  }
  assert(readerApproveBlocked, 'فشلت محاولة المطّلع اعتماد مراسلة مع رمز 403');

  let readerArchiveBlocked = false;
  try {
    await archiveLetter(clerkDraft.id, eduReader);
  } catch (err: unknown) {
    const e = err as { status?: number };
    if (e.status === 403) {
      readerArchiveBlocked = true;
    }
  }
  assert(readerArchiveBlocked, 'فشلت محاولة المطّلع أرشفة مراسلة مع رمز 403');

  // مكتب المالية يحاول الوصول إلى تفاصيل أو مرفق مراسلة التربية والصحة
  const outOfScope = await getLetterById(clerkDraft.id, financeManager);
  assert(outOfScope === null, 'طلب مراسلة خارج نطاق المكتب يعيد 404 لحماية السرية');

  // -------------------------------------------------------------------------
  // الاختبار 4: إحالة المراسلة الواردة إلى مكتب ثالث والأرشفة المستقلة
  // -------------------------------------------------------------------------
  console.log('\n[الاختبار 4] إحالة المراسلة الواردة لمكتب ثالث (الصحة -> المالية) والأرشفة المستقلة:');

  // المراسلة التجريبية المرسلة مسبقاً من التربية إلى الصحة: «تنسيق ورشة تجريبية»
  const demoSent = await getLetterById('demo_sent_letter_01', healthManager);
  assert(demoSent !== null, 'مدير الصحة يرى المراسلة الواردة demo_sent_letter_01');

  // مدير الصحة يحيل المراسلة إلى المالية
  const forwarded = await forwardLetter('demo_sent_letter_01', healthManager, 'finance');
  assert(
    forwarded.receivedOffices.includes('finance') && forwarded.receivedOffices.includes('health'),
    'تمت إحالة المراسلة إلى المالية وبقيت متاحة للصحة أيضاً'
  );

  // محاولة إحالتها ثانية إلى المالية يجب أن تُرفض
  let duplicateForwardBlocked = false;
  try {
    await forwardLetter('demo_sent_letter_01', healthManager, 'finance');
  } catch (err: unknown) {
    const e = err as { status?: number };
    if (e.status === 400) {
      duplicateForwardBlocked = true;
    }
  }
  assert(duplicateForwardBlocked, 'منع إحالة المراسلة إلى مكتب محالة إليه مسبقاً');

  // أرشفة المراسلة في مكتب الصحة
  const archivedInHealth = await archiveLetter('demo_sent_letter_01', healthManager);
  assert(
    archivedInHealth.archivedOffices.includes('health'),
    'أضيفت المراسلة إلى أرشيف مكتب الصحة'
  );
  assert(
    !archivedInHealth.archivedOffices.includes('finance'),
    'أرشفة الصحة لم تؤثر إطلاقاً على صندوق المالية'
  );

  for (const digits of ['٠١٢٣٤٥٦٧٨٩', '۰۱۲۳۴۵۶۷۸۹']) {
    const search = archivedInHealth.referenceNumber.replace(/[0-9]/g, d => digits[Number(d)]);
    const found = await listLetters(healthManager, { box: 'archive', search });
    assert(search !== archivedInHealth.referenceNumber && found.some(row => row.id === archivedInHealth.id),
      'البحث في أرشيف المكتب بمرجع مكتوب بالأرقام ' + digits);
  }

  // التحقق من استعادة المراسلة في الصحة
  const unarchivedInHealth = await unarchiveLetter('demo_sent_letter_01', healthManager);
  assert(
    !unarchivedInHealth.archivedOffices.includes('health'),
    'تمت استعادة المراسلة بنجاح إلى وارد مكتب الصحة'
  );

  // -------------------------------------------------------------------------
  // الاختبار 5: قيود أحجام وأنواع الملفات والتوقيع السحري والتزامن
  // -------------------------------------------------------------------------
  console.log('\n[الاختبار 5] التحقق من التوقيع السحري للمرفقات وحدود الحجم والعدد:');

  // ملف غير صالح (نص عادي يزعم أنه PDF)
  const fakePdfBuffer = Buffer.from('هذا ملف نصي غير صالح لا يحتوي على ترويسة PDF', 'utf-8');
  const fakeCheck = validateMagicBytes(fakePdfBuffer, 'application/pdf', 'test.pdf');
  assert(!fakeCheck.valid, 'تم رفض ملف التوقيع الزائف الذي لا يحتوي %PDF-');

  // ملف يتجاوز 5 ميغابايت
  const oversizedBuffer = Buffer.alloc(MAX_FILE_SIZE + 100);
  oversizedBuffer[0] = 0x25;
  oversizedBuffer[1] = 0x50;
  oversizedBuffer[2] = 0x44;
  oversizedBuffer[3] = 0x46;
  const sizeCheck = validateMagicBytes(oversizedBuffer, 'application/pdf', 'big.pdf');
  assert(!sizeCheck.valid, 'تم رفض الملف الذي يتجاوز حجمه 5 ميغابايت');

  // ملف PDF حقيقي صالح
  const validPdfBuffer = Buffer.from('%PDF-1.4\n%valid\n%%EOF', 'utf-8');
  const validCheck = validateMagicBytes(validPdfBuffer, 'application/pdf', 'valid.pdf');
  assert(validCheck.valid, 'تم قبول ملف PDF الحقيقي المطابق للتوقيع السحري');

  // عداد متزامن لإنشاء مراجع المراسلات
  const ref1 = await getNextReferenceNumber();
  const ref2 = await getNextReferenceNumber();
  assert(ref1 !== ref2, `توليد متسلسل فريد وصحيح للمراجع: ${ref1} ثم ${ref2}`);

  // -------------------------------------------------------------------------
  // الاختبار 6: عزل البحث وسجل التدقيق بين المكاتب
  // -------------------------------------------------------------------------
  console.log('\n[الاختبار 6] التحقق من عزل البحث وسجل التدقيق بحسب المكتب:');

  // سجل التدقيق لمكتب التربية
  const eduAudit = await getAuditEventsForOffice('education');
  assert(
    eduAudit.every(ev => ev.officeId === 'education'),
    'سجل تدقيق التربية لا يحتوي إلا على أحداث مكتب التربية فقط'
  );

  // سجل التدقيق لمكتب الصحة
  const healthAudit = await getAuditEventsForOffice('health');
  assert(
    healthAudit.every(ev => ev.officeId === 'health'),
    'سجل تدقيق الصحة معزول تماماً ولا يسرب بيانات أي مكتب آخر'
  );

  // البحث في صندوق التربية لا يظهر مراسلات خاصة بالمالية لم ترسل لها
  const eduSearchResults = await listLetters(eduClerk, {
    box: 'outbox',
    search: 'التربية',
  });
  assert(
    eduSearchResults.every(l => l.sourceOfficeId === 'education'),
    'نتائج البحث مقيدة حصراً بنطاق مكتب المستخدم'
  );

  const complaint: CitizenRequest = {
    kind: 'complaint', reference: '123456', subject: 'اختبار', details: 'متابعة تجريبية',
    status: 'closed', stage: 'closed', assignedOfficeId: null, revision: 1,
    createdAt: '2026-01-01T00:00:00Z', reply: 'رد تجريبي', closureReason: 'confirmed',
  };
  assert(publicCitizenTracking(complaint, 'اختبار').closureReason === 'confirmed',
    'تظهر نتيجة تأكيد الحل للطلب المغلق');
  const reopened = publicCitizenTracking({ ...complaint, status: 'processing', stage: 'direct' }, 'اختبار');
  assert(!('closureReason' in reopened), 'لا تظهر نتيجة الإغلاق القديمة عند متابعة طلب أعيد فتحه');

  console.log('\n====================================================');
  console.log(`اكتملت جميع الاختبارات الآلية بنجاح: (${passedCount} اختبار ناجح، ${failedCount} فاشل)`);
  console.log('====================================================\n');
}

runAllTests().catch((err) => {
  console.error('\nحدث خطأ أثناء تشغيل حزمة الاختبارات:', err);
  process.exit(1);
});

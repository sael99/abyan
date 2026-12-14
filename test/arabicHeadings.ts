import assert from 'node:assert/strict';
import { readArabicDocument } from '../server/ocrEngine.js';
import { scannedImage, scannedPdf } from './scanFixtures.js';

// Controlled regression samples. Exact matches depend on the installed Arabic fonts.
const headings = [
  'مكتب الصحة', 'طلب إفادة', 'محافظة أبين', 'اعتماد المراسلة', 'الأرشيف العام', 'إدارة الخدمات',
  'مكتب التربية', 'التعميم العام', 'وارد ورقي', 'سجل المراسلات', 'طلب استكمال', 'مكتب المالية', '',
];
for (const [mime, render] of [['image/png', scannedImage], ['application/pdf', scannedPdf]] as const) {
  for (const text of headings) {
    const result = await readArabicDocument(render(text), mime);
    assert.equal(result.trim().replace(/\s+/g, ' '), text, mime + ' ' + (text || 'blank'));
  }
  console.log('PASS', mime, headings.length);
}

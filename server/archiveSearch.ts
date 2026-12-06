import { getArchivedCaseAttachments, listArchivedCases } from './caseService.js';
import { enqueueOcr, getOcrRecords, ocrEnabled } from './archiveOcr.js';
import type { AppUser } from './types.js';

export function normalizeArchiveText(text: string): string {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[\p{M}ـ]/gu, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16))
    .replace(/\s+/g, ' ').trim();
}

export async function searchArchive(caller: AppUser, rawQuery: unknown) {
  if (rawQuery !== undefined && (typeof rawQuery !== 'string' || rawQuery.length > 200)) {
    throw { status: 400, message: 'نص البحث يجب ألا يتجاوز 200 حرف' };
  }
  const query = normalizeArchiveText((rawQuery as string | undefined) ?? '');
  const words = query ? query.split(' ') : [];
  const matches = (text: string) => words.every(word => text.includes(word));
  const cases = await listArchivedCases(caller);
  const scoped = new Map<string, Awaited<ReturnType<typeof getArchivedCaseAttachments>>>();
  for (let offset = 0; offset < cases.length; offset += 12) {
    await Promise.all(cases.slice(offset, offset + 12).map(async entry => {
      scoped.set(entry.id, await getArchivedCaseAttachments(entry.id, caller));
    }));
  }
  const files = [...scoped.values()].flat().map(entry => entry.file);
  const records = await getOcrRecords(files);
  await enqueueOcr(files, records);
  const available = new Set(files.map(file => file.id));
  const jobs = [...available].map(id => records.get(id));
  const ocrPending = ocrEnabled && jobs.some(job => !job || job.state === 'queued' || job.state === 'running');
  const ocrFailed = jobs.filter(job => job?.state === 'failed').length;

  return {
    ocrPending,
    ocrFailed,
    cases: cases.flatMap(entry => {
      if (!words.length) return [entry];
      const metadata = [entry.title, entry.referenceNumber, entry.paperIntake?.reference, entry.paperIntake?.sender,
        ...entry.documents.flatMap(document => [document.title, document.referenceNumber])].filter(Boolean).join(' ');
      if (matches(normalizeArchiveText(metadata))) return [entry];
      for (const { file, documentId } of scoped.get(entry.id) ?? []) {
        const rawText = records.get(file.id)?.text;
        if (!rawText) continue;
        const text = normalizeArchiveText(rawText);
        if (!matches(text)) continue;
        const first = text.indexOf(words[0]);
        const start = Math.max(0, first - 55);
        const end = Math.min(text.length, first + 110);
        return [{ ...entry, ocrMatch: {
          documentId, fileName: file.fileName,
          snippet: (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : ''),
        } }];
      }
      return [];
    }),
  };
}


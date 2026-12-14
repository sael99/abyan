import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createWorker, PSM } from 'tesseract.js';

const require = createRequire(import.meta.url);
const languagePath = join(dirname(require.resolve('@tesseract.js-data/ara/package.json')), '4.0.0');
const MAX_PDF_PAGES = 40;
const MAX_TEXT_LENGTH = 100_000;

export async function readArabicDocument(bytes: Buffer, mime: string): Promise<string> {
  const worker = await createWorker('ara', 1, { langPath: languagePath, cacheMethod: 'none', gzip: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function extract(): Promise<string> {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const recognize = async (image: Buffer) => {
      let best = (await worker.recognize(image)).data;
      try {
        if (!best.text.trim()) {
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
          best = (await worker.recognize(image)).data;
        }
        const text = best.text.trim();
        // Recheck uncertain short headings only. Never replace a multi-line page with a single line.
        if (text && (best.confidence >= 90 || text.includes('\n') || text.length > 80)) return text;
        const source = await loadImage(image).catch(() => null);
        if (!source || source.width < 900 || source.width < 2 * source.height) return text;
        const width = 448;
        const preview = createCanvas(width, Math.max(1, Math.round(source.height * width / source.width)));
        preview.getContext('2d').drawImage(source, 0, 0, width, preview.height);
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
        const line = (await worker.recognize(preview.toBuffer('image/png'))).data;
        const candidate = line.text.trim();
        if (line.confidence < 60 || !/[\p{L}\p{N}]{2}/u.test(candidate)) return text;
        if (text && (line.confidence <= best.confidence || candidate.length < text.length * 0.8)) return text;
        return candidate;
      } finally {
        await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      }
    };
    if (mime !== 'application/pdf') return (await recognize(bytes)).slice(0, MAX_TEXT_LENGTH);

    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loading = getDocument({
      data: new Uint8Array(bytes),
      maxImageSize: 25_000_000, stopAtErrors: true,
    });
    try {
      const document = await loading.promise;
      if (document.numPages > MAX_PDF_PAGES) throw new Error('PDF exceeds OCR page limit');
      const pages: string[] = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        const page = await document.getPage(pageNumber);
        try {
          const text = (await page.getTextContent()).items
            .flatMap(item => 'str' in item ? [item.str] : []).join(' ').trim();
          const size = page.getViewport({ scale: 1 });
          const scale = Math.min(3, 2500 / Math.max(size.width, size.height));
          const viewport = page.getViewport({ scale });
          const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
          const context = canvas.getContext('2d');
          await page.render({
            viewport, canvas: canvas as unknown as HTMLCanvasElement,
            canvasContext: context as unknown as CanvasRenderingContext2D,
          }).promise;
          const recognized = await recognize(canvas.toBuffer('image/png'));
          pages.push([text, recognized].filter(Boolean).join('\n'));
        } finally {
          page.cleanup();
        }
      }
      return pages.join('\n').slice(0, MAX_TEXT_LENGTH);
    } finally {
      await loading.destroy();
    }
  }
  try {
    return await Promise.race([
      extract(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('OCR processing timed out')), 4 * 60_000);
        timer.unref();
      }),
    ]);
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

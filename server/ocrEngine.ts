import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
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
      const text = (await worker.recognize(image)).data.text.trim();
      if (text) return text;
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      try {
        return (await worker.recognize(image)).data.text.trim();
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

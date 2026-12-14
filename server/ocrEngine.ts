import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createWorker, PSM } from 'tesseract.js';

const require = createRequire(import.meta.url);
const languagePath = join(dirname(require.resolve('@tesseract.js-data/ara/package.json')), '4.0.0');
const MAX_PDF_PAGES = 40;
const MAX_TEXT_LENGTH = 100_000;

// Search-only fallback for printed Arabic-Indic digit runs. The Arabic language
// model often transcribes these as unrelated Western numbers. Keep its original
// text; separate possible index terms from it and never use them for redaction.
const digitShapes = [
  ['..#.. .###. ##### ##### ##### .###. ..#..'],
  ['##... .###. ..##. ...## ...## ...## ....#'],
  ['#...# ##### .###. ..##. ..##. ...#. ...#.', '##..# .#### .#... ..#.. ..#.. ..#.. ..#..'],
  ['#.#.# ##### .#... .#... .#... .#... .#...', '#.### .#### .#... .##.. ..#.. ..#.. ..#..'],
  ['..##. .##.. ##... ..##. .#... ##... .####'],
  ['..#.. .###. #...# #...# #...# ##..# .###.'],
  ['####. ...#. ...#. ...#. ...## ....# ....#'],
  ['#...# #...# .#.#. .#.#. .#.#. ..#.. ..#..'],
  ['..#.. ..#.. .#.#. .#.#. .#.#. #...# #...#'],
  ['.###. #..#. #..#. ####. ...#. ...## ....#'],
].map(variants => variants.map(shape => Array.from(shape.replace(/ /g, ''), cell => cell === '#' ? 0.85 : 0.1)));

type Glyph = { x: number; y: number; width: number; height: number; center: number };

function indicSearchTerms(pixels: Uint8ClampedArray, width: number, height: number): string[] {
  const ink = (x: number, y: number) => {
    const offset = (y * width + x) * 4;
    return pixels[offset] < 145 && pixels[offset + 3] > 100;
  };
  const terms = new Set<string>();
  const checkRun = (run: Glyph[], before: number, after: number) => {
    if (run.length < 4 || run.length > 20 || terms.size >= 100) return;
    const stride = (run[run.length - 1].center - run[0].center) / (run.length - 1);
    const tall = Math.max(...run.map(g => g.height));
    if (Math.min(before, after) < stride * 0.52 || tall < 15 || stride < 0.81 * tall || stride > 1.15 * tall) return;
    let digits = '';
    for (const glyph of run) {
      const {x, y, width: w, height: h} = glyph;
      // The zero is a small dot and one is a narrow stroke. Reject tiny or
      // uncertain characters rather than returning a partially guessed number.
      if (w < 5 || h < 7 || w >= stride || (h < 0.58 * tall && h >= 0.48 * tall)) return;
      const cells: number[] = [];
      for (let j = 0; j < 7; j++) {
        const top = y + Math.round(j * h / 7), bottom = y + Math.round((j + 1) * h / 7);
        for (let i = 0; i < 5; i++) {
          const left = x + Math.round(i * w / 5), right = x + Math.round((i + 1) * w / 5);
          let dark = 0;
          for (let col = left; col < right; col++) for (let row = top; row < bottom; row++) if (ink(col, row)) dark++;
          cells.push(dark / ((right - left) * (bottom - top)));
        }
      }
      const group = h < tall * 0.48 ? 0 : w / h < 0.385 ? 1 : 2;
      const scores = digitShapes.map((variants, digit) => {
        if (Math.min(digit, 2) !== group) return Infinity;
        return Math.min(...variants.map(shape => shape.reduce((sum, v, k) => sum + (v - cells[k]) ** 2, 0) / cells.length));
      });
      const best = Math.min(...scores);
      if (best > 0.135 || scores.filter(score => score - best < 0.012).length !== 1) return;
      const digit = scores.indexOf(best);
      // Discard narrow strokes resembling six and filled shoulders resembling seven.
      if (digit === 6 && w / h < 0.48) return;
      if (digit === 7 && cells[2] + cells[7] + cells[12] > 0.1) return;
      // A low right shoulder can be a Persian four rather than two or three.
      if ((digit === 2 || digit === 3) && cells[4] + cells[9] - cells[14] < 0.75) return;
      digits += digit;
    }
    terms.add(digits);
  };
  const occupied = (y: number) => {
    for (let x = 0; x < width; x++) if (ink(x, y)) return true;
    return false;
  };
  for (let y = 0; y < height && terms.size < 100;) {
    if (!occupied(y)) { y++; continue; }
    const start = y++;
    while (y < height && occupied(y)) y++;
    if (y - start < 15 || y - start > 180) continue;
    let run: Glyph[] = [], before = Infinity;
    let left = -1, top = y, bottom = start;
    for (let x = 0; x <= width; x++) {
      let filled = false;
      if (x < width) for (let row = start; row < y; row++) {
        if (!ink(x, row)) continue;
        filled = true;
        top = Math.min(row, top);
        bottom = Math.max(row + 1, bottom);
      }
      if (filled) {
        if (left < 0) left = x;
      } else if (left >= 0) {
        const glyph = {x: left, y: top, width: x - left, height: bottom - top, center: (left + x) / 2};
        const previous = run[run.length - 1];
        // Compare long gaps with the whole line: adjacent zeros are both short.
        if (previous && (left - previous.x - previous.width > 2 * (y - start) ||
            (run.length >= 2 && Math.abs((glyph.center - previous.center) / ((previous.center - run[0].center) / (run.length - 1)) - 1) > 0.21))) {
          const gap = left - previous.x - previous.width;
          checkRun(run, before, gap);
          run = [];
          before = gap;
        }
        run.push(glyph);
        left = -1; top = y; bottom = start;
      }
    }
    checkRun(run, before, Infinity);
  }
  return [...terms];
}

export async function readArabicDocument(bytes: Buffer, mime: string, options: { indexDigits?: boolean } = {}): Promise<string> {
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
    const terms = new Set<string>();
    const collect = (canvas: import('@napi-rs/canvas').Canvas) => {
      const { width, height } = canvas;
      if (!options.indexDigits || width * height > 6_250_000 || terms.size >= 100) return;
      const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      for (const term of indicSearchTerms(pixels, width, height)) {
        terms.add(term);
        if (terms.size >= 100) break;
      }
    };
    const finish = (text: string) => {
      const extra = [...terms].filter(term => !text.includes(term));
      // Avoid introducing searchable labels absent from the source document.
      const suffix = extra.length ? '\n≈ ' + extra.join(' ') : '';
      return (text + suffix).slice(0, MAX_TEXT_LENGTH);
    };
    if (mime !== 'application/pdf') {
      const text = await recognize(bytes);
      if (options.indexDigits) {
        try {
          const image = await loadImage(bytes);
          if (image.width * image.height <= 6_250_000) {
            const canvas = createCanvas(image.width, image.height);
            canvas.getContext('2d').drawImage(image, 0, 0);
            collect(canvas);
          }
        } catch { /* Optional indexing must not discard a valid OCR result. */ }
      }
      return finish(text);
    }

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
          try { collect(canvas); } catch { /* Retain the original page text. */ }
          pages.push([text, recognized].filter(Boolean).join('\n'));
        } finally {
          page.cleanup();
        }
      }
      return finish(pages.join('\n'));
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

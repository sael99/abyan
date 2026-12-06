import { createCanvas } from '@napi-rs/canvas';

function scanCanvas(text: string) {
  const canvas = createCanvas(1400, 460);
  const context = canvas.getContext('2d');
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'black';
  context.font = 'bold 105px Arial, DejaVu Sans, sans-serif';
  context.textAlign = 'center';
  context.fillText(text, 700, 250);
  return canvas;
}

export function scannedImage(text: string): Buffer {
  return scanCanvas(text).toBuffer('image/png');
}

export function scannedPdf(text: string): Buffer {
  const image = scanCanvas(text).toBuffer('image/jpeg');
  const content = 'q 700 0 0 230 0 0 cm /Im0 Do Q';
  const objects: Buffer[] = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Count 1 /Kids [3 0 R] >>'),
    Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 700 230] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>'),
    Buffer.concat([Buffer.from('<< /Type /XObject /Subtype /Image /Width 1400 /Height 460 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + image.length + ' >>\nstream\n'), image, Buffer.from('\nendstream')]),
    Buffer.from('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'),
  ];
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n')];
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(parts.reduce((size, part) => size + part.length, 0));
    parts.push(Buffer.from((index + 1) + ' 0 obj\n'), object, Buffer.from('\nendobj\n'));
  }
  const startXref = parts.reduce((size, part) => size + part.length, 0);
  const xref = offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  parts.push(Buffer.from('xref\n0 6\n0000000000 65535 f \n' + xref + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + startXref + '\n%%EOF\n'));
  return Buffer.concat(parts);
}


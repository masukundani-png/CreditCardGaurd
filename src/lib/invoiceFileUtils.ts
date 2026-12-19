const MAX_DATA_URL_LENGTH = 440000;

export interface PreparedInvoiceFile {
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
}

export function formatInvoiceFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function prepareInvoiceFile(file: File): Promise<PreparedInvoiceFile> {
  const mime = (file.type || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name);

  if (!isImage && !isPdf) {
    throw new Error('Please select an image (JPG, PNG, WebP) or a PDF invoice.');
  }

  if (isPdf) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.readAsDataURL(file);
    });
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      throw new Error(
        'PDF is larger than 320 KB. Please compress the PDF or upload a photo/screenshot of the invoice (images are auto-compressed).'
      );
    }
    return {
      fileName: file.name.slice(0, 180),
      mimeType: 'application/pdf',
      fileSize: file.size,
      dataUrl,
    };
  }

  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image file.'));
    el.src = rawUrl;
  });

  const attempts = [
    { maxDim: 1280, quality: 0.72 },
    { maxDim: 1080, quality: 0.62 },
    { maxDim: 900, quality: 0.5 },
    { maxDim: 760, quality: 0.42 },
  ];

  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image compression is not available in this browser.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
      const approxBytes = Math.round((dataUrl.length * 3) / 4);
      const jpegName = file.name.replace(/\.(png|webp|jpeg|jpg)$/i, '') + '.jpg';
      return {
        fileName: jpegName.slice(0, 180),
        mimeType: 'image/jpeg',
        fileSize: approxBytes,
        dataUrl,
      };
    }
  }

  throw new Error('Image is still too large after compression. Try cropping or uploading a smaller photo.');
}

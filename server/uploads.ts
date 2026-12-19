import { extname } from 'node:path';
import { fileTypeFromFile } from 'file-type';
import type { Attachment } from '../shared/types.ts';
import { HttpError } from './errors.ts';

const IMAGE_TYPES: Record<string, string[]> = {
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'image/avif': ['.avif'],
};

const IMAGE_EXTENSIONS = new Set(Object.values(IMAGE_TYPES).flat());

type FileRule = { exts: string[]; mimes: string[]; canonical: string };

const FILE_RULES: FileRule[] = [
  { exts: ['.pdf'], mimes: ['application/pdf'], canonical: 'application/pdf' },
  { exts: ['.txt', '.log'], mimes: ['text/plain'], canonical: 'text/plain' },
  { exts: ['.md'], mimes: ['text/markdown', 'text/plain'], canonical: 'text/markdown' },
  { exts: ['.csv'], mimes: ['text/csv', 'application/vnd.ms-excel', 'text/plain'], canonical: 'text/csv' },
  { exts: ['.json'], mimes: ['application/json', 'text/plain'], canonical: 'application/json' },
  { exts: ['.zip'], mimes: ['application/zip', 'application/x-zip-compressed', 'multipart/x-zip'], canonical: 'application/zip' },
  {
    exts: ['.docx'],
    mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip'],
    canonical: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  { exts: ['.doc'], mimes: ['application/msword'], canonical: 'application/msword' },
  {
    exts: ['.xlsx'],
    mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip'],
    canonical: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  { exts: ['.xls'], mimes: ['application/vnd.ms-excel'], canonical: 'application/vnd.ms-excel' },
  {
    exts: ['.pptx'],
    mimes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip'],
    canonical: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  { exts: ['.ppt'], mimes: ['application/vnd.ms-powerpoint'], canonical: 'application/vnd.ms-powerpoint' },
  { exts: ['.mp3'], mimes: ['audio/mpeg', 'audio/mp3'], canonical: 'audio/mpeg' },
  { exts: ['.m4a'], mimes: ['audio/mp4', 'audio/x-m4a'], canonical: 'audio/mp4' },
  { exts: ['.ogg'], mimes: ['audio/ogg', 'application/ogg'], canonical: 'audio/ogg' },
  { exts: ['.wav'], mimes: ['audio/wav', 'audio/x-wav', 'audio/wave'], canonical: 'audio/wav' },
  { exts: ['.mp4'], mimes: ['video/mp4'], canonical: 'video/mp4' },
  { exts: ['.webm'], mimes: ['video/webm'], canonical: 'video/webm' },
];

const GENERIC_MIMES = new Set(['', 'application/octet-stream']);

export function normalizeUploadMime(mime: string): string {
  return mime.toLowerCase().split(';')[0]?.trim() ?? '';
}

export function safeExtension(filename: string): string {
  const ext = extname(filename).toLowerCase().replace(/[^.a-z0-9]/g, '');
  return ext.length > 1 && ext.length <= 12 ? ext : '.bin';
}

export function sanitizeOriginalName(rawName: string): string {
  let name = rawName;
  // Busboy may expose UTF-8 filenames as latin1 code points.
  const codes = Array.from(name).map((char) => char.codePointAt(0) ?? 0);
  const hasNonLatin = codes.some((code) => code > 255);
  const hasHighLatin = codes.some((code) => code >= 128 && code <= 255);
  if (!hasNonLatin && hasHighLatin) {
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    if (decoded && !decoded.includes('\uFFFD')) name = decoded;
  }
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const clean =
    Array.from(base)
      .filter((char) => {
        const code = char.codePointAt(0) ?? 0;
        return code >= 32 && code !== 127;
      })
      .join('')
      .trim() || '未命名文件';
  if (clean.length <= 180) return clean;
  const ext = extname(clean);
  return `${clean.slice(0, Math.max(1, 180 - ext.length))}${ext}`;
}

export async function classifyUploadedFile(
  file: Express.Multer.File,
): Promise<{ originalName: string; mimeType: string; kind: Attachment['kind'] }> {
  const originalName = sanitizeOriginalName(file.originalname);
  const ext = extname(originalName).toLowerCase();
  const claimedMime = normalizeUploadMime(file.mimetype);

  if (IMAGE_EXTENSIONS.has(ext)) {
    const detected = await fileTypeFromFile(file.path);
    if (!detected || !IMAGE_TYPES[detected.mime] || !IMAGE_TYPES[detected.mime]?.includes(ext)) {
      throw new HttpError(415, 'UNSUPPORTED_FILE_TYPE', '图片格式校验失败，仅支持 PNG、JPG、GIF、WebP、AVIF');
    }
    return { originalName, mimeType: detected.mime, kind: 'image' };
  }

  const rule = FILE_RULES.find((candidate) => candidate.exts.includes(ext));
  if (!rule) {
    throw new HttpError(415, 'UNSUPPORTED_FILE_TYPE', '不支持的文件类型');
  }
  if (!rule.mimes.includes(claimedMime) && !GENERIC_MIMES.has(claimedMime)) {
    throw new HttpError(415, 'UNSUPPORTED_FILE_TYPE', '文件扩展名与类型不匹配');
  }
  return { originalName, mimeType: rule.canonical, kind: 'file' };
}

export const UPLOAD_ACCEPT =
  'image/png,image/jpeg,image/gif,image/webp,image/avif,.pdf,.txt,.md,.csv,.json,.zip,.docx,.doc,.xlsx,.xls,.pptx,.ppt,.mp3,.m4a,.ogg,.wav,.mp4,.webm';

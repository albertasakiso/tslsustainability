/**
 * Zero-Dependency PKZIP (Store Method 0 + IEEE 802.3 CRC-32 + UTF-8 Flag) Builder
 *
 * Used to package batch 300 DPI certificate PDFs, official corporate invoices,
 * and audit exports into a standard `.zip` archive entirely in-memory with zero
 * third-party npm dependencies.
 *
 * Spec: PKWARE APPNOTE.TXT (ZIP 2.0, Store method 0, general purpose bit 11 UTF-8).
 */

export interface ZipEntry {
  /** Path / filename inside the archive (e.g. `TSL-CERT-2026-0001.pdf`) */
  name: string;
  /** Raw file bytes */
  data: Uint8Array;
  /** Optional timestamp (defaults to current local time) */
  lastModified?: Date;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * Computes the standard IEEE 802.3 CRC-32 checksum over a byte buffer.
 */
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const safeDate = Number.isFinite(date.getTime()) ? date : new Date();
  const year = Math.min(2107, Math.max(1980, safeDate.getFullYear()));
  const month = safeDate.getMonth() + 1; // 1..12
  const day = safeDate.getDate(); // 1..31
  const hours = safeDate.getHours(); // 0..23
  const minutes = safeDate.getMinutes(); // 0..59
  const seconds = Math.floor(safeDate.getSeconds() / 2); // 0..29 (2-second resolution)

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function sanitizeZipEntryName(rawName: string, index: number): string {
  const normalized = rawName
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
    .map((segment) => segment.replace(/[\x00-\x1f:*?"<>|]/g, '_'))
    .join('/');
  return normalized || `file-${index + 1}.bin`;
}

function deduplicateName(name: string, used: Set<string>): string {
  const lower = name.toLowerCase();
  if (!used.has(lower)) {
    used.add(lower);
    return name;
  }
  const lastSlash = name.lastIndexOf('/');
  const dir = lastSlash >= 0 ? name.slice(0, lastSlash + 1) : '';
  const base = lastSlash >= 0 ? name.slice(lastSlash + 1) : name;
  const lastDot = base.lastIndexOf('.');
  const stem = lastDot > 0 ? base.slice(0, lastDot) : base;
  const ext = lastDot > 0 ? base.slice(lastDot) : '';

  let counter = 2;
  while (true) {
    const candidate = `${dir}${stem} (${counter})${ext}`;
    const key = candidate.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return candidate;
    }
    counter += 1;
  }
}

/**
 * Builds a complete, spec-compliant PKZIP binary archive as a `Uint8Array`.
 */
export function createZipBytes(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const usedNames = new Set<string>();

  const prepared = entries.map((entry, idx) => {
    const cleanName = deduplicateName(sanitizeZipEntryName(entry.name, idx), usedNames);
    const nameBytes = encoder.encode(cleanName);
    const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
    const checksum = crc32(data);
    const { dosTime, dosDate } = encodeDosDateTime(entry.lastModified ?? new Date());
    return {
      nameBytes,
      data,
      checksum,
      dosTime,
      dosDate,
      localHeaderOffset: 0,
    };
  });

  // Compute exact total byte size up front for single-allocation assembly
  let localSectionSize = 0;
  let centralDirSize = 0;
  for (const item of prepared) {
    item.localHeaderOffset = localSectionSize;
    localSectionSize += 30 + item.nameBytes.length + item.data.length;
    centralDirSize += 46 + item.nameBytes.length;
  }
  const eocdSize = 22;
  const totalSize = localSectionSize + centralDirSize + eocdSize;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  let offset = 0;

  // 1. Local File Headers + Stored Payloads
  for (const item of prepared) {
    view.setUint32(offset, 0x04034b50, true); // Local file header signature
    view.setUint16(offset + 4, 20, true); // Version needed to extract (2.0)
    view.setUint16(offset + 6, 0x0800, true); // General purpose bit flag (UTF-8 filename)
    view.setUint16(offset + 8, 0, true); // Compression method: 0 (Store)
    view.setUint16(offset + 10, item.dosTime, true);
    view.setUint16(offset + 12, item.dosDate, true);
    view.setUint32(offset + 14, item.checksum, true);
    view.setUint32(offset + 18, item.data.length, true); // Compressed size
    view.setUint32(offset + 22, item.data.length, true); // Uncompressed size
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true); // Extra field length
    offset += 30;

    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;

    out.set(item.data, offset);
    offset += item.data.length;
  }

  // 2. Central Directory File Headers
  const centralDirOffset = offset;
  for (const item of prepared) {
    view.setUint32(offset, 0x02014b50, true); // Central file header signature
    view.setUint16(offset + 4, 20, true); // Version made by
    view.setUint16(offset + 6, 20, true); // Version needed to extract
    view.setUint16(offset + 8, 0x0800, true); // UTF-8 flag
    view.setUint16(offset + 10, 0, true); // Compression method: 0 (Store)
    view.setUint16(offset + 12, item.dosTime, true);
    view.setUint16(offset + 14, item.dosDate, true);
    view.setUint32(offset + 16, item.checksum, true);
    view.setUint32(offset + 20, item.data.length, true);
    view.setUint32(offset + 24, item.data.length, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true); // Extra field length
    view.setUint16(offset + 32, 0, true); // File comment length
    view.setUint16(offset + 34, 0, true); // Disk number start
    view.setUint16(offset + 36, 0, true); // Internal file attributes
    view.setUint32(offset + 38, 0, true); // External file attributes
    view.setUint32(offset + 42, item.localHeaderOffset, true);
    offset += 46;

    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
  }

  // 3. End of Central Directory Record (EOCD)
  view.setUint32(offset, 0x06054b50, true); // EOCD signature
  view.setUint16(offset + 4, 0, true); // Number of this disk
  view.setUint16(offset + 6, 0, true); // Disk where central directory starts
  view.setUint16(offset + 8, prepared.length, true); // Entries on this disk
  view.setUint16(offset + 10, prepared.length, true); // Total entries
  view.setUint32(offset + 12, centralDirSize, true); // Size of central directory
  view.setUint32(offset + 16, centralDirOffset, true); // Offset of central directory
  view.setUint16(offset + 20, 0, true); // Archive comment length

  return out;
}

/**
 * Builds a PKZIP `.zip` archive as a browser/Node `Blob` (`application/zip`).
 */
export function createZipBlob(entries: ZipEntry[]): Blob {
  const bytes = createZipBytes(entries);
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  return new Blob([buffer], { type: 'application/zip' });
}

/**
 * Triggers a browser download for a generated `.zip` archive.
 */
export function downloadZipArchive(entries: ZipEntry[], filename: string): void {
  const safeFilename = filename.toLowerCase().endsWith('.zip') ? filename : `${filename}.zip`;
  const blob = createZipBlob(entries);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeFilename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

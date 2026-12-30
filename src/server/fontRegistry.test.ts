import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  deleteCustomFont,
  detectFontFormatByMagicBytes,
  extractSfntFontFamily,
  getCustomFontFile,
  listCustomFonts,
  registerCustomFontFromStream,
  sanitizeFontFamilyName,
} from './fontRegistry';

/**
 * Constructs a minimal valid SFNT (TTF) binary containing a `name` table with
 * a Windows UTF-16BE string for `nameID` (16 = Typographic Family, 1 = Font Family).
 */
function buildMinimalTtfWithFamily(familyName: string, nameId = 16): Buffer {
  const utf16Bytes = Buffer.alloc(familyName.length * 2);
  for (let i = 0; i < familyName.length; i++) {
    utf16Bytes.writeUInt16BE(familyName.charCodeAt(i), i * 2);
  }

  const nameTableHeaderSize = 6 + 12; // 1 name record
  const nameTable = Buffer.alloc(nameTableHeaderSize + utf16Bytes.length);
  nameTable.writeUInt16BE(0, 0); // format 0
  nameTable.writeUInt16BE(1, 2); // count = 1
  nameTable.writeUInt16BE(nameTableHeaderSize, 4); // stringOffset
  // NameRecord: platformID=3 (Windows), encodingID=1, languageID=0x0409, nameID, length, offset=0
  nameTable.writeUInt16BE(3, 6);
  nameTable.writeUInt16BE(1, 8);
  nameTable.writeUInt16BE(0x0409, 10);
  nameTable.writeUInt16BE(nameId, 12);
  nameTable.writeUInt16BE(utf16Bytes.length, 14);
  nameTable.writeUInt16BE(0, 16);
  utf16Bytes.copy(nameTable, nameTableHeaderSize);

  const headerAndDirSize = 12 + 16; // offset table + 1 table record
  const ttf = Buffer.alloc(headerAndDirSize + nameTable.length);
  // TrueType sfntVersion: 00 01 00 00
  ttf.writeUInt32BE(0x00010000, 0);
  ttf.writeUInt16BE(1, 4); // numTables = 1
  // TableRecord: 'name'
  ttf.write('name', 12, 'ascii');
  ttf.writeUInt32BE(0, 16); // checksum
  ttf.writeUInt32BE(headerAndDirSize, 20); // offset
  ttf.writeUInt32BE(nameTable.length, 24); // length
  nameTable.copy(ttf, headerAndDirSize);
  return ttf;
}

test('detectFontFormatByMagicBytes validates real TTF/OTF/WOFF2 and rejects fake executables/HTML', () => {
  const ttf = Buffer.from([0x00, 0x01, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]);
  const ttfTrue = Buffer.from('true\0\0\0\0\0\0\0\0', 'ascii');
  const otf = Buffer.from('OTTO\0\0\0\0\0\0\0\0', 'ascii');
  const woff2 = Buffer.from('wOF2\0\0\0\0\0\0\0\0', 'ascii');

  assert.equal(detectFontFormatByMagicBytes(ttf), 'ttf');
  assert.equal(detectFontFormatByMagicBytes(ttfTrue), 'ttf');
  assert.equal(detectFontFormatByMagicBytes(otf), 'otf');
  assert.equal(detectFontFormatByMagicBytes(woff2), 'woff2');

  // Spoofed Windows PE executable renamed to `.ttf`
  const fakeExe = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00', 'latin1');
  const fakeHtml = Buffer.from('<!doctype html><script>alert(1)</script>', 'utf8');
  assert.equal(detectFontFormatByMagicBytes(fakeExe), null);
  assert.equal(detectFontFormatByMagicBytes(fakeHtml), null);
});

test('extractSfntFontFamily parses real UTF-16BE SFNT name table and sanitizes ASS/CSS injection chars', () => {
  const validTtf = buildMinimalTtfWithFamily('Peyda Studio', 16);
  assert.equal(extractSfntFontFamily(validTtf), 'Peyda Studio');

  const maliciousTtf = buildMinimalTtfWithFamily('Peyda,Evil;\n{inject}', 1);
  const extracted = extractSfntFontFamily(maliciousTtf);
  assert.ok(extracted);
  assert.equal(extracted.includes(','), false);
  assert.equal(extracted.includes(';'), false);
  assert.equal(extracted.includes('\n'), false);
  assert.equal(extracted.includes('{'), false);

  assert.equal(sanitizeFontFamilyName('  IranSans;drop\n', 'fallback'), 'IranSans drop');
});

test('registerCustomFontFromStream persists, serves, and deletes custom fonts while blocking traversal & invalid binaries', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-fonts-test-'));
  try {
    const ttfBuf = buildMinimalTtfWithFamily('Estedad Pro', 16);
    const entry = await registerCustomFontFromStream(
      tmpDir,
      Readable.from([ttfBuf]),
      '../../evil/Estedad-Bold.ttf'
    );

    assert.match(entry.id, /^font_[a-f0-9]{12}$/);
    assert.equal(entry.fontFamily, 'Estedad Pro');
    assert.equal(entry.format, 'ttf');
    assert.equal(entry.ffmpegSupported, true);
    assert.equal(entry.originalFilename, 'Estedad-Bold.ttf');

    const listed = listCustomFonts(tmpDir);
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.id, entry.id);

    const fileInfo = getCustomFontFile(tmpDir, entry.id);
    assert.ok(fileInfo);
    assert.equal(fileInfo.mimeType, 'font/ttf');
    assert.ok(fileInfo.filePath.startsWith(path.resolve(tmpDir) + path.sep));

    // Reject path traversal IDs
    assert.equal(getCustomFontFile(tmpDir, '../registry.json'), null);

    // Reject spoofed EXE stream
    await assert.rejects(
      () =>
        registerCustomFontFromStream(
          tmpDir,
          Readable.from([Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00', 'latin1')]),
          'malware.ttf'
        ),
      /Magic|باینری/
    );

    // Delete cleanly
    assert.equal(deleteCustomFont(tmpDir, entry.id), true);
    assert.equal(listCustomFonts(tmpDir).length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

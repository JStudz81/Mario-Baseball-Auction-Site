const zlib = require('zlib');

class XlsxError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function findEocd(buffer) {
  const min = Math.max(0, buffer.length - 22 - 65535);
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  throw new XlsxError('That file is not a readable Excel workbook.');
}

function readZipEntries(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || buffer.readUInt32LE(0) !== 0x04034b50) {
    throw new XlsxError('That file is not a readable Excel workbook.');
  }

  const eocd = findEocd(buffer);
  const entries = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const files = new Map();
  let offset = cdOffset;

  for (let i = 0; i < entries; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new XlsxError('That Excel workbook is damaged.');
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.slice(offset + 46, offset + 46 + nameLen).toString('utf8');
    files.set(name.replace(/\\/g, '/'), {
      name,
      method,
      compressedSize,
      localOffset,
    });
    offset += 46 + nameLen + extraLen + commentLen;
  }

  return files;
}

function inflateEntry(buffer, entry) {
  const local = entry.localOffset;
  if (buffer.readUInt32LE(local) !== 0x04034b50) {
    throw new XlsxError('That Excel workbook is damaged.');
  }
  const nameLen = buffer.readUInt16LE(local + 26);
  const extraLen = buffer.readUInt16LE(local + 28);
  const start = local + 30 + nameLen + extraLen;
  const data = buffer.slice(start, start + entry.compressedSize);
  if (entry.method === 0) {
    return data;
  }
  if (entry.method === 8) {
    return zlib.inflateRawSync(data);
  }
  throw new XlsxError('That Excel workbook uses an unsupported compression method.');
}

function readZipText(buffer, files, name) {
  const normalized = name.replace(/\\/g, '/').replace(/^\//, '');
  const entry = files.get(normalized) || files.get(`/${normalized}`);
  if (!entry) {
    throw new XlsxError(`The workbook is missing ${normalized}.`);
  }
  return inflateEntry(buffer, entry).toString('utf8');
}

function decodeXml(value) {
  return String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function colRow(ref) {
  const match = /^([A-Z]+)(\d+)$/.exec(ref || '');
  if (!match) {
    return null;
  }
  let col = 0;
  for (const ch of match[1]) {
    col = col * 26 + (ch.charCodeAt(0) - 64);
  }
  return { col, row: Number(match[2]) };
}

function parseSharedStrings(xml) {
  if (!xml) {
    return [];
  }
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) => {
    const texts = [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((item) => decodeXml(item[1]));
    return texts.join('');
  });
}

function cellValue(attrs, inner, sharedStrings = []) {
  if (/\bt="inlineStr"/.test(attrs) || inner.includes('<is')) {
    const texts = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1]));
    return texts.join('');
  }
  const value = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
  if (!value) {
    return null;
  }
  const raw = decodeXml(value[1]);
  if (/\bt="s"/.test(attrs)) {
    const index = Number(raw);
    return Number.isInteger(index) ? (sharedStrings[index] ?? raw) : raw;
  }
  return raw;
}

function parseSheet(xml, sharedStrings = []) {
  const rows = new Map();
  const cellRe = /<c\b([^>]*?)\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g;
  let match;
  while ((match = cellRe.exec(xml))) {
    const attrs = match[1] || match[2] || '';
    const inner = match[3] || '';
    const ref = /\br="([A-Z]+\d+)"/.exec(attrs);
    const pos = colRow(ref?.[1]);
    if (!pos) {
      continue;
    }
    const value = cellValue(attrs, inner, sharedStrings);
    if (value == null || value === '') {
      continue;
    }
    if (!rows.has(pos.row)) {
      rows.set(pos.row, new Map());
    }
    rows.get(pos.row).set(pos.col, value);
  }
  return rows;
}

function parseWorkbookSheets(buffer) {
  const files = readZipEntries(buffer);
  const workbook = readZipText(buffer, files, 'xl/workbook.xml');
  const rels = readZipText(buffer, files, 'xl/_rels/workbook.xml.rels');
  let sharedStrings = [];
  try {
    sharedStrings = parseSharedStrings(readZipText(buffer, files, 'xl/sharedStrings.xml'));
  } catch (error) {
    if (!(error instanceof XlsxError)) {
      throw error;
    }
  }
  const relMap = new Map();
  for (const match of rels.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="([^"]+)"/g)) {
    const id = match[1] || match[4];
    const target = match[2] || match[3];
    relMap.set(id, target.replace(/^\//, ''));
  }

  const sheets = [];
  for (const match of workbook.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const attrs = match[1];
    const name = /\bname="([^"]+)"/.exec(attrs)?.[1];
    const relId = /\br:id="([^"]+)"/.exec(attrs)?.[1];
    if (!name || !relId) {
      continue;
    }
    let target = relMap.get(relId);
    if (!target) {
      throw new XlsxError(`The workbook is missing a sheet target for ${name}.`);
    }
    if (!target.startsWith('xl/')) {
      target = `xl/${target.replace(/^\.\//, '')}`;
    }
    sheets.push({
      name: decodeXml(name),
      rows: parseSheet(readZipText(buffer, files, target), sharedStrings),
    });
  }
  return sheets;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildStoredZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const localFull = Buffer.concat([local, name, data]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += localFull.length;
  }

  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralDir, eocd]);
}

module.exports = {
  XlsxError,
  parseWorkbookSheets,
  buildStoredZip,
};

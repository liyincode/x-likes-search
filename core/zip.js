// ZIP32, store only. Original photos are already compressed.
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) {
    value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  return value;
});

/** @param {Uint8Array} bytes */
function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZip() {
  const now = new Date();
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  /** @type {Blob[]} */
  const files = [];
  /** @type {Uint8Array<ArrayBuffer>[]} */
  const directory = [];
  let offset = 0;
  let directorySize = 0;

  /**
   * @param {string} path
   * @param {Uint8Array<ArrayBuffer>} bytes
   */
  function add(path, bytes) {
    const name = encoder.encode(path);
    const size = 30 + name.length + bytes.length;
    const entry = new Uint8Array(46 + name.length);
    if (files.length >= 0xfffe || name.length > 0xffff ||
        offset + size + directorySize + entry.length + 22 >= 0xffffffff) {
      throw new RangeError("Selection exceeds ZIP32 limits");
    }

    const local = new Uint8Array(30);
    const header = new DataView(local.buffer);
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x0800, true); // UTF-8 names
    header.setUint16(10, time, true);
    header.setUint16(12, date, true);
    header.setUint32(14, crc32(bytes), true);
    header.setUint32(18, bytes.length, true);
    header.setUint32(22, bytes.length, true);
    header.setUint16(26, name.length, true);

    const central = new DataView(entry.buffer);
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    entry.set(local.subarray(4), 6); // version needed through extra field length
    central.setUint32(42, offset, true);
    entry.set(name, 46);
    directory.push(entry);
    directorySize += entry.length;
    files.push(new Blob([local, name, bytes]));
    offset += size;
  }

  function finish() {
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...files, ...directory, end], { type: "application/zip" });
  }

  return { add, finish };
}

var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// build/dev/javascript/prelude.mjs
var CustomType = class {
  withFields(fields) {
    let properties = Object.keys(this).map(
      (label) => label in fields ? fields[label] : this[label]
    );
    return new this.constructor(...properties);
  }
};
var List = class {
  static fromArray(array3, tail) {
    let t = tail || new Empty();
    for (let i = array3.length - 1; i >= 0; --i) {
      t = new NonEmpty(array3[i], t);
    }
    return t;
  }
  [Symbol.iterator]() {
    return new ListIterator(this);
  }
  toArray() {
    return [...this];
  }
  atLeastLength(desired) {
    let current = this;
    while (desired-- > 0 && current) current = current.tail;
    return current !== void 0;
  }
  hasLength(desired) {
    let current = this;
    while (desired-- > 0 && current) current = current.tail;
    return desired === -1 && current instanceof Empty;
  }
  countLength() {
    let current = this;
    let length3 = 0;
    while (current) {
      current = current.tail;
      length3++;
    }
    return length3 - 1;
  }
};
function prepend(element, tail) {
  return new NonEmpty(element, tail);
}
function toList(elements, tail) {
  return List.fromArray(elements, tail);
}
var ListIterator = class {
  #current;
  constructor(current) {
    this.#current = current;
  }
  next() {
    if (this.#current instanceof Empty) {
      return { done: true };
    } else {
      let { head, tail } = this.#current;
      this.#current = tail;
      return { value: head, done: false };
    }
  }
};
var Empty = class extends List {
};
var List$Empty = () => new Empty();
var List$isEmpty = (value) => value instanceof Empty;
var NonEmpty = class extends List {
  constructor(head, tail) {
    super();
    this.head = head;
    this.tail = tail;
  }
};
var List$NonEmpty = (head, tail) => new NonEmpty(head, tail);
var List$isNonEmpty = (value) => value instanceof NonEmpty;
var List$NonEmpty$first = (value) => value.head;
var List$NonEmpty$rest = (value) => value.tail;
var BitArray = class {
  /**
   * The size in bits of this bit array's data.
   *
   * @type {number}
   */
  bitSize;
  /**
   * The size in bytes of this bit array's data. If this bit array doesn't store
   * a whole number of bytes then this value is rounded up.
   *
   * @type {number}
   */
  byteSize;
  /**
   * The number of unused high bits in the first byte of this bit array's
   * buffer prior to the start of its data. The value of any unused high bits is
   * undefined.
   *
   * The bit offset will be in the range 0-7.
   *
   * @type {number}
   */
  bitOffset;
  /**
   * The raw bytes that hold this bit array's data.
   *
   * If `bitOffset` is not zero then there are unused high bits in the first
   * byte of this buffer.
   *
   * If `bitOffset + bitSize` is not a multiple of 8 then there are unused low
   * bits in the last byte of this buffer.
   *
   * @type {Uint8Array}
   */
  rawBuffer;
  /**
   * Constructs a new bit array from a `Uint8Array`, an optional size in
   * bits, and an optional bit offset.
   *
   * If no bit size is specified it is taken as `buffer.length * 8`, i.e. all
   * bytes in the buffer make up the new bit array's data.
   *
   * If no bit offset is specified it defaults to zero, i.e. there are no unused
   * high bits in the first byte of the buffer.
   *
   * @param {Uint8Array} buffer
   * @param {number} [bitSize]
   * @param {number} [bitOffset]
   */
  constructor(buffer, bitSize, bitOffset) {
    if (!(buffer instanceof Uint8Array)) {
      throw globalThis.Error(
        "BitArray can only be constructed from a Uint8Array"
      );
    }
    this.bitSize = bitSize ?? buffer.length * 8;
    this.byteSize = Math.trunc((this.bitSize + 7) / 8);
    this.bitOffset = bitOffset ?? 0;
    if (this.bitSize < 0) {
      throw globalThis.Error(`BitArray bit size is invalid: ${this.bitSize}`);
    }
    if (this.bitOffset < 0 || this.bitOffset > 7) {
      throw globalThis.Error(
        `BitArray bit offset is invalid: ${this.bitOffset}`
      );
    }
    if (buffer.length !== Math.trunc((this.bitOffset + this.bitSize + 7) / 8)) {
      throw globalThis.Error("BitArray buffer length is invalid");
    }
    this.rawBuffer = buffer;
  }
  /**
   * Returns a specific byte in this bit array. If the byte index is out of
   * range then `undefined` is returned.
   *
   * When returning the final byte of a bit array with a bit size that's not a
   * multiple of 8, the content of the unused low bits are undefined.
   *
   * @param {number} index
   * @returns {number | undefined}
   */
  byteAt(index4) {
    if (index4 < 0 || index4 >= this.byteSize) {
      return void 0;
    }
    return bitArrayByteAt(this.rawBuffer, this.bitOffset, index4);
  }
  equals(other) {
    if (this.bitSize !== other.bitSize) {
      return false;
    }
    const wholeByteCount = Math.trunc(this.bitSize / 8);
    if (this.bitOffset === 0 && other.bitOffset === 0) {
      for (let i = 0; i < wholeByteCount; i++) {
        if (this.rawBuffer[i] !== other.rawBuffer[i]) {
          return false;
        }
      }
      const trailingBitsCount = this.bitSize % 8;
      if (trailingBitsCount) {
        const unusedLowBitCount = 8 - trailingBitsCount;
        if (this.rawBuffer[wholeByteCount] >> unusedLowBitCount !== other.rawBuffer[wholeByteCount] >> unusedLowBitCount) {
          return false;
        }
      }
    } else {
      for (let i = 0; i < wholeByteCount; i++) {
        const a = bitArrayByteAt(this.rawBuffer, this.bitOffset, i);
        const b = bitArrayByteAt(other.rawBuffer, other.bitOffset, i);
        if (a !== b) {
          return false;
        }
      }
      const trailingBitsCount = this.bitSize % 8;
      if (trailingBitsCount) {
        const a = bitArrayByteAt(
          this.rawBuffer,
          this.bitOffset,
          wholeByteCount
        );
        const b = bitArrayByteAt(
          other.rawBuffer,
          other.bitOffset,
          wholeByteCount
        );
        const unusedLowBitCount = 8 - trailingBitsCount;
        if (a >> unusedLowBitCount !== b >> unusedLowBitCount) {
          return false;
        }
      }
    }
    return true;
  }
  /**
   * Returns this bit array's internal buffer.
   *
   * @deprecated
   *
   * @returns {Uint8Array}
   */
  get buffer() {
    if (this.bitOffset !== 0 || this.bitSize % 8 !== 0) {
      throw new globalThis.Error(
        "BitArray.buffer does not support unaligned bit arrays"
      );
    }
    return this.rawBuffer;
  }
  /**
   * Returns the length in bytes of this bit array's internal buffer.
   *
   * @deprecated
   *
   * @returns {number}
   */
  get length() {
    if (this.bitOffset !== 0 || this.bitSize % 8 !== 0) {
      throw new globalThis.Error(
        "BitArray.length does not support unaligned bit arrays"
      );
    }
    return this.rawBuffer.length;
  }
};
function bitArrayByteAt(buffer, bitOffset, index4) {
  if (bitOffset === 0) {
    return buffer[index4] ?? 0;
  } else {
    const a = buffer[index4] << bitOffset & 255;
    const b = buffer[index4 + 1] >> 8 - bitOffset;
    return a | b;
  }
}
var UtfCodepoint = class {
  constructor(value) {
    this.value = value;
  }
};
function bitArraySlice(bitArray, start, end) {
  end ??= bitArray.bitSize;
  bitArrayValidateRange(bitArray, start, end);
  if (start === end) {
    return new BitArray(new Uint8Array());
  }
  if (start === 0 && end === bitArray.bitSize) {
    return bitArray;
  }
  start += bitArray.bitOffset;
  end += bitArray.bitOffset;
  const startByteIndex = Math.trunc(start / 8);
  const endByteIndex = Math.trunc((end + 7) / 8);
  const byteLength = endByteIndex - startByteIndex;
  let buffer;
  if (startByteIndex === 0 && byteLength === bitArray.rawBuffer.byteLength) {
    buffer = bitArray.rawBuffer;
  } else {
    buffer = new Uint8Array(
      bitArray.rawBuffer.buffer,
      bitArray.rawBuffer.byteOffset + startByteIndex,
      byteLength
    );
  }
  return new BitArray(buffer, end - start, start % 8);
}
function bitArraySliceToInt(bitArray, start, end, isBigEndian, isSigned) {
  bitArrayValidateRange(bitArray, start, end);
  if (start === end) {
    return 0;
  }
  start += bitArray.bitOffset;
  end += bitArray.bitOffset;
  const isStartByteAligned = start % 8 === 0;
  const isEndByteAligned = end % 8 === 0;
  if (isStartByteAligned && isEndByteAligned) {
    return intFromAlignedSlice(
      bitArray,
      start / 8,
      end / 8,
      isBigEndian,
      isSigned
    );
  }
  const size2 = end - start;
  const startByteIndex = Math.trunc(start / 8);
  const endByteIndex = Math.trunc((end - 1) / 8);
  if (startByteIndex == endByteIndex) {
    const mask2 = 255 >> start % 8;
    const unusedLowBitCount = (8 - end % 8) % 8;
    let value = (bitArray.rawBuffer[startByteIndex] & mask2) >> unusedLowBitCount;
    if (isSigned) {
      const highBit = 2 ** (size2 - 1);
      if (value >= highBit) {
        value -= highBit * 2;
      }
    }
    return value;
  }
  if (size2 <= 53) {
    return intFromUnalignedSliceUsingNumber(
      bitArray.rawBuffer,
      start,
      end,
      isBigEndian,
      isSigned
    );
  } else {
    return intFromUnalignedSliceUsingBigInt(
      bitArray.rawBuffer,
      start,
      end,
      isBigEndian,
      isSigned
    );
  }
}
function toBitArray(segments) {
  if (segments.length === 0) {
    return new BitArray(new Uint8Array());
  }
  if (segments.length === 1) {
    const segment = segments[0];
    if (segment instanceof BitArray) {
      return segment;
    }
    if (segment instanceof Uint8Array) {
      return new BitArray(segment);
    }
    return new BitArray(new Uint8Array(
      /** @type {number[]} */
      segments
    ));
  }
  let bitSize = 0;
  let areAllSegmentsNumbers = true;
  for (const segment of segments) {
    if (segment instanceof BitArray) {
      bitSize += segment.bitSize;
      areAllSegmentsNumbers = false;
    } else if (segment instanceof Uint8Array) {
      bitSize += segment.byteLength * 8;
      areAllSegmentsNumbers = false;
    } else {
      bitSize += 8;
    }
  }
  if (areAllSegmentsNumbers) {
    return new BitArray(new Uint8Array(
      /** @type {number[]} */
      segments
    ));
  }
  const buffer = new Uint8Array(Math.trunc((bitSize + 7) / 8));
  let cursor = 0;
  for (let segment of segments) {
    const isCursorByteAligned = cursor % 8 === 0;
    if (segment instanceof BitArray) {
      if (isCursorByteAligned && segment.bitOffset === 0) {
        buffer.set(segment.rawBuffer, cursor / 8);
        cursor += segment.bitSize;
        const trailingBitsCount = segment.bitSize % 8;
        if (trailingBitsCount !== 0) {
          const lastByteIndex = Math.trunc(cursor / 8);
          buffer[lastByteIndex] >>= 8 - trailingBitsCount;
          buffer[lastByteIndex] <<= 8 - trailingBitsCount;
        }
      } else {
        appendUnalignedBits(
          segment.rawBuffer,
          segment.bitSize,
          segment.bitOffset
        );
      }
    } else if (segment instanceof Uint8Array) {
      if (isCursorByteAligned) {
        buffer.set(segment, cursor / 8);
        cursor += segment.byteLength * 8;
      } else {
        appendUnalignedBits(segment, segment.byteLength * 8, 0);
      }
    } else {
      if (isCursorByteAligned) {
        buffer[cursor / 8] = segment;
        cursor += 8;
      } else {
        appendUnalignedBits(new Uint8Array([segment]), 8, 0);
      }
    }
  }
  function appendUnalignedBits(unalignedBits, size2, offset) {
    if (size2 === 0) {
      return;
    }
    const byteSize = Math.trunc(size2 + 7 / 8);
    const highBitsCount = cursor % 8;
    const lowBitsCount = 8 - highBitsCount;
    let byteIndex = Math.trunc(cursor / 8);
    for (let i = 0; i < byteSize; i++) {
      let byte = bitArrayByteAt(unalignedBits, offset, i);
      if (size2 < 8) {
        byte >>= 8 - size2;
        byte <<= 8 - size2;
      }
      buffer[byteIndex] |= byte >> highBitsCount;
      let appendedBitsCount = size2 - Math.max(0, size2 - lowBitsCount);
      size2 -= appendedBitsCount;
      cursor += appendedBitsCount;
      if (size2 === 0) {
        break;
      }
      buffer[++byteIndex] = byte << lowBitsCount;
      appendedBitsCount = size2 - Math.max(0, size2 - highBitsCount);
      size2 -= appendedBitsCount;
      cursor += appendedBitsCount;
    }
  }
  return new BitArray(buffer, bitSize);
}
function sizedInt(value, size2, isBigEndian) {
  if (size2 <= 0) {
    return new Uint8Array();
  }
  if (size2 === 8) {
    return new Uint8Array([value]);
  }
  if (size2 < 8) {
    value <<= 8 - size2;
    return new BitArray(new Uint8Array([value]), size2);
  }
  const buffer = new Uint8Array(Math.trunc((size2 + 7) / 8));
  const trailingBitsCount = size2 % 8;
  const unusedBitsCount = 8 - trailingBitsCount;
  if (size2 <= 32) {
    if (isBigEndian) {
      let i = buffer.length - 1;
      if (trailingBitsCount) {
        buffer[i--] = value << unusedBitsCount & 255;
        value >>= trailingBitsCount;
      }
      for (; i >= 0; i--) {
        buffer[i] = value;
        value >>= 8;
      }
    } else {
      let i = 0;
      const wholeByteCount = Math.trunc(size2 / 8);
      for (; i < wholeByteCount; i++) {
        buffer[i] = value;
        value >>= 8;
      }
      if (trailingBitsCount) {
        buffer[i] = value << unusedBitsCount;
      }
    }
  } else {
    const bigTrailingBitsCount = BigInt(trailingBitsCount);
    const bigUnusedBitsCount = BigInt(unusedBitsCount);
    let bigValue = BigInt(value);
    if (isBigEndian) {
      let i = buffer.length - 1;
      if (trailingBitsCount) {
        buffer[i--] = Number(bigValue << bigUnusedBitsCount);
        bigValue >>= bigTrailingBitsCount;
      }
      for (; i >= 0; i--) {
        buffer[i] = Number(bigValue);
        bigValue >>= 8n;
      }
    } else {
      let i = 0;
      const wholeByteCount = Math.trunc(size2 / 8);
      for (; i < wholeByteCount; i++) {
        buffer[i] = Number(bigValue);
        bigValue >>= 8n;
      }
      if (trailingBitsCount) {
        buffer[i] = Number(bigValue << bigUnusedBitsCount);
      }
    }
  }
  if (trailingBitsCount) {
    return new BitArray(buffer, size2);
  }
  return buffer;
}
function intFromAlignedSlice(bitArray, start, end, isBigEndian, isSigned) {
  const byteSize = end - start;
  if (byteSize <= 6) {
    return intFromAlignedSliceUsingNumber(
      bitArray.rawBuffer,
      start,
      end,
      isBigEndian,
      isSigned
    );
  } else {
    return intFromAlignedSliceUsingBigInt(
      bitArray.rawBuffer,
      start,
      end,
      isBigEndian,
      isSigned
    );
  }
}
function intFromAlignedSliceUsingNumber(buffer, start, end, isBigEndian, isSigned) {
  const byteSize = end - start;
  let value = 0;
  if (isBigEndian) {
    for (let i = start; i < end; i++) {
      value *= 256;
      value += buffer[i];
    }
  } else {
    for (let i = end - 1; i >= start; i--) {
      value *= 256;
      value += buffer[i];
    }
  }
  if (isSigned) {
    const highBit = 2 ** (byteSize * 8 - 1);
    if (value >= highBit) {
      value -= highBit * 2;
    }
  }
  return value;
}
function intFromAlignedSliceUsingBigInt(buffer, start, end, isBigEndian, isSigned) {
  const byteSize = end - start;
  let value = 0n;
  if (isBigEndian) {
    for (let i = start; i < end; i++) {
      value *= 256n;
      value += BigInt(buffer[i]);
    }
  } else {
    for (let i = end - 1; i >= start; i--) {
      value *= 256n;
      value += BigInt(buffer[i]);
    }
  }
  if (isSigned) {
    const highBit = 1n << BigInt(byteSize * 8 - 1);
    if (value >= highBit) {
      value -= highBit * 2n;
    }
  }
  return Number(value);
}
function intFromUnalignedSliceUsingNumber(buffer, start, end, isBigEndian, isSigned) {
  const isStartByteAligned = start % 8 === 0;
  let size2 = end - start;
  let byteIndex = Math.trunc(start / 8);
  let value = 0;
  if (isBigEndian) {
    if (!isStartByteAligned) {
      const leadingBitsCount = 8 - start % 8;
      value = buffer[byteIndex++] & (1 << leadingBitsCount) - 1;
      size2 -= leadingBitsCount;
    }
    while (size2 >= 8) {
      value *= 256;
      value += buffer[byteIndex++];
      size2 -= 8;
    }
    if (size2 > 0) {
      value *= 2 ** size2;
      value += buffer[byteIndex] >> 8 - size2;
    }
  } else {
    if (isStartByteAligned) {
      let size3 = end - start;
      let scale = 1;
      while (size3 >= 8) {
        value += buffer[byteIndex++] * scale;
        scale *= 256;
        size3 -= 8;
      }
      value += (buffer[byteIndex] >> 8 - size3) * scale;
    } else {
      const highBitsCount = start % 8;
      const lowBitsCount = 8 - highBitsCount;
      let size3 = end - start;
      let scale = 1;
      while (size3 >= 8) {
        const byte = buffer[byteIndex] << highBitsCount | buffer[byteIndex + 1] >> lowBitsCount;
        value += (byte & 255) * scale;
        scale *= 256;
        size3 -= 8;
        byteIndex++;
      }
      if (size3 > 0) {
        const lowBitsUsed = size3 - Math.max(0, size3 - lowBitsCount);
        let trailingByte = (buffer[byteIndex] & (1 << lowBitsCount) - 1) >> lowBitsCount - lowBitsUsed;
        size3 -= lowBitsUsed;
        if (size3 > 0) {
          trailingByte *= 2 ** size3;
          trailingByte += buffer[byteIndex + 1] >> 8 - size3;
        }
        value += trailingByte * scale;
      }
    }
  }
  if (isSigned) {
    const highBit = 2 ** (end - start - 1);
    if (value >= highBit) {
      value -= highBit * 2;
    }
  }
  return value;
}
function intFromUnalignedSliceUsingBigInt(buffer, start, end, isBigEndian, isSigned) {
  const isStartByteAligned = start % 8 === 0;
  let size2 = end - start;
  let byteIndex = Math.trunc(start / 8);
  let value = 0n;
  if (isBigEndian) {
    if (!isStartByteAligned) {
      const leadingBitsCount = 8 - start % 8;
      value = BigInt(buffer[byteIndex++] & (1 << leadingBitsCount) - 1);
      size2 -= leadingBitsCount;
    }
    while (size2 >= 8) {
      value *= 256n;
      value += BigInt(buffer[byteIndex++]);
      size2 -= 8;
    }
    if (size2 > 0) {
      value <<= BigInt(size2);
      value += BigInt(buffer[byteIndex] >> 8 - size2);
    }
  } else {
    if (isStartByteAligned) {
      let size3 = end - start;
      let shift = 0n;
      while (size3 >= 8) {
        value += BigInt(buffer[byteIndex++]) << shift;
        shift += 8n;
        size3 -= 8;
      }
      value += BigInt(buffer[byteIndex] >> 8 - size3) << shift;
    } else {
      const highBitsCount = start % 8;
      const lowBitsCount = 8 - highBitsCount;
      let size3 = end - start;
      let shift = 0n;
      while (size3 >= 8) {
        const byte = buffer[byteIndex] << highBitsCount | buffer[byteIndex + 1] >> lowBitsCount;
        value += BigInt(byte & 255) << shift;
        shift += 8n;
        size3 -= 8;
        byteIndex++;
      }
      if (size3 > 0) {
        const lowBitsUsed = size3 - Math.max(0, size3 - lowBitsCount);
        let trailingByte = (buffer[byteIndex] & (1 << lowBitsCount) - 1) >> lowBitsCount - lowBitsUsed;
        size3 -= lowBitsUsed;
        if (size3 > 0) {
          trailingByte <<= size3;
          trailingByte += buffer[byteIndex + 1] >> 8 - size3;
        }
        value += BigInt(trailingByte) << shift;
      }
    }
  }
  if (isSigned) {
    const highBit = 2n ** BigInt(end - start - 1);
    if (value >= highBit) {
      value -= highBit * 2n;
    }
  }
  return Number(value);
}
function bitArrayValidateRange(bitArray, start, end) {
  if (start < 0 || start > bitArray.bitSize || end < start || end > bitArray.bitSize) {
    const msg = `Invalid bit array slice: start = ${start}, end = ${end}, bit size = ${bitArray.bitSize}`;
    throw new globalThis.Error(msg);
  }
}
var utf8Encoder;
function stringBits(string4) {
  utf8Encoder ??= new TextEncoder();
  return utf8Encoder.encode(string4);
}
var Result = class _Result extends CustomType {
  static isResult(data2) {
    return data2 instanceof _Result;
  }
};
var Ok = class extends Result {
  constructor(value) {
    super();
    this[0] = value;
  }
  isOk() {
    return true;
  }
};
var Result$Ok = (value) => new Ok(value);
var Result$isOk = (value) => value instanceof Ok;
var Error2 = class extends Result {
  constructor(detail) {
    super();
    this[0] = detail;
  }
  isOk() {
    return false;
  }
};
var Result$Error = (detail) => new Error2(detail);
var Result$isError = (value) => value instanceof Error2;
function isEqual(x, y) {
  let values2 = [x, y];
  while (values2.length) {
    let a = values2.pop();
    let b = values2.pop();
    if (a === b) continue;
    if (!isObject(a) || !isObject(b)) return false;
    let unequal = !structurallyCompatibleObjects(a, b) || unequalDates(a, b) || unequalBuffers(a, b) || unequalArrays(a, b) || unequalMaps(a, b) || unequalSets(a, b) || unequalRegExps(a, b);
    if (unequal) return false;
    const proto = Object.getPrototypeOf(a);
    if (proto !== null && typeof proto.equals === "function") {
      try {
        if (a.equals(b)) continue;
        else return false;
      } catch {
      }
    }
    let [keys2, get2] = getters(a);
    const ka = keys2(a);
    const kb = keys2(b);
    if (ka.length !== kb.length) return false;
    for (let k of ka) {
      values2.push(get2(a, k), get2(b, k));
    }
  }
  return true;
}
function getters(object3) {
  if (object3 instanceof Map) {
    return [(x) => x.keys(), (x, y) => x.get(y)];
  } else {
    let extra = object3 instanceof globalThis.Error ? ["message"] : [];
    return [(x) => [...extra, ...Object.keys(x)], (x, y) => x[y]];
  }
}
function unequalDates(a, b) {
  return a instanceof Date && (a > b || a < b);
}
function unequalBuffers(a, b) {
  return !(a instanceof BitArray) && a.buffer instanceof ArrayBuffer && a.BYTES_PER_ELEMENT && !(a.byteLength === b.byteLength && a.every((n, i) => n === b[i]));
}
function unequalArrays(a, b) {
  return Array.isArray(a) && a.length !== b.length;
}
function unequalMaps(a, b) {
  return a instanceof Map && a.size !== b.size;
}
function unequalSets(a, b) {
  return a instanceof Set && (a.size != b.size || [...a].some((e) => !b.has(e)));
}
function unequalRegExps(a, b) {
  return a instanceof RegExp && (a.source !== b.source || a.flags !== b.flags);
}
function isObject(a) {
  return typeof a === "object" && a !== null;
}
function structurallyCompatibleObjects(a, b) {
  if (typeof a !== "object" && typeof b !== "object" && (!a || !b))
    return false;
  let nonstructural = [Promise, WeakSet, WeakMap, Function];
  if (nonstructural.some((c) => a instanceof c)) return false;
  return a.constructor === b.constructor;
}
function remainderInt(a, b) {
  if (b === 0) {
    return 0;
  } else {
    return a % b;
  }
}
function makeError(variant, file, module, line, fn, message, extra) {
  let error = new globalThis.Error(message);
  error.gleam_error = variant;
  error.file = file;
  error.module = module;
  error.line = line;
  error.function = fn;
  error.fn = fn;
  for (let k in extra) error[k] = extra[k];
  return error;
}

// build/dev/javascript/gleam_stdlib/gleam/option.mjs
var Some = class extends CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
};
var None = class extends CustomType {
};
function to_result(option, e) {
  if (option instanceof Some) {
    let a = option[0];
    return new Ok(a);
  } else {
    return new Error2(e);
  }
}
function from_result(result) {
  if (result instanceof Ok) {
    let a = result[0];
    return new Some(a);
  } else {
    return new None();
  }
}

// build/dev/javascript/gleam_stdlib/dict.mjs
var referenceMap = /* @__PURE__ */ new WeakMap();
var tempDataView = /* @__PURE__ */ new DataView(
  /* @__PURE__ */ new ArrayBuffer(8)
);
var referenceUID = 0;
function hashByReference(o) {
  const known = referenceMap.get(o);
  if (known !== void 0) {
    return known;
  }
  const hash = referenceUID++;
  if (referenceUID === 2147483647) {
    referenceUID = 0;
  }
  referenceMap.set(o, hash);
  return hash;
}
function hashMerge(a, b) {
  return a ^ b + 2654435769 + (a << 6) + (a >> 2) | 0;
}
function hashString(s) {
  let hash = 0;
  const len = s.length;
  for (let i = 0; i < len; i++) {
    hash = Math.imul(31, hash) + s.charCodeAt(i) | 0;
  }
  return hash;
}
function hashNumber(n) {
  tempDataView.setFloat64(0, n);
  const i = tempDataView.getInt32(0);
  const j = tempDataView.getInt32(4);
  return Math.imul(73244475, i >> 16 ^ i) ^ j;
}
function hashBigInt(n) {
  return hashString(n.toString());
}
function hashObject(o) {
  const proto = Object.getPrototypeOf(o);
  if (proto !== null && typeof proto.hashCode === "function") {
    try {
      const code = o.hashCode(o);
      if (typeof code === "number") {
        return code;
      }
    } catch {
    }
  }
  if (o instanceof Promise || o instanceof WeakSet || o instanceof WeakMap) {
    return hashByReference(o);
  }
  if (o instanceof Date) {
    return hashNumber(o.getTime());
  }
  let h = 0;
  if (o instanceof ArrayBuffer) {
    o = new Uint8Array(o);
  }
  if (Array.isArray(o) || o instanceof Uint8Array) {
    for (let i = 0; i < o.length; i++) {
      h = Math.imul(31, h) + getHash(o[i]) | 0;
    }
  } else if (o instanceof Set) {
    o.forEach((v) => {
      h = h + getHash(v) | 0;
    });
  } else if (o instanceof Map) {
    o.forEach((v, k) => {
      h = h + hashMerge(getHash(v), getHash(k)) | 0;
    });
  } else {
    const keys2 = Object.keys(o);
    for (let i = 0; i < keys2.length; i++) {
      const k = keys2[i];
      const v = o[k];
      h = h + hashMerge(getHash(v), hashString(k)) | 0;
    }
  }
  return h;
}
function getHash(u) {
  if (u === null) return 1108378658;
  if (u === void 0) return 1108378659;
  if (u === true) return 1108378657;
  if (u === false) return 1108378656;
  switch (typeof u) {
    case "number":
      return hashNumber(u);
    case "string":
      return hashString(u);
    case "bigint":
      return hashBigInt(u);
    case "object":
      return hashObject(u);
    case "symbol":
      return hashByReference(u);
    case "function":
      return hashByReference(u);
    default:
      return 0;
  }
}
var Dict = class {
  constructor(size2, root) {
    this.size = size2;
    this.root = root;
  }
};
var bits = 5;
var mask = (1 << bits) - 1;
var noElementMarker = /* @__PURE__ */ Symbol();
var generationKey = /* @__PURE__ */ Symbol();
var emptyNode = /* @__PURE__ */ newNode(0);
var emptyDict = /* @__PURE__ */ new Dict(0, emptyNode);
var errorNil = /* @__PURE__ */ Result$Error(void 0);
function makeNode(generation, datamap, nodemap, data2) {
  return {
    // A node is a high-arity (32 in practice) hybrid tree node.
    // Hybrid means that it stores data directly as well as pointers to child nodes.
    //
    // Each node contains 2 bitmaps:
    // - The datamap has a bit set if that slot in the node contains direct data
    // - The nodemap has a bit set if that slot in the node contains another node.
    //
    // Both are exclusive to on another, so datamap & nodemap == 0.
    //
    // Every key/hash value directly correlates to a specific bit by using a trie
    // suffix (least significant bits first) encoding.
    // For example, if the last 5 bits of the hash are 1101, the bit to check for
    // that value is the 13th bit.
    datamap,
    nodemap,
    // The slots itself are stored in a single contiguous array that contains
    // both direct k/v-pairs and child nodes.
    //
    // The direct children come first, followed by the child nodes in _reverse order_:
    //
    //              7654321
    //     datamap: 1000100
    //     nodemap:   10011
    //     data: [key3, value3, key7, value7, child5, child2, child1]
    //            ------------------------->  <---------------------
    //                     datamap                    nodemap
    //
    // Every `1` bit in the datamap corresponds to a pair of [key, value] entries,
    // and every `1` bit in the nodemap corresponds to a child node entry.
    //
    // Children are stored in reverse order to avoid having to store or calculate an
    // "offset" value to skip over the direct children.
    data: data2,
    // The generation is used to track which nodes need to be copied during transient updates.
    // Using a symbol here makes `isEqual` ignore this field.
    [generationKey]: generation
  };
}
function newNode(generation) {
  return makeNode(generation, 0, 0, []);
}
function copyNode(node, generation) {
  if (node[generationKey] === generation) {
    return node;
  }
  const newData = node.data.slice(0);
  return makeNode(generation, node.datamap, node.nodemap, newData);
}
function copyAndSet(node, generation, idx, val) {
  if (node.data[idx] === val) {
    return node;
  }
  node = copyNode(node, generation);
  node.data[idx] = val;
  return node;
}
function copyAndInsertPair(node, generation, bit, idx, key, val) {
  const data2 = node.data;
  const length3 = data2.length;
  const newData = new Array(length3 + 2);
  let readIndex = 0;
  let writeIndex = 0;
  while (readIndex < idx) newData[writeIndex++] = data2[readIndex++];
  newData[writeIndex++] = key;
  newData[writeIndex++] = val;
  while (readIndex < length3) newData[writeIndex++] = data2[readIndex++];
  return makeNode(generation, node.datamap | bit, node.nodemap, newData);
}
function make() {
  return emptyDict;
}
function from(iterable) {
  let transient = toTransient(emptyDict);
  for (const [key, value] of iterable) {
    transient = destructiveTransientInsert(key, value, transient);
  }
  return fromTransient(transient);
}
function get(dict3, key) {
  const result = lookup(dict3.root, key, getHash(key));
  return result !== noElementMarker ? Result$Ok(result) : errorNil;
}
function has(dict3, key) {
  return lookup(dict3.root, key, getHash(key)) !== noElementMarker;
}
function lookup(node, key, hash) {
  for (let shift = 0; shift < 32; shift += bits) {
    const data2 = node.data;
    const bit = hashbit(hash, shift);
    if (node.nodemap & bit) {
      node = data2[data2.length - 1 - index(node.nodemap, bit)];
    } else if (node.datamap & bit) {
      const dataidx = Math.imul(index(node.datamap, bit), 2);
      return isEqual(key, data2[dataidx]) ? data2[dataidx + 1] : noElementMarker;
    } else {
      return noElementMarker;
    }
  }
  const overflow = node.data;
  for (let i = 0; i < overflow.length; i += 2) {
    if (isEqual(key, overflow[i])) {
      return overflow[i + 1];
    }
  }
  return noElementMarker;
}
function toTransient(dict3) {
  return {
    generation: nextGeneration(dict3),
    root: dict3.root,
    size: dict3.size,
    dict: dict3
  };
}
function fromTransient(transient) {
  if (transient.root === transient.dict.root) {
    return transient.dict;
  }
  return new Dict(transient.size, transient.root);
}
function nextGeneration(dict3) {
  const root = dict3.root;
  if (root[generationKey] < Number.MAX_SAFE_INTEGER) {
    return root[generationKey] + 1;
  }
  const queue = [root];
  while (queue.length) {
    const node = queue.pop();
    node[generationKey] = 0;
    const nodeStart = data.length - popcount(node.nodemap);
    for (let i = nodeStart; i < node.data.length; ++i) {
      queue.push(node.data[i]);
    }
  }
  return 1;
}
var globalTransient = /* @__PURE__ */ toTransient(emptyDict);
function insert(dict3, key, value) {
  globalTransient.generation = nextGeneration(dict3);
  globalTransient.size = dict3.size;
  const hash = getHash(key);
  const root = insertIntoNode(globalTransient, dict3.root, key, value, hash, 0);
  if (root === dict3.root) {
    return dict3;
  }
  return new Dict(globalTransient.size, root);
}
function destructiveTransientInsert(key, value, transient) {
  const hash = getHash(key);
  transient.root = insertIntoNode(transient, transient.root, key, value, hash, 0);
  return transient;
}
function insertIntoNode(transient, node, key, value, hash, shift) {
  const data2 = node.data;
  const generation = transient.generation;
  if (shift > 32) {
    for (let i = 0; i < data2.length; i += 2) {
      if (isEqual(key, data2[i])) {
        return copyAndSet(node, generation, i + 1, value);
      }
    }
    transient.size += 1;
    return copyAndInsertPair(node, generation, 0, data2.length, key, value);
  }
  const bit = hashbit(hash, shift);
  if (node.nodemap & bit) {
    const nodeidx2 = data2.length - 1 - index(node.nodemap, bit);
    let child2 = data2[nodeidx2];
    child2 = insertIntoNode(transient, child2, key, value, hash, shift + bits);
    return copyAndSet(node, generation, nodeidx2, child2);
  }
  const dataidx = Math.imul(index(node.datamap, bit), 2);
  if ((node.datamap & bit) === 0) {
    transient.size += 1;
    return copyAndInsertPair(node, generation, bit, dataidx, key, value);
  }
  if (isEqual(key, data2[dataidx])) {
    return copyAndSet(node, generation, dataidx + 1, value);
  }
  const childShift = shift + bits;
  let child = emptyNode;
  child = insertIntoNode(transient, child, key, value, hash, childShift);
  const key2 = data2[dataidx];
  const value2 = data2[dataidx + 1];
  const hash2 = getHash(key2);
  child = insertIntoNode(transient, child, key2, value2, hash2, childShift);
  transient.size -= 1;
  const length3 = data2.length;
  const nodeidx = length3 - 1 - index(node.nodemap, bit);
  const newData = new Array(length3 - 1);
  let readIndex = 0;
  let writeIndex = 0;
  while (readIndex < dataidx) newData[writeIndex++] = data2[readIndex++];
  readIndex += 2;
  while (readIndex <= nodeidx) newData[writeIndex++] = data2[readIndex++];
  newData[writeIndex++] = child;
  while (readIndex < length3) newData[writeIndex++] = data2[readIndex++];
  return makeNode(generation, node.datamap ^ bit, node.nodemap | bit, newData);
}
function fold(dict3, state2, fun) {
  const queue = [dict3.root];
  while (queue.length) {
    const node = queue.pop();
    const data2 = node.data;
    const edgesStart = data2.length - popcount(node.nodemap);
    for (let i = 0; i < edgesStart; i += 2) {
      state2 = fun(state2, data2[i], data2[i + 1]);
    }
    for (let i = edgesStart; i < data2.length; ++i) {
      queue.push(data2[i]);
    }
  }
  return state2;
}
function popcount(n) {
  n -= n >>> 1 & 1431655765;
  n = (n & 858993459) + (n >>> 2 & 858993459);
  return Math.imul(n + (n >>> 4) & 252645135, 16843009) >>> 24;
}
function index(bitmap, bit) {
  return popcount(bitmap & bit - 1);
}
function hashbit(hash, shift) {
  return 1 << (hash >>> shift & mask);
}

// build/dev/javascript/gleam_stdlib/gleam/dict.mjs
function to_list(dict3) {
  return fold(
    dict3,
    toList([]),
    (acc, key, value) => {
      return prepend([key, value], acc);
    }
  );
}
function from_list_loop(loop$transient, loop$list) {
  while (true) {
    let transient = loop$transient;
    let list3 = loop$list;
    if (list3 instanceof Empty) {
      return fromTransient(transient);
    } else {
      let rest = list3.tail;
      let key = list3.head[0];
      let value = list3.head[1];
      loop$transient = destructiveTransientInsert(key, value, transient);
      loop$list = rest;
    }
  }
}
function from_list(list3) {
  return from_list_loop(toTransient(make()), list3);
}
function keys(dict3) {
  return fold(
    dict3,
    toList([]),
    (acc, key, _) => {
      return prepend(key, acc);
    }
  );
}
function values(dict3) {
  return fold(
    dict3,
    toList([]),
    (acc, _, value) => {
      return prepend(value, acc);
    }
  );
}

// build/dev/javascript/gleam_stdlib/gleam/order.mjs
var Lt = class extends CustomType {
};
var Eq = class extends CustomType {
};
var Gt = class extends CustomType {
};

// build/dev/javascript/gleam_stdlib/gleam/list.mjs
var Ascending = class extends CustomType {
};
var Descending = class extends CustomType {
};
function reverse_and_prepend(loop$prefix, loop$suffix) {
  while (true) {
    let prefix = loop$prefix;
    let suffix = loop$suffix;
    if (prefix instanceof Empty) {
      return suffix;
    } else {
      let first$1 = prefix.head;
      let rest$1 = prefix.tail;
      loop$prefix = rest$1;
      loop$suffix = prepend(first$1, suffix);
    }
  }
}
function reverse(list3) {
  return reverse_and_prepend(list3, toList([]));
}
function contains(loop$list, loop$elem) {
  while (true) {
    let list3 = loop$list;
    let elem = loop$elem;
    if (list3 instanceof Empty) {
      return false;
    } else {
      let first$1 = list3.head;
      if (isEqual(first$1, elem)) {
        return true;
      } else {
        let rest$1 = list3.tail;
        loop$list = rest$1;
        loop$elem = elem;
      }
    }
  }
}
function first(list3) {
  if (list3 instanceof Empty) {
    return new Error2(void 0);
  } else {
    let first$1 = list3.head;
    return new Ok(first$1);
  }
}
function filter_loop(loop$list, loop$fun, loop$acc) {
  while (true) {
    let list3 = loop$list;
    let fun = loop$fun;
    let acc = loop$acc;
    if (list3 instanceof Empty) {
      return reverse(acc);
    } else {
      let first$1 = list3.head;
      let rest$1 = list3.tail;
      let _block;
      let $ = fun(first$1);
      if ($) {
        _block = prepend(first$1, acc);
      } else {
        _block = acc;
      }
      let new_acc = _block;
      loop$list = rest$1;
      loop$fun = fun;
      loop$acc = new_acc;
    }
  }
}
function filter(list3, predicate) {
  return filter_loop(list3, predicate, toList([]));
}
function filter_map_loop(loop$list, loop$fun, loop$acc) {
  while (true) {
    let list3 = loop$list;
    let fun = loop$fun;
    let acc = loop$acc;
    if (list3 instanceof Empty) {
      return reverse(acc);
    } else {
      let first$1 = list3.head;
      let rest$1 = list3.tail;
      let _block;
      let $ = fun(first$1);
      if ($ instanceof Ok) {
        let first$2 = $[0];
        _block = prepend(first$2, acc);
      } else {
        _block = acc;
      }
      let new_acc = _block;
      loop$list = rest$1;
      loop$fun = fun;
      loop$acc = new_acc;
    }
  }
}
function filter_map(list3, fun) {
  return filter_map_loop(list3, fun, toList([]));
}
function map_loop(loop$list, loop$fun, loop$acc) {
  while (true) {
    let list3 = loop$list;
    let fun = loop$fun;
    let acc = loop$acc;
    if (list3 instanceof Empty) {
      return reverse(acc);
    } else {
      let first$1 = list3.head;
      let rest$1 = list3.tail;
      loop$list = rest$1;
      loop$fun = fun;
      loop$acc = prepend(fun(first$1), acc);
    }
  }
}
function map2(list3, fun) {
  return map_loop(list3, fun, toList([]));
}
function try_map_loop(loop$list, loop$fun, loop$acc) {
  while (true) {
    let list3 = loop$list;
    let fun = loop$fun;
    let acc = loop$acc;
    if (list3 instanceof Empty) {
      return new Ok(reverse(acc));
    } else {
      let first$1 = list3.head;
      let rest$1 = list3.tail;
      let $ = fun(first$1);
      if ($ instanceof Ok) {
        let first$2 = $[0];
        loop$list = rest$1;
        loop$fun = fun;
        loop$acc = prepend(first$2, acc);
      } else {
        return $;
      }
    }
  }
}
function try_map(list3, fun) {
  return try_map_loop(list3, fun, toList([]));
}
function append_loop(loop$first, loop$second) {
  while (true) {
    let first2 = loop$first;
    let second = loop$second;
    if (first2 instanceof Empty) {
      return second;
    } else {
      let first$1 = first2.head;
      let rest$1 = first2.tail;
      loop$first = rest$1;
      loop$second = prepend(first$1, second);
    }
  }
}
function append(first2, second) {
  return append_loop(reverse(first2), second);
}
function flatten_loop(loop$lists, loop$acc) {
  while (true) {
    let lists = loop$lists;
    let acc = loop$acc;
    if (lists instanceof Empty) {
      return reverse(acc);
    } else {
      let list3 = lists.head;
      let further_lists = lists.tail;
      loop$lists = further_lists;
      loop$acc = reverse_and_prepend(list3, acc);
    }
  }
}
function flatten(lists) {
  return flatten_loop(lists, toList([]));
}
function flat_map(list3, fun) {
  return flatten(map2(list3, fun));
}
function fold2(loop$list, loop$initial, loop$fun) {
  while (true) {
    let list3 = loop$list;
    let initial = loop$initial;
    let fun = loop$fun;
    if (list3 instanceof Empty) {
      return initial;
    } else {
      let first$1 = list3.head;
      let rest$1 = list3.tail;
      loop$list = rest$1;
      loop$initial = fun(initial, first$1);
      loop$fun = fun;
    }
  }
}
function index_fold_loop(loop$over, loop$acc, loop$with, loop$index) {
  while (true) {
    let over = loop$over;
    let acc = loop$acc;
    let with$ = loop$with;
    let index4 = loop$index;
    if (over instanceof Empty) {
      return acc;
    } else {
      let first$1 = over.head;
      let rest$1 = over.tail;
      loop$over = rest$1;
      loop$acc = with$(acc, first$1, index4);
      loop$with = with$;
      loop$index = index4 + 1;
    }
  }
}
function index_fold(list3, initial, fun) {
  return index_fold_loop(list3, initial, fun, 0);
}
function find(loop$list, loop$is_desired) {
  while (true) {
    let list3 = loop$list;
    let is_desired = loop$is_desired;
    if (list3 instanceof Empty) {
      return new Error2(void 0);
    } else {
      let first$1 = list3.head;
      let rest$1 = list3.tail;
      let $ = is_desired(first$1);
      if ($) {
        return new Ok(first$1);
      } else {
        loop$list = rest$1;
        loop$is_desired = is_desired;
      }
    }
  }
}
function find_map(loop$list, loop$fun) {
  while (true) {
    let list3 = loop$list;
    let fun = loop$fun;
    if (list3 instanceof Empty) {
      return new Error2(void 0);
    } else {
      let first$1 = list3.head;
      let rest$1 = list3.tail;
      let $ = fun(first$1);
      if ($ instanceof Ok) {
        return $;
      } else {
        loop$list = rest$1;
        loop$fun = fun;
      }
    }
  }
}
function intersperse_loop(loop$list, loop$separator, loop$acc) {
  while (true) {
    let list3 = loop$list;
    let separator = loop$separator;
    let acc = loop$acc;
    if (list3 instanceof Empty) {
      return reverse(acc);
    } else {
      let first$1 = list3.head;
      let rest$1 = list3.tail;
      loop$list = rest$1;
      loop$separator = separator;
      loop$acc = prepend(first$1, prepend(separator, acc));
    }
  }
}
function intersperse(list3, elem) {
  if (list3 instanceof Empty) {
    return list3;
  } else {
    let $ = list3.tail;
    if ($ instanceof Empty) {
      return list3;
    } else {
      let first$1 = list3.head;
      let rest$1 = $;
      return intersperse_loop(rest$1, elem, toList([first$1]));
    }
  }
}
function merge_descendings(loop$list1, loop$list2, loop$compare, loop$acc) {
  while (true) {
    let list1 = loop$list1;
    let list22 = loop$list2;
    let compare2 = loop$compare;
    let acc = loop$acc;
    if (list1 instanceof Empty) {
      let list3 = list22;
      return reverse_and_prepend(list3, acc);
    } else if (list22 instanceof Empty) {
      let list3 = list1;
      return reverse_and_prepend(list3, acc);
    } else {
      let first1 = list1.head;
      let rest1 = list1.tail;
      let first2 = list22.head;
      let rest2 = list22.tail;
      let $ = compare2(first1, first2);
      if ($ instanceof Lt) {
        loop$list1 = list1;
        loop$list2 = rest2;
        loop$compare = compare2;
        loop$acc = prepend(first2, acc);
      } else if ($ instanceof Eq) {
        loop$list1 = rest1;
        loop$list2 = list22;
        loop$compare = compare2;
        loop$acc = prepend(first1, acc);
      } else {
        loop$list1 = rest1;
        loop$list2 = list22;
        loop$compare = compare2;
        loop$acc = prepend(first1, acc);
      }
    }
  }
}
function merge_descending_pairs(loop$sequences, loop$compare, loop$acc) {
  while (true) {
    let sequences2 = loop$sequences;
    let compare2 = loop$compare;
    let acc = loop$acc;
    if (sequences2 instanceof Empty) {
      return reverse(acc);
    } else {
      let $ = sequences2.tail;
      if ($ instanceof Empty) {
        let sequence = sequences2.head;
        return reverse(prepend(reverse(sequence), acc));
      } else {
        let descending1 = sequences2.head;
        let descending2 = $.head;
        let rest$1 = $.tail;
        let ascending = merge_descendings(
          descending1,
          descending2,
          compare2,
          toList([])
        );
        loop$sequences = rest$1;
        loop$compare = compare2;
        loop$acc = prepend(ascending, acc);
      }
    }
  }
}
function merge_ascendings(loop$list1, loop$list2, loop$compare, loop$acc) {
  while (true) {
    let list1 = loop$list1;
    let list22 = loop$list2;
    let compare2 = loop$compare;
    let acc = loop$acc;
    if (list1 instanceof Empty) {
      let list3 = list22;
      return reverse_and_prepend(list3, acc);
    } else if (list22 instanceof Empty) {
      let list3 = list1;
      return reverse_and_prepend(list3, acc);
    } else {
      let first1 = list1.head;
      let rest1 = list1.tail;
      let first2 = list22.head;
      let rest2 = list22.tail;
      let $ = compare2(first1, first2);
      if ($ instanceof Lt) {
        loop$list1 = rest1;
        loop$list2 = list22;
        loop$compare = compare2;
        loop$acc = prepend(first1, acc);
      } else if ($ instanceof Eq) {
        loop$list1 = list1;
        loop$list2 = rest2;
        loop$compare = compare2;
        loop$acc = prepend(first2, acc);
      } else {
        loop$list1 = list1;
        loop$list2 = rest2;
        loop$compare = compare2;
        loop$acc = prepend(first2, acc);
      }
    }
  }
}
function merge_ascending_pairs(loop$sequences, loop$compare, loop$acc) {
  while (true) {
    let sequences2 = loop$sequences;
    let compare2 = loop$compare;
    let acc = loop$acc;
    if (sequences2 instanceof Empty) {
      return reverse(acc);
    } else {
      let $ = sequences2.tail;
      if ($ instanceof Empty) {
        let sequence = sequences2.head;
        return reverse(prepend(reverse(sequence), acc));
      } else {
        let ascending1 = sequences2.head;
        let ascending2 = $.head;
        let rest$1 = $.tail;
        let descending = merge_ascendings(
          ascending1,
          ascending2,
          compare2,
          toList([])
        );
        loop$sequences = rest$1;
        loop$compare = compare2;
        loop$acc = prepend(descending, acc);
      }
    }
  }
}
function merge_all(loop$sequences, loop$direction, loop$compare) {
  while (true) {
    let sequences2 = loop$sequences;
    let direction = loop$direction;
    let compare2 = loop$compare;
    if (sequences2 instanceof Empty) {
      return sequences2;
    } else if (direction instanceof Ascending) {
      let $ = sequences2.tail;
      if ($ instanceof Empty) {
        let sequence = sequences2.head;
        return sequence;
      } else {
        let sequences$1 = merge_ascending_pairs(sequences2, compare2, toList([]));
        loop$sequences = sequences$1;
        loop$direction = new Descending();
        loop$compare = compare2;
      }
    } else {
      let $ = sequences2.tail;
      if ($ instanceof Empty) {
        let sequence = sequences2.head;
        return reverse(sequence);
      } else {
        let sequences$1 = merge_descending_pairs(sequences2, compare2, toList([]));
        loop$sequences = sequences$1;
        loop$direction = new Ascending();
        loop$compare = compare2;
      }
    }
  }
}
function sequences(loop$list, loop$compare, loop$growing, loop$direction, loop$prev, loop$acc) {
  while (true) {
    let list3 = loop$list;
    let compare2 = loop$compare;
    let growing = loop$growing;
    let direction = loop$direction;
    let prev = loop$prev;
    let acc = loop$acc;
    let growing$1 = prepend(prev, growing);
    if (list3 instanceof Empty) {
      if (direction instanceof Ascending) {
        return prepend(reverse(growing$1), acc);
      } else {
        return prepend(growing$1, acc);
      }
    } else {
      let new$1 = list3.head;
      let rest$1 = list3.tail;
      let $ = compare2(prev, new$1);
      if (direction instanceof Ascending) {
        if ($ instanceof Lt) {
          loop$list = rest$1;
          loop$compare = compare2;
          loop$growing = growing$1;
          loop$direction = direction;
          loop$prev = new$1;
          loop$acc = acc;
        } else if ($ instanceof Eq) {
          loop$list = rest$1;
          loop$compare = compare2;
          loop$growing = growing$1;
          loop$direction = direction;
          loop$prev = new$1;
          loop$acc = acc;
        } else {
          let _block;
          if (direction instanceof Ascending) {
            _block = prepend(reverse(growing$1), acc);
          } else {
            _block = prepend(growing$1, acc);
          }
          let acc$1 = _block;
          if (rest$1 instanceof Empty) {
            return prepend(toList([new$1]), acc$1);
          } else {
            let next = rest$1.head;
            let rest$2 = rest$1.tail;
            let _block$1;
            let $1 = compare2(new$1, next);
            if ($1 instanceof Lt) {
              _block$1 = new Ascending();
            } else if ($1 instanceof Eq) {
              _block$1 = new Ascending();
            } else {
              _block$1 = new Descending();
            }
            let direction$1 = _block$1;
            loop$list = rest$2;
            loop$compare = compare2;
            loop$growing = toList([new$1]);
            loop$direction = direction$1;
            loop$prev = next;
            loop$acc = acc$1;
          }
        }
      } else if ($ instanceof Lt) {
        let _block;
        if (direction instanceof Ascending) {
          _block = prepend(reverse(growing$1), acc);
        } else {
          _block = prepend(growing$1, acc);
        }
        let acc$1 = _block;
        if (rest$1 instanceof Empty) {
          return prepend(toList([new$1]), acc$1);
        } else {
          let next = rest$1.head;
          let rest$2 = rest$1.tail;
          let _block$1;
          let $1 = compare2(new$1, next);
          if ($1 instanceof Lt) {
            _block$1 = new Ascending();
          } else if ($1 instanceof Eq) {
            _block$1 = new Ascending();
          } else {
            _block$1 = new Descending();
          }
          let direction$1 = _block$1;
          loop$list = rest$2;
          loop$compare = compare2;
          loop$growing = toList([new$1]);
          loop$direction = direction$1;
          loop$prev = next;
          loop$acc = acc$1;
        }
      } else if ($ instanceof Eq) {
        let _block;
        if (direction instanceof Ascending) {
          _block = prepend(reverse(growing$1), acc);
        } else {
          _block = prepend(growing$1, acc);
        }
        let acc$1 = _block;
        if (rest$1 instanceof Empty) {
          return prepend(toList([new$1]), acc$1);
        } else {
          let next = rest$1.head;
          let rest$2 = rest$1.tail;
          let _block$1;
          let $1 = compare2(new$1, next);
          if ($1 instanceof Lt) {
            _block$1 = new Ascending();
          } else if ($1 instanceof Eq) {
            _block$1 = new Ascending();
          } else {
            _block$1 = new Descending();
          }
          let direction$1 = _block$1;
          loop$list = rest$2;
          loop$compare = compare2;
          loop$growing = toList([new$1]);
          loop$direction = direction$1;
          loop$prev = next;
          loop$acc = acc$1;
        }
      } else {
        loop$list = rest$1;
        loop$compare = compare2;
        loop$growing = growing$1;
        loop$direction = direction;
        loop$prev = new$1;
        loop$acc = acc;
      }
    }
  }
}
function sort(list3, compare2) {
  if (list3 instanceof Empty) {
    return list3;
  } else {
    let $ = list3.tail;
    if ($ instanceof Empty) {
      return list3;
    } else {
      let x = list3.head;
      let y = $.head;
      let rest$1 = $.tail;
      let _block;
      let $1 = compare2(x, y);
      if ($1 instanceof Lt) {
        _block = new Ascending();
      } else if ($1 instanceof Eq) {
        _block = new Ascending();
      } else {
        _block = new Descending();
      }
      let direction = _block;
      let sequences$1 = sequences(
        rest$1,
        compare2,
        toList([x]),
        direction,
        y,
        toList([])
      );
      return merge_all(sequences$1, new Ascending(), compare2);
    }
  }
}
function key_find(keyword_list, desired_key) {
  return find_map(
    keyword_list,
    (keyword) => {
      let key = keyword[0];
      let value = keyword[1];
      let $ = isEqual(key, desired_key);
      if ($) {
        return new Ok(value);
      } else {
        return new Error2(void 0);
      }
    }
  );
}
function key_set_loop(loop$list, loop$key, loop$value, loop$inspected) {
  while (true) {
    let list3 = loop$list;
    let key = loop$key;
    let value = loop$value;
    let inspected = loop$inspected;
    if (list3 instanceof Empty) {
      return reverse(prepend([key, value], inspected));
    } else {
      let k = list3.head[0];
      if (isEqual(k, key)) {
        let rest$1 = list3.tail;
        return reverse_and_prepend(inspected, prepend([k, value], rest$1));
      } else {
        let first$1 = list3.head;
        let rest$1 = list3.tail;
        loop$list = rest$1;
        loop$key = key;
        loop$value = value;
        loop$inspected = prepend(first$1, inspected);
      }
    }
  }
}
function key_set(list3, key, value) {
  return key_set_loop(list3, key, value, toList([]));
}

// build/dev/javascript/gleam_stdlib/gleam/dynamic/decode.mjs
var DecodeError = class extends CustomType {
  constructor(expected, found, path) {
    super();
    this.expected = expected;
    this.found = found;
    this.path = path;
  }
};
var DecodeError$DecodeError = (expected, found, path) => new DecodeError(expected, found, path);
var Decoder = class extends CustomType {
  constructor(function$) {
    super();
    this.function = function$;
  }
};
var dynamic = /* @__PURE__ */ new Decoder(decode_dynamic);
var float2 = /* @__PURE__ */ new Decoder(decode_float);
var int2 = /* @__PURE__ */ new Decoder(decode_int);
var string2 = /* @__PURE__ */ new Decoder(decode_string);
var bool = /* @__PURE__ */ new Decoder(decode_bool);
function decode_dynamic(data2) {
  return [data2, toList([])];
}
function run(data2, decoder4) {
  let $ = decoder4.function(data2);
  let maybe_invalid_data = $[0];
  let errors = $[1];
  if (errors instanceof Empty) {
    return new Ok(maybe_invalid_data);
  } else {
    return new Error2(errors);
  }
}
function run_dynamic_function(data2, name, f) {
  let $ = f(data2);
  if ($ instanceof Ok) {
    let data$1 = $[0];
    return [data$1, toList([])];
  } else {
    let placeholder = $[0];
    return [
      placeholder,
      toList([new DecodeError(name, classify_dynamic(data2), toList([]))])
    ];
  }
}
function decode_float(data2) {
  return run_dynamic_function(data2, "Float", float);
}
function map3(decoder4, transformer) {
  return new Decoder(
    (d) => {
      let $ = decoder4.function(d);
      let data2 = $[0];
      let errors = $[1];
      return [transformer(data2), errors];
    }
  );
}
function decode_int(data2) {
  return run_dynamic_function(data2, "Int", int);
}
function decode_string(data2) {
  return run_dynamic_function(data2, "String", string);
}
function run_decoders(loop$data, loop$failure, loop$decoders) {
  while (true) {
    let data2 = loop$data;
    let failure2 = loop$failure;
    let decoders = loop$decoders;
    if (decoders instanceof Empty) {
      return failure2;
    } else {
      let decoder4 = decoders.head;
      let decoders$1 = decoders.tail;
      let $ = decoder4.function(data2);
      let layer = $;
      let errors = $[1];
      if (errors instanceof Empty) {
        return layer;
      } else {
        loop$data = data2;
        loop$failure = failure2;
        loop$decoders = decoders$1;
      }
    }
  }
}
function one_of(first2, alternatives) {
  return new Decoder(
    (dynamic_data) => {
      let $ = first2.function(dynamic_data);
      let layer = $;
      let errors = $[1];
      if (errors instanceof Empty) {
        return layer;
      } else {
        return run_decoders(dynamic_data, layer, alternatives);
      }
    }
  );
}
function path_segment_to_string(key) {
  let decoder4 = one_of(
    string2,
    toList([
      (() => {
        let _pipe = int2;
        return map3(_pipe, to_string);
      })(),
      (() => {
        let _pipe = float2;
        return map3(_pipe, float_to_string);
      })()
    ])
  );
  let $ = run(key, decoder4);
  if ($ instanceof Ok) {
    let key$1 = $[0];
    return key$1;
  } else {
    return "<" + classify_dynamic(key) + ">";
  }
}
function push_path(layer, path) {
  let path$1 = map2(
    path,
    (key) => {
      let _pipe = key;
      let _pipe$1 = identity(_pipe);
      return path_segment_to_string(_pipe$1);
    }
  );
  let errors = map2(
    layer[1],
    (error) => {
      return new DecodeError(
        error.expected,
        error.found,
        append(path$1, error.path)
      );
    }
  );
  return [layer[0], errors];
}
function list2(inner) {
  return new Decoder(
    (data2) => {
      return list(
        data2,
        inner.function,
        (p, k) => {
          return push_path(p, toList([k]));
        },
        0,
        toList([])
      );
    }
  );
}
function index3(loop$path, loop$position, loop$inner, loop$data, loop$handle_miss) {
  while (true) {
    let path = loop$path;
    let position = loop$position;
    let inner = loop$inner;
    let data2 = loop$data;
    let handle_miss = loop$handle_miss;
    if (path instanceof Empty) {
      let _pipe = data2;
      let _pipe$1 = inner(_pipe);
      return push_path(_pipe$1, reverse(position));
    } else {
      let key = path.head;
      let path$1 = path.tail;
      let $ = index2(data2, key);
      if ($ instanceof Ok) {
        let $1 = $[0];
        if ($1 instanceof Some) {
          let data$1 = $1[0];
          loop$path = path$1;
          loop$position = prepend(key, position);
          loop$inner = inner;
          loop$data = data$1;
          loop$handle_miss = handle_miss;
        } else {
          return handle_miss(data2, prepend(key, position));
        }
      } else {
        let kind = $[0];
        let $1 = inner(data2);
        let default$ = $1[0];
        let _pipe = [
          default$,
          toList([new DecodeError(kind, classify_dynamic(data2), toList([]))])
        ];
        return push_path(_pipe, reverse(position));
      }
    }
  }
}
function subfield(field_path, field_decoder, next) {
  return new Decoder(
    (data2) => {
      let $ = index3(
        field_path,
        toList([]),
        field_decoder.function,
        data2,
        (data3, position) => {
          let $12 = field_decoder.function(data3);
          let default$ = $12[0];
          let _pipe = [
            default$,
            toList([new DecodeError("Field", "Nothing", toList([]))])
          ];
          return push_path(_pipe, reverse(position));
        }
      );
      let out = $[0];
      let errors1 = $[1];
      let $1 = next(out).function(data2);
      let out$1 = $1[0];
      let errors2 = $1[1];
      return [out$1, append(errors1, errors2)];
    }
  );
}
function at(path, inner) {
  return new Decoder(
    (data2) => {
      return index3(
        path,
        toList([]),
        inner.function,
        data2,
        (data3, position) => {
          let $ = inner.function(data3);
          let default$ = $[0];
          let _pipe = [
            default$,
            toList([new DecodeError("Field", "Nothing", toList([]))])
          ];
          return push_path(_pipe, reverse(position));
        }
      );
    }
  );
}
function success(data2) {
  return new Decoder((_) => {
    return [data2, toList([])];
  });
}
function decode_error(expected, found) {
  return toList([
    new DecodeError(expected, classify_dynamic(found), toList([]))
  ]);
}
function field(field_name, field_decoder, next) {
  return subfield(toList([field_name]), field_decoder, next);
}
function optional_field(key, default$, field_decoder, next) {
  return new Decoder(
    (data2) => {
      let _block;
      let _block$1;
      let $1 = index2(data2, key);
      if ($1 instanceof Ok) {
        let $22 = $1[0];
        if ($22 instanceof Some) {
          let data$1 = $22[0];
          _block$1 = field_decoder.function(data$1);
        } else {
          _block$1 = [default$, toList([])];
        }
      } else {
        let kind = $1[0];
        _block$1 = [
          default$,
          toList([new DecodeError(kind, classify_dynamic(data2), toList([]))])
        ];
      }
      let _pipe = _block$1;
      _block = push_path(_pipe, toList([key]));
      let $ = _block;
      let out = $[0];
      let errors1 = $[1];
      let $2 = next(out).function(data2);
      let out$1 = $2[0];
      let errors2 = $2[1];
      return [out$1, append(errors1, errors2)];
    }
  );
}
function decode_bool(data2) {
  let $ = isEqual(identity(true), data2);
  if ($) {
    return [true, toList([])];
  } else {
    let $1 = isEqual(identity(false), data2);
    if ($1) {
      return [false, toList([])];
    } else {
      return [false, decode_error("Bool", data2)];
    }
  }
}
function fold_dict(acc, key, value, key_decoder, value_decoder) {
  let $ = key_decoder(key);
  let $1 = $[1];
  if ($1 instanceof Empty) {
    let key_decoded = $[0];
    let $2 = value_decoder(value);
    let $3 = $2[1];
    if ($3 instanceof Empty) {
      let value$1 = $2[0];
      let dict$1 = insert(acc[0], key_decoded, value$1);
      return [dict$1, acc[1]];
    } else {
      let errors = $3;
      let key_identifier = path_segment_to_string(key);
      return push_path([make(), errors], toList([key_identifier]));
    }
  } else {
    let errors = $1;
    return push_path([make(), errors], toList(["keys"]));
  }
}
function dict2(key, value) {
  return new Decoder(
    (data2) => {
      let $ = dict(data2);
      if ($ instanceof Ok) {
        let dict$1 = $[0];
        return fold(
          dict$1,
          [make(), toList([])],
          (a, k, v) => {
            let $1 = a[1];
            if ($1 instanceof Empty) {
              return fold_dict(a, k, v, key.function, value.function);
            } else {
              return a;
            }
          }
        );
      } else {
        return [make(), decode_error("Dict", data2)];
      }
    }
  );
}
function optional(inner) {
  return new Decoder(
    (data2) => {
      let $ = is_null(data2);
      if ($) {
        return [new None(), toList([])];
      } else {
        let $1 = inner.function(data2);
        let data$1 = $1[0];
        let errors = $1[1];
        return [new Some(data$1), errors];
      }
    }
  );
}
function then$(decoder4, next) {
  return new Decoder(
    (dynamic_data) => {
      let $ = decoder4.function(dynamic_data);
      let data2 = $[0];
      let errors = $[1];
      let decoder$1 = next(data2);
      let $1 = decoder$1.function(dynamic_data);
      let layer = $1;
      let data$1 = $1[0];
      if (errors instanceof Empty) {
        return layer;
      } else {
        return [data$1, errors];
      }
    }
  );
}
function failure(placeholder, name) {
  return new Decoder((d) => {
    return [placeholder, decode_error(name, d)];
  });
}

// build/dev/javascript/gleam_stdlib/gleam_stdlib.mjs
var Nil = void 0;
function identity(x) {
  return x;
}
function to_string(term) {
  return term.toString();
}
function int_to_base_string(int4, base) {
  return int4.toString(base).toUpperCase();
}
function string_replace(string4, target, substitute) {
  return string4.replaceAll(target, substitute);
}
function string_length(string4) {
  if (string4 === "") {
    return 0;
  }
  const iterator = graphemes_iterator(string4);
  if (iterator) {
    let i = 0;
    for (const _ of iterator) {
      i++;
    }
    return i;
  } else {
    return string4.match(/./gsu).length;
  }
}
function graphemes(string4) {
  const iterator = graphemes_iterator(string4);
  if (iterator) {
    return arrayToList(Array.from(iterator).map((item) => item.segment));
  } else {
    return arrayToList(string4.match(/./gsu));
  }
}
var segmenter = void 0;
function graphemes_iterator(string4) {
  if (globalThis.Intl && Intl.Segmenter) {
    segmenter ||= new Intl.Segmenter();
    return segmenter.segment(string4)[Symbol.iterator]();
  }
}
function lowercase(string4) {
  return string4.toLowerCase();
}
function less_than(a, b) {
  return a < b;
}
function concat(xs) {
  let result = "";
  for (const x of xs) {
    result = result + x;
  }
  return result;
}
function string_grapheme_slice(string4, idx, len) {
  if (len <= 0 || idx >= string4.length) {
    return "";
  }
  const iterator = graphemes_iterator(string4);
  if (iterator) {
    while (idx-- > 0) {
      iterator.next();
    }
    let result = "";
    while (len-- > 0) {
      const v = iterator.next().value;
      if (v === void 0) {
        break;
      }
      result += v.segment;
    }
    return result;
  } else {
    return string4.match(/./gsu).slice(idx, idx + len).join("");
  }
}
function ends_with(haystack, needle) {
  return haystack.endsWith(needle);
}
function split_once(haystack, needle) {
  const index4 = haystack.indexOf(needle);
  if (index4 >= 0) {
    const before = haystack.slice(0, index4);
    const after = haystack.slice(index4 + needle.length);
    return Result$Ok([before, after]);
  } else {
    return Result$Error(Nil);
  }
}
var unicode_whitespaces = [
  " ",
  // Space
  "	",
  // Horizontal tab
  "\n",
  // Line feed
  "\v",
  // Vertical tab
  "\f",
  // Form feed
  "\r",
  // Carriage return
  "\x85",
  // Next line
  "\u2028",
  // Line separator
  "\u2029"
  // Paragraph separator
].join("");
var trim_start_regex = /* @__PURE__ */ new RegExp(
  `^[${unicode_whitespaces}]*`
);
var trim_end_regex = /* @__PURE__ */ new RegExp(`[${unicode_whitespaces}]*$`);
function trim_start(string4) {
  return string4.replace(trim_start_regex, "");
}
function trim_end(string4) {
  return string4.replace(trim_end_regex, "");
}
function bit_array_from_string(string4) {
  return toBitArray([stringBits(string4)]);
}
function bit_array_byte_size(bit_array2) {
  return bit_array2.byteSize;
}
function bit_array_pad_to_bytes(bit_array2) {
  const trailingBitsCount = bit_array2.bitSize % 8;
  if (trailingBitsCount === 0) {
    return bit_array2;
  }
  const finalByte = bit_array2.byteAt(bit_array2.byteSize - 1);
  const unusedBitsCount = 8 - trailingBitsCount;
  const correctFinalByte = finalByte >> unusedBitsCount << unusedBitsCount;
  if (finalByte === correctFinalByte) {
    return new BitArray(
      bit_array2.rawBuffer,
      bit_array2.byteSize * 8,
      bit_array2.bitOffset
    );
  }
  const buffer = new Uint8Array(bit_array2.byteSize);
  for (let i = 0; i < buffer.length - 1; i++) {
    buffer[i] = bit_array2.byteAt(i);
  }
  buffer[buffer.length - 1] = correctFinalByte;
  return new BitArray(buffer);
}
function bit_array_to_string(bit_array2) {
  if (bit_array2.bitSize % 8 !== 0) {
    return Result$Error(Nil);
  }
  try {
    const decoder4 = new TextDecoder("utf-8", { fatal: true });
    if (bit_array2.bitOffset === 0) {
      return Result$Ok(decoder4.decode(bit_array2.rawBuffer));
    } else {
      const buffer = new Uint8Array(bit_array2.byteSize);
      for (let i = 0; i < buffer.length; i++) {
        buffer[i] = bit_array2.byteAt(i);
      }
      return Result$Ok(decoder4.decode(buffer));
    }
  } catch {
    return Result$Error(Nil);
  }
}
function bit_array_slice(bits4, position, length3) {
  const start = Math.min(position, position + length3);
  const end = Math.max(position, position + length3);
  if (start < 0 || end * 8 > bits4.bitSize) {
    return Result$Error(Nil);
  }
  return Result$Ok(bitArraySlice(bits4, start * 8, end * 8));
}
function codepoint(int4) {
  return new UtfCodepoint(int4);
}
function string_to_codepoint_integer_list(string4) {
  return arrayToList(Array.from(string4).map((item) => item.codePointAt(0)));
}
function utf_codepoint_list_to_string(utf_codepoint_integer_list) {
  return utf_codepoint_integer_list.toArray().map((x) => String.fromCodePoint(x.value)).join("");
}
function utf_codepoint_to_int(utf_codepoint) {
  return utf_codepoint.value;
}
function percent_encode(string4) {
  return encodeURIComponent(string4).replaceAll("%2B", "+");
}
var b64EncodeLookup = [
  65,
  66,
  67,
  68,
  69,
  70,
  71,
  72,
  73,
  74,
  75,
  76,
  77,
  78,
  79,
  80,
  81,
  82,
  83,
  84,
  85,
  86,
  87,
  88,
  89,
  90,
  97,
  98,
  99,
  100,
  101,
  102,
  103,
  104,
  105,
  106,
  107,
  108,
  109,
  110,
  111,
  112,
  113,
  114,
  115,
  116,
  117,
  118,
  119,
  120,
  121,
  122,
  48,
  49,
  50,
  51,
  52,
  53,
  54,
  55,
  56,
  57,
  43,
  47
];
var b64TextDecoder;
function base64_encode(bit_array2, padding) {
  b64TextDecoder ??= new TextDecoder();
  bit_array2 = bit_array_pad_to_bytes(bit_array2);
  const m = bit_array2.byteSize;
  const k = m % 3;
  const n = Math.floor(m / 3) * 4 + (k && k + 1);
  const N = Math.ceil(m / 3) * 4;
  const encoded = new Uint8Array(N);
  for (let i = 0, j = 0; j < m; i += 4, j += 3) {
    const y = (bit_array2.byteAt(j) << 16) + (bit_array2.byteAt(j + 1) << 8) + (bit_array2.byteAt(j + 2) | 0);
    encoded[i] = b64EncodeLookup[y >> 18];
    encoded[i + 1] = b64EncodeLookup[y >> 12 & 63];
    encoded[i + 2] = b64EncodeLookup[y >> 6 & 63];
    encoded[i + 3] = b64EncodeLookup[y & 63];
  }
  let base64 = b64TextDecoder.decode(new Uint8Array(encoded.buffer, 0, n));
  if (padding) {
    if (k === 1) {
      base64 += "==";
    } else if (k === 2) {
      base64 += "=";
    }
  }
  return base64;
}
function base64_decode(sBase64) {
  try {
    const binString = atob(sBase64);
    const length3 = binString.length;
    const array3 = new Uint8Array(length3);
    for (let i = 0; i < length3; i++) {
      array3[i] = binString.charCodeAt(i);
    }
    return Result$Ok(new BitArray(array3));
  } catch {
    return Result$Error(Nil);
  }
}
function classify_dynamic(data2) {
  if (typeof data2 === "string") {
    return "String";
  } else if (typeof data2 === "boolean") {
    return "Bool";
  } else if (isResult(data2)) {
    return "Result";
  } else if (isList(data2)) {
    return "List";
  } else if (data2 instanceof BitArray) {
    return "BitArray";
  } else if (data2 instanceof Dict) {
    return "Dict";
  } else if (Number.isInteger(data2)) {
    return "Int";
  } else if (Array.isArray(data2)) {
    return `Array`;
  } else if (typeof data2 === "number") {
    return "Float";
  } else if (data2 === null) {
    return "Nil";
  } else if (data2 === void 0) {
    return "Nil";
  } else {
    const type = typeof data2;
    return type.charAt(0).toUpperCase() + type.slice(1);
  }
}
var MIN_I32 = -(2 ** 31);
var MAX_I32 = 2 ** 31 - 1;
var U32 = 2 ** 32;
var MAX_SAFE = Number.MAX_SAFE_INTEGER;
var MIN_SAFE = Number.MIN_SAFE_INTEGER;
function bitwise_and(x, y) {
  if (x >= MIN_I32 && x <= MAX_I32 && y >= MIN_I32 && y <= MAX_I32)
    return x & y;
  if (x < MIN_SAFE || x > MAX_SAFE || y < MIN_SAFE || y > MAX_SAFE)
    return Number(BigInt(x) & BigInt(y));
  return (Math.floor(x / U32) & Math.floor(y / U32)) * U32 + ((x & y) >>> 0);
}
function bitwise_or(x, y) {
  if (x >= MIN_I32 && x <= MAX_I32 && y >= MIN_I32 && y <= MAX_I32)
    return x | y;
  if (x < MIN_SAFE || x > MAX_SAFE || y < MIN_SAFE || y > MAX_SAFE)
    return Number(BigInt(x) | BigInt(y));
  return (Math.floor(x / U32) | Math.floor(y / U32)) * U32 + ((x | y) >>> 0);
}
function bitwise_exclusive_or(x, y) {
  if (x >= MIN_I32 && x <= MAX_I32 && y >= MIN_I32 && y <= MAX_I32)
    return x ^ y;
  if (x < MIN_SAFE || x > MAX_SAFE || y < MIN_SAFE || y > MAX_SAFE)
    return Number(BigInt(x) ^ BigInt(y));
  return (Math.floor(x / U32) ^ Math.floor(y / U32)) * U32 + ((x ^ y) >>> 0);
}
function bitwise_shift_right(x, y) {
  if (y === 0) return x;
  if (y < 0) return bitwise_shift_left(x, -y);
  if (y < 32 && x >= MIN_I32 && x <= MAX_I32) return x >> y;
  if (x < MIN_SAFE || x > MAX_SAFE) return Number(BigInt(x) >> BigInt(y));
  const ahi = Math.floor(x / U32);
  if (y < 32) return (ahi >> y) * U32 + ((x >>> y | ahi << 32 - y) >>> 0);
  return ahi >> y - 32;
}
function bitwise_shift_left(x, y) {
  if (y === 0) return x;
  if (y < 0) return bitwise_shift_right(x, -y);
  if (y < 31) return x * (1 << y);
  return x * 2 ** y;
}
function float_to_string(float4) {
  const string4 = float4.toString().replace("+", "");
  if (string4.indexOf(".") >= 0) {
    return string4;
  } else {
    const index4 = string4.indexOf("e");
    if (index4 >= 0) {
      return string4.slice(0, index4) + ".0" + string4.slice(index4);
    } else {
      return string4 + ".0";
    }
  }
}
function index2(data2, key) {
  if (data2 instanceof Dict) {
    const result = get(data2, key);
    return Result$Ok(result.isOk() ? new Some(result[0]) : new None());
  }
  if (data2 instanceof WeakMap || data2 instanceof Map) {
    const token2 = {};
    const entry = data2.get(key, token2);
    if (entry === token2) return Result$Ok(new None());
    return Result$Ok(new Some(entry));
  }
  const key_is_int = Number.isInteger(key);
  if (key_is_int && key >= 0 && key < 8 && isList(data2)) {
    let i = 0;
    for (const value of data2) {
      if (i === key) return Result$Ok(new Some(value));
      i++;
    }
    return Result$Error("Indexable");
  }
  if (key_is_int && Array.isArray(data2) || data2 && typeof data2 === "object" || data2 && Object.getPrototypeOf(data2) === Object.prototype) {
    if (key in data2) return Result$Ok(new Some(data2[key]));
    return Result$Ok(new None());
  }
  return Result$Error(key_is_int ? "Indexable" : "Dict");
}
function list(data2, decode2, pushPath, index4, emptyList) {
  if (!(isList(data2) || Array.isArray(data2))) {
    const error = DecodeError$DecodeError("List", classify_dynamic(data2), emptyList);
    return [emptyList, arrayToList([error])];
  }
  const decoded = [];
  for (const element of data2) {
    const layer = decode2(element);
    const [out, errors] = layer;
    if (List$isNonEmpty(errors)) {
      const [_, errors2] = pushPath(layer, index4.toString());
      return [emptyList, errors2];
    }
    decoded.push(out);
    index4++;
  }
  return [arrayToList(decoded), emptyList];
}
function dict(data2) {
  if (data2 instanceof Dict) {
    return Result$Ok(data2);
  }
  if (data2 instanceof Map || data2 instanceof WeakMap) {
    return Result$Ok(from(data2));
  }
  if (data2 == null) {
    return Result$Error("Dict");
  }
  if (typeof data2 !== "object") {
    return Result$Error("Dict");
  }
  const proto = Object.getPrototypeOf(data2);
  if (proto === Object.prototype || proto === null) {
    return Result$Ok(from(Object.entries(data2)));
  }
  return Result$Error("Dict");
}
function float(data2) {
  if (typeof data2 === "number") return Result$Ok(data2);
  return Result$Error(0);
}
function int(data2) {
  if (Number.isInteger(data2)) return Result$Ok(data2);
  return Result$Error(0);
}
function string(data2) {
  if (typeof data2 === "string") return Result$Ok(data2);
  return Result$Error("");
}
function is_null(data2) {
  return data2 === null || data2 === void 0;
}
function arrayToList(array3) {
  let list3 = List$Empty();
  let i = array3.length;
  while (i--) {
    list3 = List$NonEmpty(array3[i], list3);
  }
  return list3;
}
function isList(data2) {
  return List$isEmpty(data2) || List$isNonEmpty(data2);
}
function isResult(data2) {
  return Result$isOk(data2) || Result$isError(data2);
}

// build/dev/javascript/gleam_stdlib/gleam/int.mjs
function to_base16(x) {
  return int_to_base_string(x, 16);
}
function min(a, b) {
  let $ = a < b;
  if ($) {
    return a;
  } else {
    return b;
  }
}

// build/dev/javascript/gleam_stdlib/gleam/string.mjs
function replace(string4, pattern, substitute) {
  let _pipe = string4;
  let _pipe$1 = identity(_pipe);
  let _pipe$2 = string_replace(_pipe$1, pattern, substitute);
  return identity(_pipe$2);
}
function compare(a, b) {
  let $ = a === b;
  if ($) {
    return new Eq();
  } else {
    let $1 = less_than(a, b);
    if ($1) {
      return new Lt();
    } else {
      return new Gt();
    }
  }
}
function slice(string4, idx, len) {
  let $ = len <= 0;
  if ($) {
    return "";
  } else {
    let $1 = idx < 0;
    if ($1) {
      let translated_idx = string_length(string4) + idx;
      let $2 = translated_idx < 0;
      if ($2) {
        return "";
      } else {
        return string_grapheme_slice(string4, translated_idx, len);
      }
    } else {
      return string_grapheme_slice(string4, idx, len);
    }
  }
}
function drop_end(string4, num_graphemes) {
  let $ = num_graphemes <= 0;
  if ($) {
    return string4;
  } else {
    return slice(string4, 0, string_length(string4) - num_graphemes);
  }
}
function append2(first2, second) {
  return first2 + second;
}
function concat_loop(loop$strings, loop$accumulator) {
  while (true) {
    let strings = loop$strings;
    let accumulator = loop$accumulator;
    if (strings instanceof Empty) {
      return accumulator;
    } else {
      let string4 = strings.head;
      let strings$1 = strings.tail;
      loop$strings = strings$1;
      loop$accumulator = accumulator + string4;
    }
  }
}
function concat2(strings) {
  return concat_loop(strings, "");
}
function repeat_loop(loop$times, loop$doubling_acc, loop$acc) {
  while (true) {
    let times = loop$times;
    let doubling_acc = loop$doubling_acc;
    let acc = loop$acc;
    let _block;
    let $ = times % 2;
    if ($ === 0) {
      _block = acc;
    } else {
      _block = acc + doubling_acc;
    }
    let acc$1 = _block;
    let times$1 = globalThis.Math.trunc(times / 2);
    let $1 = times$1 <= 0;
    if ($1) {
      return acc$1;
    } else {
      loop$times = times$1;
      loop$doubling_acc = doubling_acc + doubling_acc;
      loop$acc = acc$1;
    }
  }
}
function repeat(string4, times) {
  let $ = times <= 0;
  if ($) {
    return "";
  } else {
    return repeat_loop(times, string4, "");
  }
}
function join_loop(loop$strings, loop$separator, loop$accumulator) {
  while (true) {
    let strings = loop$strings;
    let separator = loop$separator;
    let accumulator = loop$accumulator;
    if (strings instanceof Empty) {
      return accumulator;
    } else {
      let string4 = strings.head;
      let strings$1 = strings.tail;
      loop$strings = strings$1;
      loop$separator = separator;
      loop$accumulator = accumulator + separator + string4;
    }
  }
}
function join(strings, separator) {
  if (strings instanceof Empty) {
    return "";
  } else {
    let first$1 = strings.head;
    let rest = strings.tail;
    return join_loop(rest, separator, first$1);
  }
}
function trim(string4) {
  let _pipe = string4;
  let _pipe$1 = trim_start(_pipe);
  return trim_end(_pipe$1);
}
function do_to_utf_codepoints(string4) {
  let _pipe = string4;
  let _pipe$1 = string_to_codepoint_integer_list(_pipe);
  return map2(_pipe$1, codepoint);
}
function to_utf_codepoints(string4) {
  return do_to_utf_codepoints(string4);
}

// build/dev/javascript/gleam_stdlib/gleam/bit_array.mjs
function base64_decode2(encoded) {
  let _block;
  let $ = bit_array_byte_size(bit_array_from_string(encoded)) % 4;
  if ($ === 0) {
    _block = encoded;
  } else {
    let n = $;
    _block = append2(encoded, repeat("=", 4 - n));
  }
  let padded = _block;
  return base64_decode(padded);
}

// build/dev/javascript/gleam_stdlib/gleam/result.mjs
function is_ok(result) {
  if (result instanceof Ok) {
    return true;
  } else {
    return false;
  }
}
function map4(result, fun) {
  if (result instanceof Ok) {
    let x = result[0];
    return new Ok(fun(x));
  } else {
    return result;
  }
}
function map_error(result, fun) {
  if (result instanceof Ok) {
    return result;
  } else {
    let error = result[0];
    return new Error2(fun(error));
  }
}
function try$(result, fun) {
  if (result instanceof Ok) {
    let x = result[0];
    return fun(x);
  } else {
    return result;
  }
}
function unwrap(result, default$) {
  if (result instanceof Ok) {
    let v = result[0];
    return v;
  } else {
    return default$;
  }
}
function replace_error(result, error) {
  if (result instanceof Ok) {
    return result;
  } else {
    return new Error2(error);
  }
}

// build/dev/javascript/gleam_json/gleam_json_ffi.mjs
function json_to_string(json) {
  return JSON.stringify(json);
}
function object(entries) {
  return Object.fromEntries(entries);
}
function identity2(x) {
  return x;
}
function array(list3) {
  const array3 = [];
  while (List$isNonEmpty(list3)) {
    array3.push(List$NonEmpty$first(list3));
    list3 = List$NonEmpty$rest(list3);
  }
  return array3;
}
function do_null() {
  return null;
}
function decode(string4) {
  try {
    const result = JSON.parse(string4);
    return Result$Ok(result);
  } catch (err) {
    return Result$Error(getJsonDecodeError(err, string4));
  }
}
function getJsonDecodeError(stdErr, json) {
  if (isUnexpectedEndOfInput(stdErr)) return DecodeError$UnexpectedEndOfInput();
  return toUnexpectedByteError(stdErr, json);
}
function isUnexpectedEndOfInput(err) {
  const unexpectedEndOfInputRegex = /((unexpected (end|eof))|(end of data)|(unterminated string)|(json( parse error|\.parse)\: expected '(\:|\}|\])'))/i;
  return unexpectedEndOfInputRegex.test(err.message);
}
function toUnexpectedByteError(err, json) {
  let converters = [
    v8UnexpectedByteError,
    oldV8UnexpectedByteError,
    jsCoreUnexpectedByteError,
    spidermonkeyUnexpectedByteError
  ];
  for (let converter of converters) {
    let result = converter(err, json);
    if (result) return result;
  }
  return DecodeError$UnexpectedByte("");
}
function v8UnexpectedByteError(err) {
  const regex = /unexpected token '(.)', ".+" is not valid JSON/i;
  const match = regex.exec(err.message);
  if (!match) return null;
  const byte = toHex(match[1]);
  return DecodeError$UnexpectedByte(byte);
}
function oldV8UnexpectedByteError(err) {
  const regex = /unexpected token (.) in JSON at position (\d+)/i;
  const match = regex.exec(err.message);
  if (!match) return null;
  const byte = toHex(match[1]);
  return DecodeError$UnexpectedByte(byte);
}
function spidermonkeyUnexpectedByteError(err, json) {
  const regex = /(unexpected character|expected .*) at line (\d+) column (\d+)/i;
  const match = regex.exec(err.message);
  if (!match) return null;
  const line = Number(match[2]);
  const column = Number(match[3]);
  const position = getPositionFromMultiline(line, column, json);
  const byte = toHex(json[position]);
  return DecodeError$UnexpectedByte(byte);
}
function jsCoreUnexpectedByteError(err) {
  const regex = /unexpected (identifier|token) "(.)"/i;
  const match = regex.exec(err.message);
  if (!match) return null;
  const byte = toHex(match[2]);
  return DecodeError$UnexpectedByte(byte);
}
function toHex(char) {
  return "0x" + char.charCodeAt(0).toString(16).toUpperCase();
}
function getPositionFromMultiline(line, column, string4) {
  if (line === 1) return column - 1;
  let currentLn = 1;
  let position = 0;
  string4.split("").find((char, idx) => {
    if (char === "\n") currentLn += 1;
    if (currentLn === line) {
      position = idx + column;
      return true;
    }
    return false;
  });
  return position;
}

// build/dev/javascript/gleam_json/gleam/json.mjs
var UnexpectedEndOfInput = class extends CustomType {
};
var DecodeError$UnexpectedEndOfInput = () => new UnexpectedEndOfInput();
var UnexpectedByte = class extends CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
};
var DecodeError$UnexpectedByte = ($0) => new UnexpectedByte($0);
var UnableToDecode = class extends CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
};
function do_parse(json, decoder4) {
  return try$(
    decode(json),
    (dynamic_value) => {
      let _pipe = run(dynamic_value, decoder4);
      return map_error(
        _pipe,
        (var0) => {
          return new UnableToDecode(var0);
        }
      );
    }
  );
}
function parse(json, decoder4) {
  return do_parse(json, decoder4);
}
function to_string2(json) {
  return json_to_string(json);
}
function string3(input) {
  return identity2(input);
}
function bool2(input) {
  return identity2(input);
}
function int3(input) {
  return identity2(input);
}
function float3(input) {
  return identity2(input);
}
function null$() {
  return do_null();
}
function object2(entries) {
  return object(entries);
}
function preprocessed_array(from2) {
  return array(from2);
}
function array2(entries, inner_type) {
  let _pipe = entries;
  let _pipe$1 = map2(_pipe, inner_type);
  return preprocessed_array(_pipe$1);
}

// build/dev/javascript/matrix/matrix/error.mjs
var Network = class extends CustomType {
  constructor(message) {
    super();
    this.message = message;
  }
};
var Server = class extends CustomType {
  constructor(status, code, message) {
    super();
    this.status = status;
    this.code = code;
    this.message = message;
  }
};
var RateLimited = class extends CustomType {
  constructor(retry_after_ms) {
    super();
    this.retry_after_ms = retry_after_ms;
  }
};
var Unexpected = class extends CustomType {
  constructor(message) {
    super();
    this.message = message;
  }
};

// ts/error.ts
var MatrixError = class extends Error {
  constructor(kind, message, status, code, retryAfterMs) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.retryAfterMs = retryAfterMs;
    this.name = "MatrixError";
  }
  kind;
  status;
  code;
  retryAfterMs;
};

// build/dev/javascript/matrix/matrix.mjs
var matrix_exports = {};
__export(matrix_exports, {
  Backward: () => Backward,
  Context: () => Context,
  Context$Context: () => Context$Context,
  Context$Context$0: () => Context$Context$0,
  Context$Context$1: () => Context$Context$1,
  Context$Context$2: () => Context$Context$2,
  Context$Context$3: () => Context$Context$3,
  Context$Context$4: () => Context$Context$4,
  Context$Context$5: () => Context$Context$5,
  Context$Context$after: () => Context$Context$after,
  Context$Context$before: () => Context$Context$before,
  Context$Context$end: () => Context$Context$end,
  Context$Context$event: () => Context$Context$event,
  Context$Context$start: () => Context$Context$start,
  Context$Context$state: () => Context$Context$state,
  Context$isContext: () => Context$isContext,
  Device: () => Device,
  Device$Device: () => Device$Device,
  Device$Device$0: () => Device$Device$0,
  Device$Device$1: () => Device$Device$1,
  Device$Device$2: () => Device$Device$2,
  Device$Device$3: () => Device$Device$3,
  Device$Device$device_id: () => Device$Device$device_id,
  Device$Device$display_name: () => Device$Device$display_name,
  Device$Device$last_seen_ip: () => Device$Device$last_seen_ip,
  Device$Device$last_seen_ts: () => Device$Device$last_seen_ts,
  Device$isDevice: () => Device$isDevice,
  Direction$Backward: () => Direction$Backward,
  Direction$Forward: () => Direction$Forward,
  Direction$isBackward: () => Direction$isBackward,
  Direction$isForward: () => Direction$isForward,
  Forward: () => Forward,
  Hierarchy: () => Hierarchy,
  Hierarchy$Hierarchy: () => Hierarchy$Hierarchy,
  Hierarchy$Hierarchy$0: () => Hierarchy$Hierarchy$0,
  Hierarchy$Hierarchy$1: () => Hierarchy$Hierarchy$1,
  Hierarchy$Hierarchy$next_batch: () => Hierarchy$Hierarchy$next_batch,
  Hierarchy$Hierarchy$rooms: () => Hierarchy$Hierarchy$rooms,
  Hierarchy$isHierarchy: () => Hierarchy$isHierarchy,
  HierarchyRoom: () => HierarchyRoom,
  HierarchyRoom$HierarchyRoom: () => HierarchyRoom$HierarchyRoom,
  HierarchyRoom$HierarchyRoom$0: () => HierarchyRoom$HierarchyRoom$0,
  HierarchyRoom$HierarchyRoom$1: () => HierarchyRoom$HierarchyRoom$1,
  HierarchyRoom$HierarchyRoom$2: () => HierarchyRoom$HierarchyRoom$2,
  HierarchyRoom$HierarchyRoom$3: () => HierarchyRoom$HierarchyRoom$3,
  HierarchyRoom$HierarchyRoom$4: () => HierarchyRoom$HierarchyRoom$4,
  HierarchyRoom$HierarchyRoom$5: () => HierarchyRoom$HierarchyRoom$5,
  HierarchyRoom$HierarchyRoom$canonical_alias: () => HierarchyRoom$HierarchyRoom$canonical_alias,
  HierarchyRoom$HierarchyRoom$name: () => HierarchyRoom$HierarchyRoom$name,
  HierarchyRoom$HierarchyRoom$num_joined_members: () => HierarchyRoom$HierarchyRoom$num_joined_members,
  HierarchyRoom$HierarchyRoom$room_id: () => HierarchyRoom$HierarchyRoom$room_id,
  HierarchyRoom$HierarchyRoom$room_type: () => HierarchyRoom$HierarchyRoom$room_type,
  HierarchyRoom$HierarchyRoom$topic: () => HierarchyRoom$HierarchyRoom$topic,
  HierarchyRoom$isHierarchyRoom: () => HierarchyRoom$isHierarchyRoom,
  Messages: () => Messages,
  Messages$Messages: () => Messages$Messages,
  Messages$Messages$0: () => Messages$Messages$0,
  Messages$Messages$1: () => Messages$Messages$1,
  Messages$Messages$events: () => Messages$Messages$events,
  Messages$Messages$next: () => Messages$Messages$next,
  Messages$isMessages: () => Messages$isMessages,
  PrivateChat: () => PrivateChat,
  Profile: () => Profile,
  Profile$Profile: () => Profile$Profile,
  Profile$Profile$0: () => Profile$Profile$0,
  Profile$Profile$1: () => Profile$Profile$1,
  Profile$Profile$avatar: () => Profile$Profile$avatar,
  Profile$Profile$display_name: () => Profile$Profile$display_name,
  Profile$isProfile: () => Profile$isProfile,
  PublicChat: () => PublicChat,
  Relations: () => Relations,
  Relations$Relations: () => Relations$Relations,
  Relations$Relations$0: () => Relations$Relations$0,
  Relations$Relations$1: () => Relations$Relations$1,
  Relations$Relations$2: () => Relations$Relations$2,
  Relations$Relations$events: () => Relations$Relations$events,
  Relations$Relations$next_batch: () => Relations$Relations$next_batch,
  Relations$Relations$prev_batch: () => Relations$Relations$prev_batch,
  Relations$isRelations: () => Relations$isRelations,
  RoomPreset$PrivateChat: () => RoomPreset$PrivateChat,
  RoomPreset$PublicChat: () => RoomPreset$PublicChat,
  RoomPreset$TrustedPrivateChat: () => RoomPreset$TrustedPrivateChat,
  RoomPreset$isPrivateChat: () => RoomPreset$isPrivateChat,
  RoomPreset$isPublicChat: () => RoomPreset$isPublicChat,
  RoomPreset$isTrustedPrivateChat: () => RoomPreset$isTrustedPrivateChat,
  Search: () => Search,
  Search$Search: () => Search$Search,
  Search$Search$0: () => Search$Search$0,
  Search$Search$1: () => Search$Search$1,
  Search$Search$2: () => Search$Search$2,
  Search$Search$3: () => Search$Search$3,
  Search$Search$count: () => Search$Search$count,
  Search$Search$highlights: () => Search$Search$highlights,
  Search$Search$next_batch: () => Search$Search$next_batch,
  Search$Search$results: () => Search$Search$results,
  Search$isSearch: () => Search$isSearch,
  SearchResult: () => SearchResult,
  SearchResult$SearchResult: () => SearchResult$SearchResult,
  SearchResult$SearchResult$0: () => SearchResult$SearchResult$0,
  SearchResult$SearchResult$1: () => SearchResult$SearchResult$1,
  SearchResult$SearchResult$2: () => SearchResult$SearchResult$2,
  SearchResult$SearchResult$3: () => SearchResult$SearchResult$3,
  SearchResult$SearchResult$after: () => SearchResult$SearchResult$after,
  SearchResult$SearchResult$before: () => SearchResult$SearchResult$before,
  SearchResult$SearchResult$event: () => SearchResult$SearchResult$event,
  SearchResult$SearchResult$rank: () => SearchResult$SearchResult$rank,
  SearchResult$isSearchResult: () => SearchResult$isSearchResult,
  TrustedPrivateChat: () => TrustedPrivateChat,
  account_data: () => account_data,
  ban: () => ban,
  capabilities: () => capabilities,
  context: () => context,
  create_room: () => create_room,
  delete_devices: () => delete_devices,
  devices: () => devices,
  download: () => download2,
  edit_text: () => edit_text,
  forget: () => forget,
  hierarchy: () => hierarchy,
  invite: () => invite,
  join: () => join2,
  joined_rooms: () => joined_rooms,
  kick: () => kick,
  knock: () => knock,
  leave: () => leave,
  login: () => login,
  login_flows: () => login_flows,
  logout: () => logout,
  mark_read: () => mark_read,
  media_config: () => media_config,
  messages: () => messages,
  profile: () => profile,
  push_rules: () => push_rules,
  redact: () => redact,
  register_with_token: () => register_with_token,
  relations: () => relations,
  resolve_alias: () => resolve_alias,
  restore: () => restore,
  room_account_data: () => room_account_data,
  search: () => search,
  send_event: () => send_event,
  send_file: () => send_file,
  send_html: () => send_html,
  send_image: () => send_image,
  send_media: () => send_media,
  send_message: () => send_message,
  send_reaction: () => send_reaction,
  send_reply: () => send_reply,
  send_state: () => send_state,
  send_text: () => send_text,
  set_account_data: () => set_account_data,
  set_avatar_url: () => set_avatar_url,
  set_display_name: () => set_display_name,
  set_pusher: () => set_pusher,
  set_room_account_data: () => set_room_account_data,
  set_room_avatar: () => set_room_avatar,
  set_room_name: () => set_room_name,
  set_room_topic: () => set_room_topic,
  set_typing: () => set_typing,
  state: () => state,
  unban: () => unban,
  upload: () => upload2,
  versions: () => versions
});

// build/dev/javascript/gleam_javascript/gleam_javascript_ffi.mjs
var PromiseLayer = class _PromiseLayer {
  constructor(promise) {
    this.promise = promise;
  }
  static wrap(value) {
    return value instanceof Promise ? new _PromiseLayer(value) : value;
  }
  static unwrap(value) {
    return value instanceof _PromiseLayer ? value.promise : value;
  }
};
function resolve(value) {
  return Promise.resolve(PromiseLayer.wrap(value));
}
function then_await(promise, fn) {
  return promise.then((value) => fn(PromiseLayer.unwrap(value)));
}
function map_promise(promise, fn) {
  return promise.then(
    (value) => PromiseLayer.wrap(fn(PromiseLayer.unwrap(value)))
  );
}
function wait(delay) {
  return new Promise((resolve2) => {
    globalThis.setTimeout(resolve2, delay);
  });
}

// build/dev/javascript/gleam_javascript/gleam/javascript/promise.mjs
function map_try(promise, callback) {
  let _pipe = promise;
  return map_promise(
    _pipe,
    (result) => {
      if (result instanceof Ok) {
        let a = result[0];
        return callback(a);
      } else {
        return result;
      }
    }
  );
}
function try_await(promise, callback) {
  let _pipe = promise;
  return then_await(
    _pipe,
    (result) => {
      if (result instanceof Ok) {
        let a = result[0];
        return callback(a);
      } else {
        let e = result[0];
        return resolve(new Error2(e));
      }
    }
  );
}

// build/dev/javascript/matrix/matrix/api.mjs
var api_exports = {};
__export(api_exports, {
  Client: () => Client,
  Client$Client: () => Client$Client,
  Client$Client$0: () => Client$Client$0,
  Client$Client$1: () => Client$Client$1,
  Client$Client$2: () => Client$Client$2,
  Client$Client$3: () => Client$Client$3,
  Client$Client$access_token: () => Client$Client$access_token,
  Client$Client$device_id: () => Client$Client$device_id,
  Client$Client$homeserver: () => Client$Client$homeserver,
  Client$Client$user_id: () => Client$Client$user_id,
  Client$isClient: () => Client$isClient,
  Delete: () => Delete,
  Get: () => Get,
  Method$Delete: () => Method$Delete,
  Method$Get: () => Method$Get,
  Method$Post: () => Method$Post,
  Method$Put: () => Method$Put,
  Method$isDelete: () => Method$isDelete,
  Method$isGet: () => Method$isGet,
  Method$isPost: () => Method$isPost,
  Method$isPut: () => Method$isPut,
  Post: () => Post,
  Put: () => Put,
  anonymous: () => anonymous,
  download: () => download,
  encode: () => encode,
  error_from_body: () => error_from_body,
  expect: () => expect,
  request: () => request,
  request_status: () => request_status,
  transaction_id: () => transactionId,
  upload: () => upload
});

// build/dev/javascript/gleam_stdlib/gleam/uri.mjs
function percent_encode_query(part2) {
  let _pipe = percent_encode(part2);
  return replace(_pipe, "+", "%2B");
}
function query_pair(pair) {
  let _pipe = toList([
    percent_encode_query(pair[0]),
    "=",
    percent_encode_query(pair[1])
  ]);
  return concat(_pipe);
}
function query_to_string(query) {
  let _pipe = query;
  let _pipe$1 = map2(_pipe, query_pair);
  let _pipe$2 = intersperse(_pipe$1, identity("&"));
  let _pipe$3 = concat(_pipe$2);
  return identity(_pipe$3);
}

// build/dev/javascript/matrix/matrix_ffi.mjs
var bytesOf = (bitArray) => bitArray.rawBuffer.subarray(0, bitArray.byteSize);
async function fetchJson(method2, url, token2, body) {
  const headers = {};
  if (token2 !== "") headers["Authorization"] = `Bearer ${token2}`;
  const options = { method: method2, headers };
  if (body !== "") {
    headers["Content-Type"] = "application/json";
    options.body = body;
  }
  try {
    const response = await globalThis.fetch(url, options);
    const text = await response.text();
    return new Ok([response.status, text]);
  } catch (err) {
    return new Error2(String(err?.message ?? err));
  }
}
async function uploadBytes(url, token2, contentType, bitArray) {
  const headers = { "Content-Type": contentType };
  if (token2 !== "") headers["Authorization"] = `Bearer ${token2}`;
  try {
    const response = await globalThis.fetch(url, {
      method: "POST",
      headers,
      body: bytesOf(bitArray)
    });
    const text = await response.text();
    return new Ok([response.status, text]);
  } catch (err) {
    return new Error2(String(err?.message ?? err));
  }
}
async function downloadBytes(url, token2) {
  const headers = {};
  if (token2 !== "") headers["Authorization"] = `Bearer ${token2}`;
  try {
    const response = await globalThis.fetch(url, { method: "GET", headers });
    const buffer = new Uint8Array(await response.arrayBuffer());
    return new Ok([response.status, new BitArray(buffer)]);
  } catch (err) {
    return new Error2(String(err?.message ?? err));
  }
}
var counter = 0;
function transactionId() {
  counter += 1;
  return `gleam.${Date.now()}.${counter}`;
}

// build/dev/javascript/matrix/matrix/api.mjs
var Client = class extends CustomType {
  constructor(homeserver, access_token, user_id, device_id) {
    super();
    this.homeserver = homeserver;
    this.access_token = access_token;
    this.user_id = user_id;
    this.device_id = device_id;
  }
};
var Client$Client = (homeserver, access_token, user_id, device_id) => new Client(homeserver, access_token, user_id, device_id);
var Client$isClient = (value) => value instanceof Client;
var Client$Client$homeserver = (value) => value.homeserver;
var Client$Client$0 = (value) => value.homeserver;
var Client$Client$access_token = (value) => value.access_token;
var Client$Client$1 = (value) => value.access_token;
var Client$Client$user_id = (value) => value.user_id;
var Client$Client$2 = (value) => value.user_id;
var Client$Client$device_id = (value) => value.device_id;
var Client$Client$3 = (value) => value.device_id;
var Get = class extends CustomType {
};
var Method$Get = () => new Get();
var Method$isGet = (value) => value instanceof Get;
var Post = class extends CustomType {
};
var Method$Post = () => new Post();
var Method$isPost = (value) => value instanceof Post;
var Put = class extends CustomType {
};
var Method$Put = () => new Put();
var Method$isPut = (value) => value instanceof Put;
var Delete = class extends CustomType {
};
var Method$Delete = () => new Delete();
var Method$isDelete = (value) => value instanceof Delete;
function anonymous(homeserver) {
  let _block;
  let $ = ends_with(homeserver, "/");
  if ($) {
    _block = drop_end(homeserver, 1);
  } else {
    _block = homeserver;
  }
  let homeserver$1 = _block;
  return new Client(homeserver$1, "", "", "");
}
function encode(segment) {
  return percent_encode(segment);
}
function error_from_body(status, text) {
  let decoder4 = optional_field(
    "errcode",
    "M_UNKNOWN",
    string2,
    (code) => {
      return optional_field(
        "error",
        "",
        string2,
        (message) => {
          return optional_field(
            "retry_after_ms",
            1e3,
            int2,
            (retry) => {
              return success([code, message, retry]);
            }
          );
        }
      );
    }
  );
  let $ = parse(text, decoder4);
  if ($ instanceof Ok) {
    let $1 = $[0][0];
    if ($1 === "M_LIMIT_EXCEEDED") {
      let retry = $[0][2];
      return new RateLimited(retry);
    } else {
      let code = $1;
      let message = $[0][1];
      return new Server(status, code, message);
    }
  } else {
    return new Server(status, "M_UNKNOWN", text);
  }
}
function empty_to_object(text) {
  let $ = trim(text);
  if ($ === "") {
    return "{}";
  } else {
    return text;
  }
}
function method_name(method2) {
  if (method2 instanceof Get) {
    return "GET";
  } else if (method2 instanceof Post) {
    return "POST";
  } else if (method2 instanceof Put) {
    return "PUT";
  } else {
    return "DELETE";
  }
}
function query_string(query) {
  if (query instanceof Empty) {
    return "";
  } else {
    return "?" + query_to_string(query);
  }
}
function request(client, method2, path, query, body) {
  let url = client.homeserver + path + query_string(query);
  let _block;
  if (body instanceof Some) {
    let json = body[0];
    _block = to_string2(json);
  } else {
    _block = "";
  }
  let payload = _block;
  return map_promise(
    fetchJson(method_name(method2), url, client.access_token, payload),
    (outcome) => {
      if (outcome instanceof Ok) {
        let status = outcome[0][0];
        if (status >= 200 && status < 300) {
          let text = outcome[0][1];
          let _pipe = parse(empty_to_object(text), dynamic);
          return replace_error(
            _pipe,
            new Unexpected("Response is not valid JSON")
          );
        } else {
          let status2 = outcome[0][0];
          let text = outcome[0][1];
          return new Error2(error_from_body(status2, text));
        }
      } else {
        let message = outcome[0];
        return new Error2(new Network(message));
      }
    }
  );
}
function request_status(client, method2, path, query, body) {
  let url = client.homeserver + path + query_string(query);
  let _block;
  if (body instanceof Some) {
    let json = body[0];
    _block = to_string2(json);
  } else {
    _block = "";
  }
  let payload = _block;
  return map_promise(
    fetchJson(method_name(method2), url, client.access_token, payload),
    (outcome) => {
      if (outcome instanceof Ok) {
        let status = outcome[0][0];
        let text = outcome[0][1];
        let _pipe = parse(empty_to_object(text), dynamic);
        let _pipe$1 = map4(_pipe, (body2) => {
          return [status, body2];
        });
        return replace_error(
          _pipe$1,
          new Unexpected("Response is not valid JSON")
        );
      } else {
        let message = outcome[0];
        return new Error2(new Network(message));
      }
    }
  );
}
function expect(client, method2, path, query, body, decoder4) {
  return map_try(
    request(client, method2, path, query, body),
    (response) => {
      let _pipe = run(response, decoder4);
      return replace_error(
        _pipe,
        new Unexpected(
          "Response from " + path + " did not have the expected shape"
        )
      );
    }
  );
}
function upload(client, path, query, content_type, data2) {
  let url = client.homeserver + path + query_string(query);
  return map_promise(
    uploadBytes(url, client.access_token, content_type, data2),
    (outcome) => {
      if (outcome instanceof Ok) {
        let status = outcome[0][0];
        if (status >= 200 && status < 300) {
          let text = outcome[0][1];
          let _pipe = parse(text, dynamic);
          return replace_error(
            _pipe,
            new Unexpected("Upload response is not JSON")
          );
        } else {
          let status2 = outcome[0][0];
          let text = outcome[0][1];
          return new Error2(error_from_body(status2, text));
        }
      } else {
        let message = outcome[0];
        return new Error2(new Network(message));
      }
    }
  );
}
function download(client, path) {
  return map_promise(
    downloadBytes(client.homeserver + path, client.access_token),
    (outcome) => {
      if (outcome instanceof Ok) {
        let status = outcome[0][0];
        if (status >= 200 && status < 300) {
          let bytes2 = outcome[0][1];
          return new Ok(bytes2);
        } else {
          let status2 = outcome[0][0];
          return new Error2(
            new Server(status2, "M_UNKNOWN", "media download failed")
          );
        }
      } else {
        let message = outcome[0];
        return new Error2(new Network(message));
      }
    }
  );
}

// build/dev/javascript/matrix/matrix/event.mjs
var Event = class extends CustomType {
  constructor(event_type, id, sender, state_key, timestamp, content) {
    super();
    this.event_type = event_type;
    this.id = id;
    this.sender = sender;
    this.state_key = state_key;
    this.timestamp = timestamp;
    this.content = content;
  }
};
function decoder() {
  return field(
    "type",
    string2,
    (event_type) => {
      return optional_field(
        "event_id",
        new None(),
        optional(string2),
        (id) => {
          return optional_field(
            "sender",
            new None(),
            optional(string2),
            (sender) => {
              return optional_field(
                "state_key",
                new None(),
                optional(string2),
                (state_key) => {
                  return optional_field(
                    "origin_server_ts",
                    new None(),
                    optional(int2),
                    (timestamp) => {
                      return field(
                        "content",
                        dynamic,
                        (content) => {
                          return success(
                            new Event(
                              event_type,
                              id,
                              sender,
                              state_key,
                              timestamp,
                              content
                            )
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}

// build/dev/javascript/matrix/matrix.mjs
var PrivateChat = class extends CustomType {
};
var RoomPreset$PrivateChat = () => new PrivateChat();
var RoomPreset$isPrivateChat = (value) => value instanceof PrivateChat;
var TrustedPrivateChat = class extends CustomType {
};
var RoomPreset$TrustedPrivateChat = () => new TrustedPrivateChat();
var RoomPreset$isTrustedPrivateChat = (value) => value instanceof TrustedPrivateChat;
var PublicChat = class extends CustomType {
};
var RoomPreset$PublicChat = () => new PublicChat();
var RoomPreset$isPublicChat = (value) => value instanceof PublicChat;
var Messages = class extends CustomType {
  constructor(events, next) {
    super();
    this.events = events;
    this.next = next;
  }
};
var Messages$Messages = (events, next) => new Messages(events, next);
var Messages$isMessages = (value) => value instanceof Messages;
var Messages$Messages$events = (value) => value.events;
var Messages$Messages$0 = (value) => value.events;
var Messages$Messages$next = (value) => value.next;
var Messages$Messages$1 = (value) => value.next;
var Backward = class extends CustomType {
};
var Direction$Backward = () => new Backward();
var Direction$isBackward = (value) => value instanceof Backward;
var Forward = class extends CustomType {
};
var Direction$Forward = () => new Forward();
var Direction$isForward = (value) => value instanceof Forward;
var Profile = class extends CustomType {
  constructor(display_name, avatar) {
    super();
    this.display_name = display_name;
    this.avatar = avatar;
  }
};
var Profile$Profile = (display_name, avatar) => new Profile(display_name, avatar);
var Profile$isProfile = (value) => value instanceof Profile;
var Profile$Profile$display_name = (value) => value.display_name;
var Profile$Profile$0 = (value) => value.display_name;
var Profile$Profile$avatar = (value) => value.avatar;
var Profile$Profile$1 = (value) => value.avatar;
var Relations = class extends CustomType {
  constructor(events, next_batch, prev_batch) {
    super();
    this.events = events;
    this.next_batch = next_batch;
    this.prev_batch = prev_batch;
  }
};
var Relations$Relations = (events, next_batch, prev_batch) => new Relations(events, next_batch, prev_batch);
var Relations$isRelations = (value) => value instanceof Relations;
var Relations$Relations$events = (value) => value.events;
var Relations$Relations$0 = (value) => value.events;
var Relations$Relations$next_batch = (value) => value.next_batch;
var Relations$Relations$1 = (value) => value.next_batch;
var Relations$Relations$prev_batch = (value) => value.prev_batch;
var Relations$Relations$2 = (value) => value.prev_batch;
var Context = class extends CustomType {
  constructor(event2, before, after, state2, start, end) {
    super();
    this.event = event2;
    this.before = before;
    this.after = after;
    this.state = state2;
    this.start = start;
    this.end = end;
  }
};
var Context$Context = (event2, before, after, state2, start, end) => new Context(event2, before, after, state2, start, end);
var Context$isContext = (value) => value instanceof Context;
var Context$Context$event = (value) => value.event;
var Context$Context$0 = (value) => value.event;
var Context$Context$before = (value) => value.before;
var Context$Context$1 = (value) => value.before;
var Context$Context$after = (value) => value.after;
var Context$Context$2 = (value) => value.after;
var Context$Context$state = (value) => value.state;
var Context$Context$3 = (value) => value.state;
var Context$Context$start = (value) => value.start;
var Context$Context$4 = (value) => value.start;
var Context$Context$end = (value) => value.end;
var Context$Context$5 = (value) => value.end;
var HierarchyRoom = class extends CustomType {
  constructor(room_id, name, topic, canonical_alias, num_joined_members, room_type) {
    super();
    this.room_id = room_id;
    this.name = name;
    this.topic = topic;
    this.canonical_alias = canonical_alias;
    this.num_joined_members = num_joined_members;
    this.room_type = room_type;
  }
};
var HierarchyRoom$HierarchyRoom = (room_id, name, topic, canonical_alias, num_joined_members, room_type) => new HierarchyRoom(
  room_id,
  name,
  topic,
  canonical_alias,
  num_joined_members,
  room_type
);
var HierarchyRoom$isHierarchyRoom = (value) => value instanceof HierarchyRoom;
var HierarchyRoom$HierarchyRoom$room_id = (value) => value.room_id;
var HierarchyRoom$HierarchyRoom$0 = (value) => value.room_id;
var HierarchyRoom$HierarchyRoom$name = (value) => value.name;
var HierarchyRoom$HierarchyRoom$1 = (value) => value.name;
var HierarchyRoom$HierarchyRoom$topic = (value) => value.topic;
var HierarchyRoom$HierarchyRoom$2 = (value) => value.topic;
var HierarchyRoom$HierarchyRoom$canonical_alias = (value) => value.canonical_alias;
var HierarchyRoom$HierarchyRoom$3 = (value) => value.canonical_alias;
var HierarchyRoom$HierarchyRoom$num_joined_members = (value) => value.num_joined_members;
var HierarchyRoom$HierarchyRoom$4 = (value) => value.num_joined_members;
var HierarchyRoom$HierarchyRoom$room_type = (value) => value.room_type;
var HierarchyRoom$HierarchyRoom$5 = (value) => value.room_type;
var Hierarchy = class extends CustomType {
  constructor(rooms, next_batch) {
    super();
    this.rooms = rooms;
    this.next_batch = next_batch;
  }
};
var Hierarchy$Hierarchy = (rooms, next_batch) => new Hierarchy(rooms, next_batch);
var Hierarchy$isHierarchy = (value) => value instanceof Hierarchy;
var Hierarchy$Hierarchy$rooms = (value) => value.rooms;
var Hierarchy$Hierarchy$0 = (value) => value.rooms;
var Hierarchy$Hierarchy$next_batch = (value) => value.next_batch;
var Hierarchy$Hierarchy$1 = (value) => value.next_batch;
var Device = class extends CustomType {
  constructor(device_id, display_name, last_seen_ip, last_seen_ts) {
    super();
    this.device_id = device_id;
    this.display_name = display_name;
    this.last_seen_ip = last_seen_ip;
    this.last_seen_ts = last_seen_ts;
  }
};
var Device$Device = (device_id, display_name, last_seen_ip, last_seen_ts) => new Device(device_id, display_name, last_seen_ip, last_seen_ts);
var Device$isDevice = (value) => value instanceof Device;
var Device$Device$device_id = (value) => value.device_id;
var Device$Device$0 = (value) => value.device_id;
var Device$Device$display_name = (value) => value.display_name;
var Device$Device$1 = (value) => value.display_name;
var Device$Device$last_seen_ip = (value) => value.last_seen_ip;
var Device$Device$2 = (value) => value.last_seen_ip;
var Device$Device$last_seen_ts = (value) => value.last_seen_ts;
var Device$Device$3 = (value) => value.last_seen_ts;
var SearchResult = class extends CustomType {
  constructor(rank, event2, before, after) {
    super();
    this.rank = rank;
    this.event = event2;
    this.before = before;
    this.after = after;
  }
};
var SearchResult$SearchResult = (rank, event2, before, after) => new SearchResult(rank, event2, before, after);
var SearchResult$isSearchResult = (value) => value instanceof SearchResult;
var SearchResult$SearchResult$rank = (value) => value.rank;
var SearchResult$SearchResult$0 = (value) => value.rank;
var SearchResult$SearchResult$event = (value) => value.event;
var SearchResult$SearchResult$1 = (value) => value.event;
var SearchResult$SearchResult$before = (value) => value.before;
var SearchResult$SearchResult$2 = (value) => value.before;
var SearchResult$SearchResult$after = (value) => value.after;
var SearchResult$SearchResult$3 = (value) => value.after;
var Search = class extends CustomType {
  constructor(count, results, highlights, next_batch) {
    super();
    this.count = count;
    this.results = results;
    this.highlights = highlights;
    this.next_batch = next_batch;
  }
};
var Search$Search = (count, results, highlights, next_batch) => new Search(count, results, highlights, next_batch);
var Search$isSearch = (value) => value instanceof Search;
var Search$Search$count = (value) => value.count;
var Search$Search$0 = (value) => value.count;
var Search$Search$results = (value) => value.results;
var Search$Search$1 = (value) => value.results;
var Search$Search$highlights = (value) => value.highlights;
var Search$Search$2 = (value) => value.highlights;
var Search$Search$next_batch = (value) => value.next_batch;
var Search$Search$3 = (value) => value.next_batch;
function versions(homeserver) {
  return expect(
    anonymous(homeserver),
    new Get(),
    "/_matrix/client/versions",
    toList([]),
    new None(),
    at(toList(["versions"]), list2(string2))
  );
}
function login(homeserver, username, password) {
  let body = object2(
    toList([
      ["type", string3("m.login.password")],
      [
        "identifier",
        object2(
          toList([
            ["type", string3("m.id.user")],
            ["user", string3(username)]
          ])
        )
      ],
      ["password", string3(password)],
      ["initial_device_display_name", string3("matrix-gleam-sdk")]
    ])
  );
  let anonymous2 = anonymous(homeserver);
  let decoder4 = field(
    "user_id",
    string2,
    (user_id) => {
      return field(
        "access_token",
        string2,
        (access_token) => {
          return optional_field(
            "device_id",
            "",
            string2,
            (device_id) => {
              return success(
                new Client(
                  anonymous2.homeserver,
                  access_token,
                  user_id,
                  device_id
                )
              );
            }
          );
        }
      );
    }
  );
  return expect(
    anonymous2,
    new Post(),
    "/_matrix/client/v3/login",
    toList([]),
    new Some(body),
    decoder4
  );
}
function status_error(status, body) {
  let decoder4 = optional_field(
    "errcode",
    "M_UNKNOWN",
    string2,
    (code) => {
      return optional_field(
        "error",
        "",
        string2,
        (message) => {
          return success([code, message]);
        }
      );
    }
  );
  let $ = run(body, decoder4);
  if ($ instanceof Ok) {
    let code = $[0][0];
    let message = $[0][1];
    return new Server(status, code, message);
  } else {
    return new Server(status, "M_UNKNOWN", "");
  }
}
function next_auth_stage(body, token2) {
  let decoder4 = field(
    "session",
    string2,
    (session) => {
      return optional_field(
        "completed",
        toList([]),
        list2(string2),
        (completed) => {
          return success([session, completed]);
        }
      );
    }
  );
  let $ = run(body, decoder4);
  if ($ instanceof Ok) {
    let session = $[0][0];
    let completed = $[0][1];
    let $1 = contains(completed, "m.login.registration_token");
    if ($1) {
      return new Ok(
        object2(
          toList([
            ["type", string3("m.login.dummy")],
            ["session", string3(session)]
          ])
        )
      );
    } else {
      return new Ok(
        object2(
          toList([
            ["type", string3("m.login.registration_token")],
            ["token", string3(token2)],
            ["session", string3(session)]
          ])
        )
      );
    }
  } else {
    return new Error2("Homeserver returned a 401 without a UIA session");
  }
}
function decode_registered(client, body) {
  let decoder4 = field(
    "user_id",
    string2,
    (user_id) => {
      return field(
        "access_token",
        string2,
        (access_token) => {
          return optional_field(
            "device_id",
            "",
            string2,
            (device_id) => {
              return success(
                new Client(client.homeserver, access_token, user_id, device_id)
              );
            }
          );
        }
      );
    }
  );
  let _pipe = run(body, decoder4);
  return replace_error(
    _pipe,
    new Unexpected(
      "Registration succeeded but the response had no access token (was inhibit_login set?)"
    )
  );
}
function register_loop(client, username, password, token2, auth, attempts) {
  let $ = attempts > 6;
  if ($) {
    return resolve(
      new Error2(
        new Unexpected(
          "Registration did not complete after several auth stages"
        )
      )
    );
  } else {
    let base = toList([
      ["username", string3(username)],
      ["password", string3(password)],
      ["initial_device_display_name", string3("matrix-gleam-sdk")]
    ]);
    let _block;
    if (auth instanceof Some) {
      let auth$1 = auth[0];
      _block = prepend(["auth", auth$1], base);
    } else {
      _block = base;
    }
    let fields = _block;
    return try_await(
      request_status(
        client,
        new Post(),
        "/_matrix/client/v3/register",
        toList([]),
        new Some(object2(fields))
      ),
      (_use0) => {
        let status = _use0[0];
        let body = _use0[1];
        if (status === 200) {
          return resolve(decode_registered(client, body));
        } else if (status === 401) {
          let $1 = next_auth_stage(body, token2);
          if ($1 instanceof Ok) {
            let next = $1[0];
            return register_loop(
              client,
              username,
              password,
              token2,
              new Some(next),
              attempts + 1
            );
          } else {
            let message = $1[0];
            return resolve(new Error2(new Unexpected(message)));
          }
        } else {
          return resolve(new Error2(status_error(status, body)));
        }
      }
    );
  }
}
function register_with_token(homeserver, username, password, registration_token) {
  return register_loop(
    anonymous(homeserver),
    username,
    password,
    registration_token,
    new None(),
    0
  );
}
function restore(homeserver, access_token) {
  let _block;
  let _record = anonymous(homeserver);
  _block = new Client(
    _record.homeserver,
    access_token,
    _record.user_id,
    _record.device_id
  );
  let client = _block;
  let decoder4 = field(
    "user_id",
    string2,
    (user_id) => {
      return optional_field(
        "device_id",
        "",
        string2,
        (device_id) => {
          return success(
            new Client(
              client.homeserver,
              client.access_token,
              user_id,
              device_id
            )
          );
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/account/whoami",
    toList([]),
    new None(),
    decoder4
  );
}
function post_unit(client, path, body) {
  return expect(
    client,
    new Post(),
    path,
    toList([]),
    new Some(body),
    success(void 0)
  );
}
function logout(client) {
  return post_unit(
    client,
    "/_matrix/client/v3/logout",
    object2(toList([]))
  );
}
function event_id_decoder() {
  return at(toList(["event_id"]), string2);
}
function send_event(client, room_id, event_type, content) {
  let path = "/_matrix/client/v3/rooms/" + encode(room_id) + "/send/" + encode(
    event_type
  ) + "/" + transactionId();
  return expect(
    client,
    new Put(),
    path,
    toList([]),
    new Some(content),
    event_id_decoder()
  );
}
function send_message(client, room_id, content) {
  return send_event(client, room_id, "m.room.message", object2(content));
}
function send_text(client, room_id, body) {
  return send_message(
    client,
    room_id,
    toList([["msgtype", string3("m.text")], ["body", string3(body)]])
  );
}
function send_html(client, room_id, body, html) {
  return send_message(
    client,
    room_id,
    toList([
      ["msgtype", string3("m.text")],
      ["body", string3(body)],
      ["format", string3("org.matrix.custom.html")],
      ["formatted_body", string3(html)]
    ])
  );
}
function send_state(client, room_id, event_type, state_key, content) {
  let path = "/_matrix/client/v3/rooms/" + encode(room_id) + "/state/" + encode(
    event_type
  ) + "/" + encode(state_key);
  return expect(
    client,
    new Put(),
    path,
    toList([]),
    new Some(content),
    event_id_decoder()
  );
}
function redact(client, room_id, event_id, reason) {
  let path = "/_matrix/client/v3/rooms/" + encode(room_id) + "/redact/" + encode(
    event_id
  ) + "/" + transactionId();
  let _block;
  if (reason instanceof Some) {
    let reason$1 = reason[0];
    _block = object2(toList([["reason", string3(reason$1)]]));
  } else {
    _block = object2(toList([]));
  }
  let body = _block;
  return expect(
    client,
    new Put(),
    path,
    toList([]),
    new Some(body),
    event_id_decoder()
  );
}
function create_room(client, name, preset2, invite2) {
  let _block;
  if (preset2 instanceof PrivateChat) {
    _block = "private_chat";
  } else if (preset2 instanceof TrustedPrivateChat) {
    _block = "trusted_private_chat";
  } else {
    _block = "public_chat";
  }
  let preset$1 = _block;
  let _block$1;
  let _pipe = toList([
    ["preset", string3(preset$1)],
    ["invite", array2(invite2, string3)]
  ]);
  _block$1 = append(
    _pipe,
    (() => {
      if (name instanceof Some) {
        let name$1 = name[0];
        return toList([["name", string3(name$1)]]);
      } else {
        return toList([]);
      }
    })()
  );
  let body = _block$1;
  return expect(
    client,
    new Post(),
    "/_matrix/client/v3/createRoom",
    toList([]),
    new Some(object2(body)),
    at(toList(["room_id"]), string2)
  );
}
function join2(client, room_id_or_alias) {
  return expect(
    client,
    new Post(),
    "/_matrix/client/v3/join/" + encode(room_id_or_alias),
    toList([]),
    new Some(object2(toList([]))),
    at(toList(["room_id"]), string2)
  );
}
function leave(client, room_id) {
  return post_unit(
    client,
    "/_matrix/client/v3/rooms/" + encode(room_id) + "/leave",
    object2(toList([]))
  );
}
function invite(client, room_id, user_id) {
  return post_unit(
    client,
    "/_matrix/client/v3/rooms/" + encode(room_id) + "/invite",
    object2(toList([["user_id", string3(user_id)]]))
  );
}
function joined_rooms(client) {
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/joined_rooms",
    toList([]),
    new None(),
    at(toList(["joined_rooms"]), list2(string2))
  );
}
function messages(client, room_id, direction, from2, limit) {
  let _block;
  if (direction instanceof Backward) {
    _block = "b";
  } else {
    _block = "f";
  }
  let dir = _block;
  let query = prepend(
    ["dir", dir],
    prepend(
      ["limit", to_string(limit)],
      (() => {
        if (from2 instanceof Some) {
          let token2 = from2[0];
          return toList([["from", token2]]);
        } else {
          return toList([]);
        }
      })()
    )
  );
  let decoder4 = field(
    "chunk",
    list2(decoder()),
    (events) => {
      return optional_field(
        "end",
        new None(),
        optional(string2),
        (next) => {
          return success(new Messages(events, next));
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/rooms/" + encode(room_id) + "/messages",
    query,
    new None(),
    decoder4
  );
}
function state(client, room_id) {
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/rooms/" + encode(room_id) + "/state",
    toList([]),
    new None(),
    list2(decoder())
  );
}
function set_typing(client, room_id, typing) {
  let path = "/_matrix/client/v3/rooms/" + encode(room_id) + "/typing/" + encode(
    client.user_id
  );
  let _block;
  if (typing) {
    _block = object2(
      toList([["typing", bool2(true)], ["timeout", int3(3e4)]])
    );
  } else {
    _block = object2(toList([["typing", bool2(false)]]));
  }
  let body = _block;
  return expect(
    client,
    new Put(),
    path,
    toList([]),
    new Some(body),
    success(void 0)
  );
}
function mark_read(client, room_id, event_id) {
  return post_unit(
    client,
    "/_matrix/client/v3/rooms/" + encode(room_id) + "/receipt/m.read/" + encode(
      event_id
    ),
    object2(toList([]))
  );
}
function profile(client, user_id) {
  let decoder4 = optional_field(
    "displayname",
    new None(),
    optional(string2),
    (display_name) => {
      return optional_field(
        "avatar_url",
        new None(),
        optional(string2),
        (avatar) => {
          return success(new Profile(display_name, avatar));
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/profile/" + encode(user_id),
    toList([]),
    new None(),
    decoder4
  );
}
function set_display_name(client, name) {
  let path = "/_matrix/client/v3/profile/" + encode(client.user_id) + "/displayname";
  let body = object2(toList([["displayname", string3(name)]]));
  return expect(
    client,
    new Put(),
    path,
    toList([]),
    new Some(body),
    success(void 0)
  );
}
function set_avatar_url(client, mxc_uri) {
  let path = "/_matrix/client/v3/profile/" + encode(client.user_id) + "/avatar_url";
  let body = object2(toList([["avatar_url", string3(mxc_uri)]]));
  return expect(
    client,
    new Put(),
    path,
    toList([]),
    new Some(body),
    success(void 0)
  );
}
function upload2(client, content_type, filename, data2) {
  return map_try(
    upload(
      client,
      "/_matrix/media/v3/upload",
      toList([["filename", filename]]),
      content_type,
      data2
    ),
    (body) => {
      let _pipe = run(
        body,
        at(toList(["content_uri"]), string2)
      );
      return replace_error(
        _pipe,
        new Unexpected("Upload returned no content_uri")
      );
    }
  );
}
function parse_mxc(uri) {
  if (uri.startsWith("mxc://")) {
    let rest = uri.slice(6);
    let $ = split_once(rest, "/");
    if ($ instanceof Ok) {
      return $;
    } else {
      return new Error2(void 0);
    }
  } else {
    return new Error2(void 0);
  }
}
function download2(client, mxc_uri) {
  let $ = parse_mxc(mxc_uri);
  if ($ instanceof Ok) {
    let server = $[0][0];
    let media_id = $[0][1];
    return download(
      client,
      "/_matrix/client/v1/media/download/" + encode(server) + "/" + encode(
        media_id
      )
    );
  } else {
    return resolve(
      new Error2(new Unexpected("Not an mxc:// URI: " + mxc_uri))
    );
  }
}
function send_media(client, room_id, msgtype, body, url, info) {
  return send_message(
    client,
    room_id,
    toList([
      ["msgtype", string3(msgtype)],
      ["body", string3(body)],
      ["url", string3(url)],
      ["info", object2(info)]
    ])
  );
}
function send_file(client, room_id, filename, content_type, data2) {
  return try_await(
    upload2(client, content_type, filename, data2),
    (mxc) => {
      return send_media(
        client,
        room_id,
        "m.file",
        filename,
        mxc,
        toList([
          ["mimetype", string3(content_type)],
          ["size", int3(bit_array_byte_size(data2))]
        ])
      );
    }
  );
}
function send_image(client, room_id, filename, content_type, width, height, data2) {
  return try_await(
    upload2(client, content_type, filename, data2),
    (mxc) => {
      return send_media(
        client,
        room_id,
        "m.image",
        filename,
        mxc,
        toList([
          ["mimetype", string3(content_type)],
          ["size", int3(bit_array_byte_size(data2))],
          ["w", int3(width)],
          ["h", int3(height)]
        ])
      );
    }
  );
}
function set_room_name(client, room_id, name) {
  return send_state(
    client,
    room_id,
    "m.room.name",
    "",
    object2(toList([["name", string3(name)]]))
  );
}
function set_room_topic(client, room_id, topic) {
  return send_state(
    client,
    room_id,
    "m.room.topic",
    "",
    object2(toList([["topic", string3(topic)]]))
  );
}
function set_room_avatar(client, room_id, mxc_uri) {
  return send_state(
    client,
    room_id,
    "m.room.avatar",
    "",
    object2(toList([["url", string3(mxc_uri)]]))
  );
}
function membership_action(client, room_id, action, user_id, reason) {
  let fields = prepend(
    ["user_id", string3(user_id)],
    (() => {
      if (reason instanceof Some) {
        let reason$1 = reason[0];
        return toList([["reason", string3(reason$1)]]);
      } else {
        return toList([]);
      }
    })()
  );
  return post_unit(
    client,
    "/_matrix/client/v3/rooms/" + encode(room_id) + "/" + action,
    object2(fields)
  );
}
function kick(client, room_id, user_id, reason) {
  return membership_action(client, room_id, "kick", user_id, reason);
}
function ban(client, room_id, user_id, reason) {
  return membership_action(client, room_id, "ban", user_id, reason);
}
function unban(client, room_id, user_id) {
  return membership_action(client, room_id, "unban", user_id, new None());
}
function send_reaction(client, room_id, target_event_id, key) {
  return send_event(
    client,
    room_id,
    "m.reaction",
    object2(
      toList([
        [
          "m.relates_to",
          object2(
            toList([
              ["rel_type", string3("m.annotation")],
              ["event_id", string3(target_event_id)],
              ["key", string3(key)]
            ])
          )
        ]
      ])
    )
  );
}
function send_reply(client, room_id, target_event_id, body) {
  return send_message(
    client,
    room_id,
    toList([
      ["msgtype", string3("m.text")],
      ["body", string3(body)],
      [
        "m.relates_to",
        object2(
          toList([
            [
              "m.in_reply_to",
              object2(
                toList([["event_id", string3(target_event_id)]])
              )
            ]
          ])
        )
      ]
    ])
  );
}
function edit_text(client, room_id, target_event_id, new_body) {
  let new_content = object2(
    toList([
      ["msgtype", string3("m.text")],
      ["body", string3(new_body)]
    ])
  );
  return send_message(
    client,
    room_id,
    toList([
      ["msgtype", string3("m.text")],
      ["body", string3("* " + new_body)],
      ["m.new_content", new_content],
      [
        "m.relates_to",
        object2(
          toList([
            ["rel_type", string3("m.replace")],
            ["event_id", string3(target_event_id)]
          ])
        )
      ]
    ])
  );
}
function relations(client, room_id, event_id, rel_type, from2, limit) {
  let _block;
  if (rel_type instanceof Some) {
    let rel = rel_type[0];
    _block = "/" + encode(rel);
  } else {
    _block = "";
  }
  let suffix = _block;
  let query = prepend(
    ["limit", to_string(limit)],
    (() => {
      if (from2 instanceof Some) {
        let token2 = from2[0];
        return toList([["from", token2]]);
      } else {
        return toList([]);
      }
    })()
  );
  let decoder4 = field(
    "chunk",
    list2(decoder()),
    (events) => {
      return optional_field(
        "next_batch",
        new None(),
        optional(string2),
        (next) => {
          return optional_field(
            "prev_batch",
            new None(),
            optional(string2),
            (prev) => {
              return success(new Relations(events, next, prev));
            }
          );
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v1/rooms/" + encode(room_id) + "/relations/" + encode(
      event_id
    ) + suffix,
    query,
    new None(),
    decoder4
  );
}
function context(client, room_id, event_id, limit) {
  let decoder4 = optional_field(
    "event",
    new None(),
    optional(decoder()),
    (event2) => {
      return optional_field(
        "events_before",
        toList([]),
        list2(decoder()),
        (before) => {
          return optional_field(
            "events_after",
            toList([]),
            list2(decoder()),
            (after) => {
              return optional_field(
                "state",
                toList([]),
                list2(decoder()),
                (state2) => {
                  return optional_field(
                    "start",
                    new None(),
                    optional(string2),
                    (start) => {
                      return optional_field(
                        "end",
                        new None(),
                        optional(string2),
                        (end) => {
                          return success(
                            new Context(event2, before, after, state2, start, end)
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/rooms/" + encode(room_id) + "/context/" + encode(
      event_id
    ),
    toList([["limit", to_string(limit)]]),
    new None(),
    decoder4
  );
}
function account_data(client, event_type) {
  return request(
    client,
    new Get(),
    "/_matrix/client/v3/user/" + encode(client.user_id) + "/account_data/" + encode(
      event_type
    ),
    toList([]),
    new None()
  );
}
function set_account_data(client, event_type, content) {
  return expect(
    client,
    new Put(),
    "/_matrix/client/v3/user/" + encode(client.user_id) + "/account_data/" + encode(
      event_type
    ),
    toList([]),
    new Some(content),
    success(void 0)
  );
}
function room_account_data(client, room_id, event_type) {
  return request(
    client,
    new Get(),
    "/_matrix/client/v3/user/" + encode(client.user_id) + "/rooms/" + encode(
      room_id
    ) + "/account_data/" + encode(event_type),
    toList([]),
    new None()
  );
}
function set_room_account_data(client, room_id, event_type, content) {
  return expect(
    client,
    new Put(),
    "/_matrix/client/v3/user/" + encode(client.user_id) + "/rooms/" + encode(
      room_id
    ) + "/account_data/" + encode(event_type),
    toList([]),
    new Some(content),
    success(void 0)
  );
}
function hierarchy(client, space_id, from2, limit) {
  let query = prepend(
    ["limit", to_string(limit)],
    (() => {
      if (from2 instanceof Some) {
        let token2 = from2[0];
        return toList([["from", token2]]);
      } else {
        return toList([]);
      }
    })()
  );
  let room_decoder = field(
    "room_id",
    string2,
    (room_id) => {
      return optional_field(
        "name",
        new None(),
        optional(string2),
        (name) => {
          return optional_field(
            "topic",
            new None(),
            optional(string2),
            (topic) => {
              return optional_field(
                "canonical_alias",
                new None(),
                optional(string2),
                (alias) => {
                  return optional_field(
                    "num_joined_members",
                    0,
                    int2,
                    (members) => {
                      return optional_field(
                        "room_type",
                        new None(),
                        optional(string2),
                        (room_type) => {
                          return success(
                            new HierarchyRoom(
                              room_id,
                              name,
                              topic,
                              alias,
                              members,
                              room_type
                            )
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
  let decoder4 = field(
    "rooms",
    list2(room_decoder),
    (rooms) => {
      return optional_field(
        "next_batch",
        new None(),
        optional(string2),
        (next) => {
          return success(new Hierarchy(rooms, next));
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v1/rooms/" + encode(space_id) + "/hierarchy",
    query,
    new None(),
    decoder4
  );
}
function resolve_alias(client, alias) {
  let decoder4 = field(
    "room_id",
    string2,
    (room_id) => {
      return optional_field(
        "servers",
        toList([]),
        list2(string2),
        (servers) => {
          return success([room_id, servers]);
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/directory/room/" + encode(alias),
    toList([]),
    new None(),
    decoder4
  );
}
function knock(client, room_id_or_alias, reason) {
  let _block;
  if (reason instanceof Some) {
    let reason$1 = reason[0];
    _block = object2(toList([["reason", string3(reason$1)]]));
  } else {
    _block = object2(toList([]));
  }
  let body = _block;
  return expect(
    client,
    new Post(),
    "/_matrix/client/v3/knock/" + encode(room_id_or_alias),
    toList([]),
    new Some(body),
    at(toList(["room_id"]), string2)
  );
}
function forget(client, room_id) {
  return post_unit(
    client,
    "/_matrix/client/v3/rooms/" + encode(room_id) + "/forget",
    object2(toList([]))
  );
}
function login_flows(homeserver) {
  return expect(
    anonymous(homeserver),
    new Get(),
    "/_matrix/client/v3/login",
    toList([]),
    new None(),
    at(
      toList(["flows"]),
      list2(at(toList(["type"]), string2))
    )
  );
}
function map_field(result, field2) {
  return map_try(
    result,
    (value) => {
      let _pipe = run(
        value,
        at(toList([field2]), dynamic)
      );
      return replace_error(
        _pipe,
        new Unexpected("missing field: " + field2)
      );
    }
  );
}
function capabilities(client) {
  let _pipe = request(
    client,
    new Get(),
    "/_matrix/client/v3/capabilities",
    toList([]),
    new None()
  );
  return map_field(_pipe, "capabilities");
}
function media_config(client) {
  return request(
    client,
    new Get(),
    "/_matrix/client/v1/media/config",
    toList([]),
    new None()
  );
}
function devices(client) {
  let device_decoder = field(
    "device_id",
    string2,
    (device_id) => {
      return optional_field(
        "display_name",
        new None(),
        optional(string2),
        (display_name) => {
          return optional_field(
            "last_seen_ip",
            new None(),
            optional(string2),
            (ip) => {
              return optional_field(
                "last_seen_ts",
                new None(),
                optional(int2),
                (ts) => {
                  return success(
                    new Device(device_id, display_name, ip, ts)
                  );
                }
              );
            }
          );
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/devices",
    toList([]),
    new None(),
    at(toList(["devices"]), list2(device_decoder))
  );
}
function delete_devices(client, device_ids, auth) {
  let fields = prepend(
    ["devices", array2(device_ids, string3)],
    (() => {
      if (auth instanceof Some) {
        let auth$1 = auth[0];
        return toList([["auth", auth$1]]);
      } else {
        return toList([]);
      }
    })()
  );
  return post_unit(
    client,
    "/_matrix/client/v3/delete_devices",
    object2(fields)
  );
}
function push_rules(client) {
  return request(
    client,
    new Get(),
    "/_matrix/client/v3/pushrules/",
    toList([]),
    new None()
  );
}
function set_pusher(client, pusher) {
  return post_unit(client, "/_matrix/client/v3/pushers/set", pusher);
}
function search_decoder() {
  let context_decoder = optional_field(
    "events_before",
    toList([]),
    list2(decoder()),
    (before) => {
      return optional_field(
        "events_after",
        toList([]),
        list2(decoder()),
        (after) => {
          return success([before, after]);
        }
      );
    }
  );
  let result_decoder = optional_field(
    "rank",
    0,
    float2,
    (rank) => {
      return field(
        "result",
        decoder(),
        (ev) => {
          return optional_field(
            "context",
            [toList([]), toList([])],
            context_decoder,
            (ctx) => {
              let before = ctx[0];
              let after = ctx[1];
              return success(new SearchResult(rank, ev, before, after));
            }
          );
        }
      );
    }
  );
  let room_events = optional_field(
    "count",
    0,
    int2,
    (count) => {
      return optional_field(
        "results",
        toList([]),
        list2(result_decoder),
        (results) => {
          return optional_field(
            "highlights",
            toList([]),
            list2(string2),
            (highlights) => {
              return optional_field(
                "next_batch",
                new None(),
                optional(string2),
                (next) => {
                  return success(
                    new Search(count, results, highlights, next)
                  );
                }
              );
            }
          );
        }
      );
    }
  );
  return at(toList(["search_categories", "room_events"]), room_events);
}
function search(client, term, order_by, context2, from2) {
  let _block;
  if (from2 instanceof Some) {
    let token2 = from2[0];
    _block = toList([["next_batch", token2]]);
  } else {
    _block = toList([]);
  }
  let query = _block;
  let room_events = object2(
    toList([
      ["search_term", string3(term)],
      ["keys", array2(toList(["content.body"]), string3)],
      ["order_by", string3(order_by)],
      [
        "event_context",
        object2(
          toList([
            ["before_limit", int3(context2)],
            ["after_limit", int3(context2)]
          ])
        )
      ]
    ])
  );
  let body = object2(
    toList([
      [
        "search_categories",
        object2(toList([["room_events", room_events]]))
      ]
    ])
  );
  return expect(
    client,
    new Post(),
    "/_matrix/client/v3/search",
    query,
    new Some(body),
    search_decoder()
  );
}

// build/dev/javascript/matrix/matrix/sync.mjs
var sync_exports = {};
__export(sync_exports, {
  Continue: () => Continue,
  JoinedRoom: () => JoinedRoom,
  JoinedRoom$JoinedRoom: () => JoinedRoom$JoinedRoom,
  JoinedRoom$JoinedRoom$0: () => JoinedRoom$JoinedRoom$0,
  JoinedRoom$JoinedRoom$1: () => JoinedRoom$JoinedRoom$1,
  JoinedRoom$JoinedRoom$2: () => JoinedRoom$JoinedRoom$2,
  JoinedRoom$JoinedRoom$3: () => JoinedRoom$JoinedRoom$3,
  JoinedRoom$JoinedRoom$4: () => JoinedRoom$JoinedRoom$4,
  JoinedRoom$JoinedRoom$5: () => JoinedRoom$JoinedRoom$5,
  JoinedRoom$JoinedRoom$account_data: () => JoinedRoom$JoinedRoom$account_data,
  JoinedRoom$JoinedRoom$ephemeral: () => JoinedRoom$JoinedRoom$ephemeral,
  JoinedRoom$JoinedRoom$highlight_count: () => JoinedRoom$JoinedRoom$highlight_count,
  JoinedRoom$JoinedRoom$notification_count: () => JoinedRoom$JoinedRoom$notification_count,
  JoinedRoom$JoinedRoom$state: () => JoinedRoom$JoinedRoom$state,
  JoinedRoom$JoinedRoom$timeline: () => JoinedRoom$JoinedRoom$timeline,
  JoinedRoom$isJoinedRoom: () => JoinedRoom$isJoinedRoom,
  Next$Continue: () => Next$Continue,
  Next$Stop: () => Next$Stop,
  Next$isContinue: () => Next$isContinue,
  Next$isStop: () => Next$isStop,
  Stop: () => Stop,
  Sync: () => Sync,
  Sync$Sync: () => Sync$Sync,
  Sync$Sync$0: () => Sync$Sync$0,
  Sync$Sync$1: () => Sync$Sync$1,
  Sync$Sync$2: () => Sync$Sync$2,
  Sync$Sync$3: () => Sync$Sync$3,
  Sync$Sync$4: () => Sync$Sync$4,
  Sync$Sync$5: () => Sync$Sync$5,
  Sync$Sync$6: () => Sync$Sync$6,
  Sync$Sync$account_data: () => Sync$Sync$account_data,
  Sync$Sync$invited: () => Sync$Sync$invited,
  Sync$Sync$joined: () => Sync$Sync$joined,
  Sync$Sync$left: () => Sync$Sync$left,
  Sync$Sync$next_batch: () => Sync$Sync$next_batch,
  Sync$Sync$presence: () => Sync$Sync$presence,
  Sync$Sync$to_device: () => Sync$Sync$to_device,
  Sync$isSync: () => Sync$isSync,
  Timeline: () => Timeline,
  Timeline$Timeline: () => Timeline$Timeline,
  Timeline$Timeline$0: () => Timeline$Timeline$0,
  Timeline$Timeline$1: () => Timeline$Timeline$1,
  Timeline$Timeline$2: () => Timeline$Timeline$2,
  Timeline$Timeline$events: () => Timeline$Timeline$events,
  Timeline$Timeline$limited: () => Timeline$Timeline$limited,
  Timeline$Timeline$prev_batch: () => Timeline$Timeline$prev_batch,
  Timeline$isTimeline: () => Timeline$isTimeline,
  decoder: () => decoder2,
  once: () => once,
  stream: () => stream
});
var Sync = class extends CustomType {
  constructor(next_batch, joined, invited, left, account_data2, presence, to_device) {
    super();
    this.next_batch = next_batch;
    this.joined = joined;
    this.invited = invited;
    this.left = left;
    this.account_data = account_data2;
    this.presence = presence;
    this.to_device = to_device;
  }
};
var Sync$Sync = (next_batch, joined, invited, left, account_data2, presence, to_device) => new Sync(next_batch, joined, invited, left, account_data2, presence, to_device);
var Sync$isSync = (value) => value instanceof Sync;
var Sync$Sync$next_batch = (value) => value.next_batch;
var Sync$Sync$0 = (value) => value.next_batch;
var Sync$Sync$joined = (value) => value.joined;
var Sync$Sync$1 = (value) => value.joined;
var Sync$Sync$invited = (value) => value.invited;
var Sync$Sync$2 = (value) => value.invited;
var Sync$Sync$left = (value) => value.left;
var Sync$Sync$3 = (value) => value.left;
var Sync$Sync$account_data = (value) => value.account_data;
var Sync$Sync$4 = (value) => value.account_data;
var Sync$Sync$presence = (value) => value.presence;
var Sync$Sync$5 = (value) => value.presence;
var Sync$Sync$to_device = (value) => value.to_device;
var Sync$Sync$6 = (value) => value.to_device;
var JoinedRoom = class extends CustomType {
  constructor(state2, timeline2, ephemeral, account_data2, notification_count, highlight_count) {
    super();
    this.state = state2;
    this.timeline = timeline2;
    this.ephemeral = ephemeral;
    this.account_data = account_data2;
    this.notification_count = notification_count;
    this.highlight_count = highlight_count;
  }
};
var JoinedRoom$JoinedRoom = (state2, timeline2, ephemeral, account_data2, notification_count, highlight_count) => new JoinedRoom(
  state2,
  timeline2,
  ephemeral,
  account_data2,
  notification_count,
  highlight_count
);
var JoinedRoom$isJoinedRoom = (value) => value instanceof JoinedRoom;
var JoinedRoom$JoinedRoom$state = (value) => value.state;
var JoinedRoom$JoinedRoom$0 = (value) => value.state;
var JoinedRoom$JoinedRoom$timeline = (value) => value.timeline;
var JoinedRoom$JoinedRoom$1 = (value) => value.timeline;
var JoinedRoom$JoinedRoom$ephemeral = (value) => value.ephemeral;
var JoinedRoom$JoinedRoom$2 = (value) => value.ephemeral;
var JoinedRoom$JoinedRoom$account_data = (value) => value.account_data;
var JoinedRoom$JoinedRoom$3 = (value) => value.account_data;
var JoinedRoom$JoinedRoom$notification_count = (value) => value.notification_count;
var JoinedRoom$JoinedRoom$4 = (value) => value.notification_count;
var JoinedRoom$JoinedRoom$highlight_count = (value) => value.highlight_count;
var JoinedRoom$JoinedRoom$5 = (value) => value.highlight_count;
var Timeline = class extends CustomType {
  constructor(events, limited, prev_batch) {
    super();
    this.events = events;
    this.limited = limited;
    this.prev_batch = prev_batch;
  }
};
var Timeline$Timeline = (events, limited, prev_batch) => new Timeline(events, limited, prev_batch);
var Timeline$isTimeline = (value) => value instanceof Timeline;
var Timeline$Timeline$events = (value) => value.events;
var Timeline$Timeline$0 = (value) => value.events;
var Timeline$Timeline$limited = (value) => value.limited;
var Timeline$Timeline$1 = (value) => value.limited;
var Timeline$Timeline$prev_batch = (value) => value.prev_batch;
var Timeline$Timeline$2 = (value) => value.prev_batch;
var Continue = class extends CustomType {
};
var Next$Continue = () => new Continue();
var Next$isContinue = (value) => value instanceof Continue;
var Stop = class extends CustomType {
};
var Next$Stop = () => new Stop();
var Next$isStop = (value) => value instanceof Stop;
function events_decoder() {
  return optional_field(
    "events",
    toList([]),
    list2(decoder()),
    (events) => {
      return success(events);
    }
  );
}
function counts_decoder() {
  return optional_field(
    "notification_count",
    0,
    int2,
    (notifications) => {
      return optional_field(
        "highlight_count",
        0,
        int2,
        (highlights) => {
          return success([notifications, highlights]);
        }
      );
    }
  );
}
function timeline_decoder() {
  return optional_field(
    "events",
    toList([]),
    list2(decoder()),
    (events) => {
      return optional_field(
        "limited",
        false,
        bool,
        (limited) => {
          return optional_field(
            "prev_batch",
            new None(),
            optional(string2),
            (prev_batch) => {
              return success(new Timeline(events, limited, prev_batch));
            }
          );
        }
      );
    }
  );
}
function joined_room_decoder() {
  return optional_field(
    "state",
    toList([]),
    events_decoder(),
    (state2) => {
      return optional_field(
        "timeline",
        new Timeline(toList([]), false, new None()),
        timeline_decoder(),
        (timeline2) => {
          return optional_field(
            "ephemeral",
            toList([]),
            events_decoder(),
            (ephemeral) => {
              return optional_field(
                "account_data",
                toList([]),
                events_decoder(),
                (account_data2) => {
                  return optional_field(
                    "unread_notifications",
                    [0, 0],
                    counts_decoder(),
                    (counts) => {
                      let notification_count = counts[0];
                      let highlight_count = counts[1];
                      return success(
                        new JoinedRoom(
                          state2,
                          timeline2,
                          ephemeral,
                          account_data2,
                          notification_count,
                          highlight_count
                        )
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function rooms_decoder() {
  return optional_field(
    "join",
    make(),
    dict2(string2, joined_room_decoder()),
    (joined) => {
      return optional_field(
        "invite",
        make(),
        dict2(
          string2,
          at(toList(["invite_state"]), events_decoder())
        ),
        (invited) => {
          return optional_field(
            "leave",
            make(),
            dict2(string2, success(void 0)),
            (left) => {
              return success([joined, invited, keys(left)]);
            }
          );
        }
      );
    }
  );
}
function decoder2() {
  let empty_rooms = [make(), make(), toList([])];
  return field(
    "next_batch",
    string2,
    (next_batch) => {
      return optional_field(
        "rooms",
        empty_rooms,
        rooms_decoder(),
        (rooms) => {
          return optional_field(
            "account_data",
            toList([]),
            events_decoder(),
            (account_data2) => {
              return optional_field(
                "presence",
                toList([]),
                events_decoder(),
                (presence) => {
                  return optional_field(
                    "to_device",
                    toList([]),
                    events_decoder(),
                    (to_device) => {
                      let joined = rooms[0];
                      let invited = rooms[1];
                      let left = rooms[2];
                      return success(
                        new Sync(
                          next_batch,
                          joined,
                          invited,
                          left,
                          account_data2,
                          presence,
                          to_device
                        )
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function once(client, since, timeout_ms) {
  let query = prepend(
    ["timeout", to_string(timeout_ms)],
    (() => {
      if (since instanceof Some) {
        let token2 = since[0];
        return toList([["since", token2]]);
      } else {
        return toList([]);
      }
    })()
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/sync",
    query,
    new None(),
    decoder2()
  );
}
function backoff(failures) {
  return min(
    1e3 * bitwise_shift_left(1, min(failures, 5)),
    3e4
  );
}
function loop(client, since, handler, failures) {
  return then_await(
    once(client, since, 3e4),
    (outcome) => {
      if (outcome instanceof Ok) {
        let sync = outcome[0];
        let $ = handler(sync);
        if ($ instanceof Continue) {
          return loop(client, new Some(sync.next_batch), handler, 0);
        } else {
          return resolve(new Ok(void 0));
        }
      } else {
        let $ = outcome[0];
        if ($ instanceof Network) {
          return then_await(
            wait(backoff(failures)),
            (_) => {
              return loop(client, since, handler, failures + 1);
            }
          );
        } else if ($ instanceof RateLimited) {
          let retry_after_ms = $.retry_after_ms;
          return then_await(
            wait(retry_after_ms),
            (_) => {
              return loop(client, since, handler, failures);
            }
          );
        } else {
          let other = $;
          return resolve(new Error2(other));
        }
      }
    }
  );
}
function stream(client, since, handler) {
  return loop(client, since, handler, 0);
}

// ts/gleam.ts
function toError(value) {
  if (value instanceof Server)
    return new MatrixError("server", value.message, value.status, value.code);
  if (value instanceof RateLimited)
    return new MatrixError(
      "rate_limited",
      "rate limited",
      void 0,
      void 0,
      value.retry_after_ms
    );
  if (value instanceof Network)
    return new MatrixError("network", value.message);
  if (value instanceof Unexpected)
    return new MatrixError("unexpected", value.message);
  return new MatrixError("unexpected", String(value));
}
async function call(promise, convert) {
  const result = await promise;
  if (result instanceof Ok) {
    return convert ? convert(result[0]) : result[0];
  }
  throw toError(result[0]);
}
function opt(option) {
  return option instanceof Some ? option[0] : null;
}
function optionOf(value) {
  return value === null || value === void 0 ? new None() : new Some(value);
}
function arrayOf(list3, convert) {
  const arr = list3.toArray();
  return convert ? arr.map(convert) : arr;
}
function gleamList(values2) {
  return toList(values2);
}
function dictToObject(dict3, convert) {
  const out = {};
  for (const pair of to_list(dict3).toArray()) {
    out[pair[0]] = convert ? convert(pair[1]) : pair[1];
  }
  return out;
}
function bytesOf2(bitArray) {
  return bitArray.rawBuffer.subarray(0, bitArray.byteSize);
}
function bitArrayOf(bytes2) {
  return new BitArray(bytes2);
}
function toGleamJson(value) {
  if (value === null || value === void 0) return null$();
  switch (typeof value) {
    case "string":
      return string3(value);
    case "boolean":
      return bool2(value);
    case "number":
      return Number.isInteger(value) ? int3(value) : float3(value);
  }
  if (Array.isArray(value)) {
    return preprocessed_array(toList(value.map(toGleamJson)));
  }
  return object2(
    toList(Object.entries(value).map(([k, v]) => [k, toGleamJson(v)]))
  );
}

// ts/raw.ts
var raw_exports = {};
__export(raw_exports, {
  crossSigning: () => cross_signing_exports,
  crypto: () => crypto_exports,
  e2ee: () => e2ee_exports,
  keyBackup: () => key_backup_exports,
  megolm: () => megolm_exports,
  olm: () => olm_exports,
  primitives: () => primitives_exports,
  secretStorage: () => secret_storage_exports,
  verification: () => verification_exports
});

// build/dev/javascript/matrix/matrix/crypto.mjs
var crypto_exports = {};
__export(crypto_exports, {
  DecryptedEvent: () => DecryptedEvent,
  DecryptedEvent$DecryptedEvent: () => DecryptedEvent$DecryptedEvent,
  DecryptedEvent$DecryptedEvent$0: () => DecryptedEvent$DecryptedEvent$0,
  DecryptedEvent$DecryptedEvent$1: () => DecryptedEvent$DecryptedEvent$1,
  DecryptedEvent$DecryptedEvent$2: () => DecryptedEvent$DecryptedEvent$2,
  DecryptedEvent$DecryptedEvent$content: () => DecryptedEvent$DecryptedEvent$content,
  DecryptedEvent$DecryptedEvent$event_type: () => DecryptedEvent$DecryptedEvent$event_type,
  DecryptedEvent$DecryptedEvent$room_id: () => DecryptedEvent$DecryptedEvent$room_id,
  DecryptedEvent$isDecryptedEvent: () => DecryptedEvent$isDecryptedEvent,
  DecryptedOlm: () => DecryptedOlm,
  DecryptedOlm$DecryptedOlm: () => DecryptedOlm$DecryptedOlm,
  DecryptedOlm$DecryptedOlm$0: () => DecryptedOlm$DecryptedOlm$0,
  DecryptedOlm$DecryptedOlm$1: () => DecryptedOlm$DecryptedOlm$1,
  DecryptedOlm$DecryptedOlm$2: () => DecryptedOlm$DecryptedOlm$2,
  DecryptedOlm$DecryptedOlm$content: () => DecryptedOlm$DecryptedOlm$content,
  DecryptedOlm$DecryptedOlm$event_type: () => DecryptedOlm$DecryptedOlm$event_type,
  DecryptedOlm$DecryptedOlm$sender_curve25519: () => DecryptedOlm$DecryptedOlm$sender_curve25519,
  DecryptedOlm$isDecryptedOlm: () => DecryptedOlm$isDecryptedOlm,
  Vault: () => Vault,
  Vault$Vault: () => Vault$Vault,
  Vault$Vault$0: () => Vault$Vault$0,
  Vault$Vault$1: () => Vault$Vault$1,
  Vault$Vault$2: () => Vault$Vault$2,
  Vault$Vault$3: () => Vault$Vault$3,
  Vault$Vault$4: () => Vault$Vault$4,
  Vault$Vault$5: () => Vault$Vault$5,
  Vault$Vault$6: () => Vault$Vault$6,
  Vault$Vault$account: () => Vault$Vault$account,
  Vault$Vault$device_id: () => Vault$Vault$device_id,
  Vault$Vault$inbound_group: () => Vault$Vault$inbound_group,
  Vault$Vault$olm_sessions: () => Vault$Vault$olm_sessions,
  Vault$Vault$outbound_group: () => Vault$Vault$outbound_group,
  Vault$Vault$seen: () => Vault$Vault$seen,
  Vault$Vault$user_id: () => Vault$Vault$user_id,
  Vault$isVault: () => Vault$isVault,
  add_inbound_session: () => add_inbound_session,
  decrypt_olm: () => decrypt_olm,
  decrypt_room_event: () => decrypt_room_event,
  device_keys: () => device_keys,
  encrypt_olm: () => encrypt_olm,
  encrypt_room_event: () => encrypt_room_event,
  ensure_room_session: () => ensure_room_session,
  establish_olm: () => establish_olm,
  from_json_string: () => from_json_string,
  has_olm_session: () => has_olm_session,
  identity_keys: () => identity_keys2,
  mark_keys_published: () => mark_keys_published,
  megolm_algorithm: () => megolm_algorithm,
  new$: () => new$2,
  olm_algorithm: () => olm_algorithm,
  one_time_keys: () => one_time_keys,
  room_key: () => room_key,
  sign: () => sign,
  to_json_string: () => to_json_string,
  verify: () => verify
});

// build/dev/javascript/gleam_stdlib/gleam/set.mjs
var Set2 = class extends CustomType {
  constructor(dict3) {
    super();
    this.dict = dict3;
  }
};
var token = void 0;
function new$() {
  return new Set2(make());
}
function insert2(set, member) {
  return new Set2(insert(set.dict, member, token));
}
function contains2(set, member) {
  let _pipe = set.dict;
  let _pipe$1 = get(_pipe, member);
  return is_ok(_pipe$1);
}
function to_list2(set) {
  return keys(set.dict);
}
function from_list2(members) {
  let dict3 = fold2(
    members,
    make(),
    (m, k) => {
      return insert(m, k, token);
    }
  );
  return new Set2(dict3);
}

// build/dev/javascript/matrix/matrix/crypto/megolm.mjs
var megolm_exports = {};
__export(megolm_exports, {
  Inbound: () => Inbound2,
  Inbound$Inbound: () => Inbound$Inbound2,
  Inbound$Inbound$0: () => Inbound$Inbound$02,
  Inbound$Inbound$1: () => Inbound$Inbound$12,
  Inbound$Inbound$2: () => Inbound$Inbound$22,
  Inbound$Inbound$3: () => Inbound$Inbound$3,
  Inbound$Inbound$4: () => Inbound$Inbound$4,
  Inbound$Inbound$current: () => Inbound$Inbound$current,
  Inbound$Inbound$current_counter: () => Inbound$Inbound$current_counter,
  Inbound$Inbound$initial: () => Inbound$Inbound$initial,
  Inbound$Inbound$initial_counter: () => Inbound$Inbound$initial_counter,
  Inbound$Inbound$signing_public: () => Inbound$Inbound$signing_public,
  Inbound$isInbound: () => Inbound$isInbound2,
  Outbound: () => Outbound,
  Outbound$Outbound: () => Outbound$Outbound,
  Outbound$Outbound$0: () => Outbound$Outbound$0,
  Outbound$Outbound$1: () => Outbound$Outbound$1,
  Outbound$Outbound$2: () => Outbound$Outbound$2,
  Outbound$Outbound$counter: () => Outbound$Outbound$counter,
  Outbound$Outbound$ratchet: () => Outbound$Outbound$ratchet,
  Outbound$Outbound$signing: () => Outbound$Outbound$signing,
  Outbound$isOutbound: () => Outbound$isOutbound,
  Ratchet: () => Ratchet,
  Ratchet$Ratchet: () => Ratchet$Ratchet,
  Ratchet$Ratchet$0: () => Ratchet$Ratchet$0,
  Ratchet$Ratchet$1: () => Ratchet$Ratchet$1,
  Ratchet$Ratchet$2: () => Ratchet$Ratchet$2,
  Ratchet$Ratchet$3: () => Ratchet$Ratchet$3,
  Ratchet$Ratchet$r0: () => Ratchet$Ratchet$r0,
  Ratchet$Ratchet$r1: () => Ratchet$Ratchet$r1,
  Ratchet$Ratchet$r2: () => Ratchet$Ratchet$r2,
  Ratchet$Ratchet$r3: () => Ratchet$Ratchet$r3,
  Ratchet$isRatchet: () => Ratchet$isRatchet,
  create_outbound: () => create_outbound2,
  decrypt: () => decrypt2,
  encrypt: () => encrypt2,
  export_inbound: () => export_inbound,
  import_exported: () => import_exported,
  import_inbound: () => import_inbound,
  inbound_first_index: () => inbound_first_index,
  inbound_id: () => inbound_id,
  outbound_id: () => outbound_id,
  outbound_message_index: () => outbound_message_index,
  outbound_session_key: () => outbound_session_key,
  pickle_outbound: () => pickle_outbound,
  unpickle_outbound: () => unpickle_outbound
});

// build/dev/javascript/matrix/matrix/crypto/olm.mjs
var olm_exports = {};
__export(olm_exports, {
  Account: () => Account,
  Account$Account: () => Account$Account,
  Account$Account$0: () => Account$Account$0,
  Account$Account$1: () => Account$Account$1,
  Account$Account$2: () => Account$Account$2,
  Account$Account$3: () => Account$Account$3,
  Account$Account$identity: () => Account$Account$identity,
  Account$Account$next_id: () => Account$Account$next_id,
  Account$Account$one_time_keys: () => Account$Account$one_time_keys,
  Account$Account$signing: () => Account$Account$signing,
  Account$isAccount: () => Account$isAccount,
  Chain: () => Chain,
  Chain$Chain: () => Chain$Chain,
  Chain$Chain$0: () => Chain$Chain$0,
  Chain$Chain$1: () => Chain$Chain$1,
  Chain$Chain$2: () => Chain$Chain$2,
  Chain$Chain$chain_key: () => Chain$Chain$chain_key,
  Chain$Chain$index: () => Chain$Chain$index,
  Chain$Chain$ratchet: () => Chain$Chain$ratchet,
  Chain$isChain: () => Chain$isChain,
  Inbound: () => Inbound,
  Inbound$Inbound: () => Inbound$Inbound,
  Inbound$Inbound$0: () => Inbound$Inbound$0,
  Inbound$Inbound$1: () => Inbound$Inbound$1,
  Inbound$Inbound$2: () => Inbound$Inbound$2,
  Inbound$Inbound$account: () => Inbound$Inbound$account,
  Inbound$Inbound$plaintext: () => Inbound$Inbound$plaintext,
  Inbound$Inbound$session: () => Inbound$Inbound$session,
  Inbound$isInbound: () => Inbound$isInbound,
  KeyPair: () => KeyPair,
  KeyPair$KeyPair: () => KeyPair$KeyPair,
  KeyPair$KeyPair$0: () => KeyPair$KeyPair$0,
  KeyPair$KeyPair$1: () => KeyPair$KeyPair$1,
  KeyPair$KeyPair$private: () => KeyPair$KeyPair$private,
  KeyPair$KeyPair$public: () => KeyPair$KeyPair$public,
  KeyPair$isKeyPair: () => KeyPair$isKeyPair,
  MessageType$NormalMessage: () => MessageType$NormalMessage,
  MessageType$PreKeyMessage: () => MessageType$PreKeyMessage,
  MessageType$isNormalMessage: () => MessageType$isNormalMessage,
  MessageType$isPreKeyMessage: () => MessageType$isPreKeyMessage,
  NormalMessage: () => NormalMessage,
  OneTimeKey: () => OneTimeKey,
  OneTimeKey$OneTimeKey: () => OneTimeKey$OneTimeKey,
  OneTimeKey$OneTimeKey$0: () => OneTimeKey$OneTimeKey$0,
  OneTimeKey$OneTimeKey$1: () => OneTimeKey$OneTimeKey$1,
  OneTimeKey$OneTimeKey$2: () => OneTimeKey$OneTimeKey$2,
  OneTimeKey$OneTimeKey$id: () => OneTimeKey$OneTimeKey$id,
  OneTimeKey$OneTimeKey$key: () => OneTimeKey$OneTimeKey$key,
  OneTimeKey$OneTimeKey$published: () => OneTimeKey$OneTimeKey$published,
  OneTimeKey$isOneTimeKey: () => OneTimeKey$isOneTimeKey,
  PreKey: () => PreKey,
  PreKey$PreKey: () => PreKey$PreKey,
  PreKey$PreKey$0: () => PreKey$PreKey$0,
  PreKey$PreKey$1: () => PreKey$PreKey$1,
  PreKey$PreKey$2: () => PreKey$PreKey$2,
  PreKey$PreKey$base: () => PreKey$PreKey$base,
  PreKey$PreKey$identity: () => PreKey$PreKey$identity,
  PreKey$PreKey$one_time: () => PreKey$PreKey$one_time,
  PreKey$isPreKey: () => PreKey$isPreKey,
  PreKeyMessage: () => PreKeyMessage,
  ReceiverChain: () => ReceiverChain,
  ReceiverChain$ReceiverChain: () => ReceiverChain$ReceiverChain,
  ReceiverChain$ReceiverChain$0: () => ReceiverChain$ReceiverChain$0,
  ReceiverChain$ReceiverChain$1: () => ReceiverChain$ReceiverChain$1,
  ReceiverChain$ReceiverChain$2: () => ReceiverChain$ReceiverChain$2,
  ReceiverChain$ReceiverChain$chain_key: () => ReceiverChain$ReceiverChain$chain_key,
  ReceiverChain$ReceiverChain$index: () => ReceiverChain$ReceiverChain$index,
  ReceiverChain$ReceiverChain$ratchet_key: () => ReceiverChain$ReceiverChain$ratchet_key,
  ReceiverChain$isReceiverChain: () => ReceiverChain$isReceiverChain,
  Session: () => Session,
  Session$Session: () => Session$Session,
  Session$Session$0: () => Session$Session$0,
  Session$Session$1: () => Session$Session$1,
  Session$Session$2: () => Session$Session$2,
  Session$Session$3: () => Session$Session$3,
  Session$Session$4: () => Session$Session$4,
  Session$Session$prekey: () => Session$Session$prekey,
  Session$Session$receiving: () => Session$Session$receiving,
  Session$Session$root_key: () => Session$Session$root_key,
  Session$Session$sending: () => Session$Session$sending,
  Session$Session$skipped: () => Session$Session$skipped,
  Session$isSession: () => Session$isSession,
  SkippedKey: () => SkippedKey,
  SkippedKey$SkippedKey: () => SkippedKey$SkippedKey,
  SkippedKey$SkippedKey$0: () => SkippedKey$SkippedKey$0,
  SkippedKey$SkippedKey$1: () => SkippedKey$SkippedKey$1,
  SkippedKey$SkippedKey$2: () => SkippedKey$SkippedKey$2,
  SkippedKey$SkippedKey$index: () => SkippedKey$SkippedKey$index,
  SkippedKey$SkippedKey$message_key: () => SkippedKey$SkippedKey$message_key,
  SkippedKey$SkippedKey$ratchet_key: () => SkippedKey$SkippedKey$ratchet_key,
  SkippedKey$isSkippedKey: () => SkippedKey$isSkippedKey,
  account_decoder: () => account_decoder,
  account_to_json: () => account_to_json,
  create_account: () => create_account,
  create_inbound: () => create_inbound,
  create_outbound: () => create_outbound,
  decrypt: () => decrypt,
  encrypt: () => encrypt,
  generate_one_time_keys: () => generate_one_time_keys,
  identity_keys: () => identity_keys,
  mark_published: () => mark_published,
  matches_inbound: () => matches_inbound,
  session_decoder: () => session_decoder,
  session_id: () => session_id,
  session_to_json: () => session_to_json,
  unpublished_one_time_keys: () => unpublished_one_time_keys
});

// build/dev/javascript/matrix/matrix/crypto/primitives.mjs
var primitives_exports = {};
__export(primitives_exports, {
  Json$JsonArray: () => Json$JsonArray,
  Json$JsonArray$0: () => Json$JsonArray$0,
  Json$JsonBool: () => Json$JsonBool,
  Json$JsonBool$0: () => Json$JsonBool$0,
  Json$JsonInt: () => Json$JsonInt,
  Json$JsonInt$0: () => Json$JsonInt$0,
  Json$JsonNull: () => Json$JsonNull,
  Json$JsonObject: () => Json$JsonObject,
  Json$JsonObject$0: () => Json$JsonObject$0,
  Json$JsonString: () => Json$JsonString,
  Json$JsonString$0: () => Json$JsonString$0,
  Json$isJsonArray: () => Json$isJsonArray,
  Json$isJsonBool: () => Json$isJsonBool,
  Json$isJsonInt: () => Json$isJsonInt,
  Json$isJsonNull: () => Json$isJsonNull,
  Json$isJsonObject: () => Json$isJsonObject,
  Json$isJsonString: () => Json$isJsonString,
  JsonArray: () => JsonArray,
  JsonBool: () => JsonBool,
  JsonInt: () => JsonInt,
  JsonNull: () => JsonNull,
  JsonObject: () => JsonObject,
  JsonString: () => JsonString,
  aes_cbc_decrypt: () => aesCbcDecrypt,
  aes_cbc_encrypt: () => aesCbcEncrypt,
  aes_ctr: () => aesCtr,
  base58_decode: () => base58Decode,
  base58_encode: () => base58Encode,
  canonical_json: () => canonical_json,
  decode_base64: () => decode_base64,
  ed25519_generate: () => ed25519Generate,
  ed25519_sign: () => ed25519Sign,
  ed25519_verify: () => ed25519Verify,
  encode_base64: () => encode_base64,
  hkdf_sha256: () => hkdfSha256,
  hmac_sha256: () => hmacSha256,
  pbkdf2_sha512: () => pbkdf2Sha512,
  random_bytes: () => randomBytes,
  sha256: () => sha256,
  to_gleam_json: () => to_gleam_json,
  x25519_ecdh: () => x25519Ecdh,
  x25519_generate: () => x25519Generate,
  x25519_public: () => x25519Public,
  zero_salt: () => zero_salt
});

// build/dev/javascript/matrix/crypto_ffi.mjs
import crypto from "node:crypto";
function bytes(bitArray) {
  if (bitArray.bitOffset === 0) {
    return bitArray.rawBuffer.subarray(0, bitArray.byteSize);
  }
  const out = new Uint8Array(bitArray.byteSize);
  for (let i = 0; i < bitArray.byteSize; i++) out[i] = bitArray.byteAt(i);
  return out;
}
function wrap(uint8) {
  return new BitArray(Uint8Array.from(uint8));
}
function sha256(data2) {
  return wrap(crypto.createHash("sha256").update(bytes(data2)).digest());
}
function hmacSha256(key, data2) {
  return wrap(crypto.createHmac("sha256", bytes(key)).update(bytes(data2)).digest());
}
function hkdfSha256(salt, ikm, info, length3) {
  const derived = crypto.hkdfSync("sha256", bytes(ikm), bytes(salt), bytes(info), length3);
  return wrap(new Uint8Array(derived));
}
function aesCbcEncrypt(key, iv, plaintext) {
  const cipher = crypto.createCipheriv("aes-256-cbc", bytes(key), bytes(iv));
  return wrap(Buffer.concat([cipher.update(bytes(plaintext)), cipher.final()]));
}
function aesCbcDecrypt(key, iv, ciphertext) {
  try {
    const decipher = crypto.createDecipheriv("aes-256-cbc", bytes(key), bytes(iv));
    const out = Buffer.concat([decipher.update(bytes(ciphertext)), decipher.final()]);
    return new Ok(wrap(out));
  } catch (_) {
    return new Error2(void 0);
  }
}
function aesCtr(key, iv, data2) {
  const cipher = crypto.createCipheriv("aes-256-ctr", bytes(key), bytes(iv));
  return wrap(Buffer.concat([cipher.update(bytes(data2)), cipher.final()]));
}
function pbkdf2Sha512(passphrase, salt, iterations, length3) {
  const derived = crypto.pbkdf2Sync(
    Buffer.from(passphrase, "utf8"),
    bytes(salt),
    iterations,
    length3,
    "sha512"
  );
  return wrap(derived);
}
var B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58Encode(data2) {
  const input = bytes(data2);
  let value = 0n;
  for (const b of input) value = value * 256n + BigInt(b);
  let out = "";
  while (value > 0n) {
    const rem = value % 58n;
    value = value / 58n;
    out = B58[Number(rem)] + out;
  }
  for (let i = 0; i < input.length && input[i] === 0; i++) out = "1" + out;
  return out;
}
function base58Decode(text) {
  let value = 0n;
  for (const ch of text) {
    const idx = B58.indexOf(ch);
    if (idx < 0) return new Error2(void 0);
    value = value * 58n + BigInt(idx);
  }
  const out = [];
  while (value > 0n) {
    out.unshift(Number(value % 256n));
    value = value / 256n;
  }
  for (let i = 0; i < text.length && text[i] === "1"; i++) out.unshift(0);
  return new Ok(wrap(Uint8Array.from(out)));
}
function randomBytes(n) {
  return wrap(crypto.randomBytes(n));
}
var b64u = (u8) => Buffer.from(u8).toString("base64url");
var fromB64u = (s) => new Uint8Array(Buffer.from(s, "base64url"));
function x25519PublicFrom(raw2) {
  return crypto.createPublicKey({
    key: { kty: "OKP", crv: "X25519", x: b64u(bytes(raw2)) },
    format: "jwk"
  });
}
function x25519PrivateFrom(raw2) {
  return crypto.createPrivateKey({
    key: { kty: "OKP", crv: "X25519", d: b64u(bytes(raw2)), x: "A".repeat(43) },
    format: "jwk"
  });
}
function x25519Generate() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("x25519");
  const d = privateKey.export({ format: "jwk" }).d;
  const x = publicKey.export({ format: "jwk" }).x;
  return [wrap(fromB64u(d)), wrap(fromB64u(x))];
}
function x25519Public(priv) {
  const x = crypto.createPublicKey(x25519PrivateFrom(priv)).export({ format: "jwk" }).x;
  return wrap(fromB64u(x));
}
function x25519Ecdh(priv, pub) {
  const secret = crypto.diffieHellman({
    privateKey: x25519PrivateFrom(priv),
    publicKey: x25519PublicFrom(pub)
  });
  return wrap(secret);
}
function ed25519PublicFrom(raw2) {
  return crypto.createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: b64u(bytes(raw2)) },
    format: "jwk"
  });
}
function ed25519PrivateFrom(raw2, pubRaw) {
  return crypto.createPrivateKey({
    key: { kty: "OKP", crv: "Ed25519", d: b64u(bytes(raw2)), x: b64u(bytes(pubRaw)) },
    format: "jwk"
  });
}
function ed25519Generate() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const d = privateKey.export({ format: "jwk" }).d;
  const x = publicKey.export({ format: "jwk" }).x;
  return [wrap(fromB64u(d)), wrap(fromB64u(x))];
}
function ed25519Sign(priv, pub, message) {
  const sig = crypto.sign(null, bytes(message), ed25519PrivateFrom(priv, pub));
  return wrap(sig);
}
function ed25519Verify(pub, message, signature) {
  try {
    return crypto.verify(null, bytes(message), ed25519PublicFrom(pub), bytes(signature));
  } catch (_) {
    return false;
  }
}

// build/dev/javascript/matrix/matrix/crypto/primitives.mjs
var JsonNull = class extends CustomType {
};
var Json$JsonNull = () => new JsonNull();
var Json$isJsonNull = (value) => value instanceof JsonNull;
var JsonBool = class extends CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
};
var Json$JsonBool = ($0) => new JsonBool($0);
var Json$isJsonBool = (value) => value instanceof JsonBool;
var Json$JsonBool$0 = (value) => value[0];
var JsonInt = class extends CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
};
var Json$JsonInt = ($0) => new JsonInt($0);
var Json$isJsonInt = (value) => value instanceof JsonInt;
var Json$JsonInt$0 = (value) => value[0];
var JsonString = class extends CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
};
var Json$JsonString = ($0) => new JsonString($0);
var Json$isJsonString = (value) => value instanceof JsonString;
var Json$JsonString$0 = (value) => value[0];
var JsonArray = class extends CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
};
var Json$JsonArray = ($0) => new JsonArray($0);
var Json$isJsonArray = (value) => value instanceof JsonArray;
var Json$JsonArray$0 = (value) => value[0];
var JsonObject = class extends CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
};
var Json$JsonObject = ($0) => new JsonObject($0);
var Json$isJsonObject = (value) => value instanceof JsonObject;
var Json$JsonObject$0 = (value) => value[0];
var zero_salt = /* @__PURE__ */ toBitArray([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0
]);
function encode_base64(data2) {
  return base64_encode(data2, false);
}
function decode_base64(text) {
  let _block;
  let $ = string_length(text) % 4;
  if ($ === 2) {
    _block = "==";
  } else if ($ === 3) {
    _block = "=";
  } else {
    _block = "";
  }
  let padding = _block;
  return base64_decode2(text + padding);
}
function two_hex(code) {
  let hex = lowercase(to_base16(code));
  let $ = string_length(hex);
  if ($ === 1) {
    return "0" + hex;
  } else {
    return hex;
  }
}
function escape_codepoint(cp) {
  let $ = utf_codepoint_to_int(cp);
  if ($ === 34) {
    return '\\"';
  } else if ($ === 92) {
    return "\\\\";
  } else if ($ === 8) {
    return "\\b";
  } else if ($ === 9) {
    return "\\t";
  } else if ($ === 10) {
    return "\\n";
  } else if ($ === 12) {
    return "\\f";
  } else if ($ === 13) {
    return "\\r";
  } else {
    let code = $;
    if (code < 32) {
      return "\\u00" + two_hex(code);
    } else {
      return utf_codepoint_list_to_string(toList([cp]));
    }
  }
}
function escape(s) {
  let _pipe = to_utf_codepoints(s);
  let _pipe$1 = map2(_pipe, escape_codepoint);
  return concat2(_pipe$1);
}
function encode_string(s) {
  return '"' + escape(s) + '"';
}
function canonical_json(value) {
  if (value instanceof JsonNull) {
    return "null";
  } else if (value instanceof JsonBool) {
    let $ = value[0];
    if ($) {
      return "true";
    } else {
      return "false";
    }
  } else if (value instanceof JsonInt) {
    let i = value[0];
    return to_string(i);
  } else if (value instanceof JsonString) {
    let s = value[0];
    return encode_string(s);
  } else if (value instanceof JsonArray) {
    let items = value[0];
    return "[" + join(map2(items, canonical_json), ",") + "]";
  } else {
    let entries = value[0];
    let sorted = sort(
      entries,
      (a, b) => {
        return compare(a[0], b[0]);
      }
    );
    let rendered = map2(
      sorted,
      (entry) => {
        return encode_string(entry[0]) + ":" + canonical_json(entry[1]);
      }
    );
    return "{" + join(rendered, ",") + "}";
  }
}
function to_gleam_json(value) {
  if (value instanceof JsonNull) {
    return null$();
  } else if (value instanceof JsonBool) {
    let b = value[0];
    return bool2(b);
  } else if (value instanceof JsonInt) {
    let i = value[0];
    return int3(i);
  } else if (value instanceof JsonString) {
    let s = value[0];
    return string3(s);
  } else if (value instanceof JsonArray) {
    let items = value[0];
    return preprocessed_array(map2(items, to_gleam_json));
  } else {
    let entries = value[0];
    return object2(
      map2(entries, (e) => {
        return [e[0], to_gleam_json(e[1])];
      })
    );
  }
}

// build/dev/javascript/matrix/matrix/crypto/wire.mjs
function varint(value) {
  let $ = value < 128;
  if ($) {
    return toBitArray([value]);
  } else {
    let low = value % 128 + 128;
    return toBitArray([low, varint(globalThis.Math.trunc(value / 128))]);
  }
}
function pow128(n) {
  if (n === 0) {
    return 1;
  } else {
    return 128 * pow128(n - 1);
  }
}
function decode_varint(loop$input, loop$acc, loop$shift) {
  while (true) {
    let input = loop$input;
    let acc = loop$acc;
    let shift = loop$shift;
    if (input.bitSize >= 8) {
      let byte = input.byteAt(0);
      if (byte >= 128) {
        let rest = bitArraySlice(input, 8);
        loop$input = rest;
        loop$acc = acc + (byte - 128) * pow128(shift);
        loop$shift = shift + 1;
      } else {
        let byte2 = input.byteAt(0);
        let rest = bitArraySlice(input, 8);
        return new Ok([acc + byte2 * pow128(shift), rest]);
      }
    } else {
      return new Error2(void 0);
    }
  }
}
function take_varint(input) {
  return decode_varint(input, 0, 0);
}
function int_field(tag, value) {
  return toBitArray([varint(tag), varint(value)]);
}
function bytes_field(tag, value) {
  return toBitArray([varint(tag), varint(bit_array_byte_size(value)), value]);
}
function with_remainder(sliced, source, length3) {
  if (sliced instanceof Ok) {
    let value = sliced[0];
    let total = bit_array_byte_size(source);
    let $ = bit_array_slice(source, length3, total - length3);
    if ($ instanceof Ok) {
      let rest = $[0];
      return new Ok([value, rest]);
    } else {
      return new Error2(void 0);
    }
  } else {
    return new Error2(void 0);
  }
}
function take_bytes(input) {
  let $ = take_varint(input);
  if ($ instanceof Ok) {
    let length3 = $[0][0];
    let rest = $[0][1];
    let _pipe = bit_array_slice(rest, 0, length3);
    return with_remainder(_pipe, rest, length3);
  } else {
    return new Error2(void 0);
  }
}

// build/dev/javascript/matrix/matrix/crypto/olm.mjs
var FILEPATH = "src/matrix/crypto/olm.gleam";
var KeyPair = class extends CustomType {
  constructor(private$, public$) {
    super();
    this.private = private$;
    this.public = public$;
  }
};
var KeyPair$KeyPair = (private$, public$) => new KeyPair(private$, public$);
var KeyPair$isKeyPair = (value) => value instanceof KeyPair;
var KeyPair$KeyPair$private = (value) => value.private;
var KeyPair$KeyPair$0 = (value) => value.private;
var KeyPair$KeyPair$public = (value) => value.public;
var KeyPair$KeyPair$1 = (value) => value.public;
var Account = class extends CustomType {
  constructor(signing, identity3, one_time_keys2, next_id) {
    super();
    this.signing = signing;
    this.identity = identity3;
    this.one_time_keys = one_time_keys2;
    this.next_id = next_id;
  }
};
var Account$Account = (signing, identity3, one_time_keys2, next_id) => new Account(signing, identity3, one_time_keys2, next_id);
var Account$isAccount = (value) => value instanceof Account;
var Account$Account$signing = (value) => value.signing;
var Account$Account$0 = (value) => value.signing;
var Account$Account$identity = (value) => value.identity;
var Account$Account$1 = (value) => value.identity;
var Account$Account$one_time_keys = (value) => value.one_time_keys;
var Account$Account$2 = (value) => value.one_time_keys;
var Account$Account$next_id = (value) => value.next_id;
var Account$Account$3 = (value) => value.next_id;
var OneTimeKey = class extends CustomType {
  constructor(id, key, published) {
    super();
    this.id = id;
    this.key = key;
    this.published = published;
  }
};
var OneTimeKey$OneTimeKey = (id, key, published) => new OneTimeKey(id, key, published);
var OneTimeKey$isOneTimeKey = (value) => value instanceof OneTimeKey;
var OneTimeKey$OneTimeKey$id = (value) => value.id;
var OneTimeKey$OneTimeKey$0 = (value) => value.id;
var OneTimeKey$OneTimeKey$key = (value) => value.key;
var OneTimeKey$OneTimeKey$1 = (value) => value.key;
var OneTimeKey$OneTimeKey$published = (value) => value.published;
var OneTimeKey$OneTimeKey$2 = (value) => value.published;
var Session = class extends CustomType {
  constructor(root_key, sending, receiving, prekey, skipped) {
    super();
    this.root_key = root_key;
    this.sending = sending;
    this.receiving = receiving;
    this.prekey = prekey;
    this.skipped = skipped;
  }
};
var Session$Session = (root_key, sending, receiving, prekey, skipped) => new Session(root_key, sending, receiving, prekey, skipped);
var Session$isSession = (value) => value instanceof Session;
var Session$Session$root_key = (value) => value.root_key;
var Session$Session$0 = (value) => value.root_key;
var Session$Session$sending = (value) => value.sending;
var Session$Session$1 = (value) => value.sending;
var Session$Session$receiving = (value) => value.receiving;
var Session$Session$2 = (value) => value.receiving;
var Session$Session$prekey = (value) => value.prekey;
var Session$Session$3 = (value) => value.prekey;
var Session$Session$skipped = (value) => value.skipped;
var Session$Session$4 = (value) => value.skipped;
var Chain = class extends CustomType {
  constructor(ratchet, chain_key, index4) {
    super();
    this.ratchet = ratchet;
    this.chain_key = chain_key;
    this.index = index4;
  }
};
var Chain$Chain = (ratchet, chain_key, index4) => new Chain(ratchet, chain_key, index4);
var Chain$isChain = (value) => value instanceof Chain;
var Chain$Chain$ratchet = (value) => value.ratchet;
var Chain$Chain$0 = (value) => value.ratchet;
var Chain$Chain$chain_key = (value) => value.chain_key;
var Chain$Chain$1 = (value) => value.chain_key;
var Chain$Chain$index = (value) => value.index;
var Chain$Chain$2 = (value) => value.index;
var ReceiverChain = class extends CustomType {
  constructor(ratchet_key, chain_key, index4) {
    super();
    this.ratchet_key = ratchet_key;
    this.chain_key = chain_key;
    this.index = index4;
  }
};
var ReceiverChain$ReceiverChain = (ratchet_key, chain_key, index4) => new ReceiverChain(ratchet_key, chain_key, index4);
var ReceiverChain$isReceiverChain = (value) => value instanceof ReceiverChain;
var ReceiverChain$ReceiverChain$ratchet_key = (value) => value.ratchet_key;
var ReceiverChain$ReceiverChain$0 = (value) => value.ratchet_key;
var ReceiverChain$ReceiverChain$chain_key = (value) => value.chain_key;
var ReceiverChain$ReceiverChain$1 = (value) => value.chain_key;
var ReceiverChain$ReceiverChain$index = (value) => value.index;
var ReceiverChain$ReceiverChain$2 = (value) => value.index;
var PreKey = class extends CustomType {
  constructor(identity3, base, one_time) {
    super();
    this.identity = identity3;
    this.base = base;
    this.one_time = one_time;
  }
};
var PreKey$PreKey = (identity3, base, one_time) => new PreKey(identity3, base, one_time);
var PreKey$isPreKey = (value) => value instanceof PreKey;
var PreKey$PreKey$identity = (value) => value.identity;
var PreKey$PreKey$0 = (value) => value.identity;
var PreKey$PreKey$base = (value) => value.base;
var PreKey$PreKey$1 = (value) => value.base;
var PreKey$PreKey$one_time = (value) => value.one_time;
var PreKey$PreKey$2 = (value) => value.one_time;
var SkippedKey = class extends CustomType {
  constructor(ratchet_key, index4, message_key) {
    super();
    this.ratchet_key = ratchet_key;
    this.index = index4;
    this.message_key = message_key;
  }
};
var SkippedKey$SkippedKey = (ratchet_key, index4, message_key) => new SkippedKey(ratchet_key, index4, message_key);
var SkippedKey$isSkippedKey = (value) => value instanceof SkippedKey;
var SkippedKey$SkippedKey$ratchet_key = (value) => value.ratchet_key;
var SkippedKey$SkippedKey$0 = (value) => value.ratchet_key;
var SkippedKey$SkippedKey$index = (value) => value.index;
var SkippedKey$SkippedKey$1 = (value) => value.index;
var SkippedKey$SkippedKey$message_key = (value) => value.message_key;
var SkippedKey$SkippedKey$2 = (value) => value.message_key;
var PreKeyMessage = class extends CustomType {
};
var MessageType$PreKeyMessage = () => new PreKeyMessage();
var MessageType$isPreKeyMessage = (value) => value instanceof PreKeyMessage;
var NormalMessage = class extends CustomType {
};
var MessageType$NormalMessage = () => new NormalMessage();
var MessageType$isNormalMessage = (value) => value instanceof NormalMessage;
var Inbound = class extends CustomType {
  constructor(account, session, plaintext) {
    super();
    this.account = account;
    this.session = session;
    this.plaintext = plaintext;
  }
};
var Inbound$Inbound = (account, session, plaintext) => new Inbound(account, session, plaintext);
var Inbound$isInbound = (value) => value instanceof Inbound;
var Inbound$Inbound$account = (value) => value.account;
var Inbound$Inbound$0 = (value) => value.account;
var Inbound$Inbound$session = (value) => value.session;
var Inbound$Inbound$1 = (value) => value.session;
var Inbound$Inbound$plaintext = (value) => value.plaintext;
var Inbound$Inbound$2 = (value) => value.plaintext;
var IntValue = class extends CustomType {
  constructor(tag, value) {
    super();
    this.tag = tag;
    this.value = value;
  }
};
var BytesValue = class extends CustomType {
  constructor(tag, value) {
    super();
    this.tag = tag;
    this.value = value;
  }
};
var root_info = /* @__PURE__ */ toBitArray([stringBits("OLM_ROOT")]);
var cipher_info = /* @__PURE__ */ toBitArray([stringBits("OLM_KEYS")]);
var max_skip = 2e3;
var tag_ciphertext = 34;
var tag_chain_index = 16;
var tag_ratchet_key = 10;
var tag_message = 34;
var tag_identity_key = 26;
var tag_base_key = 18;
var tag_one_time_key = 10;
var ratchet_info = /* @__PURE__ */ toBitArray([stringBits("OLM_RATCHET")]);
function create_account() {
  let $ = ed25519Generate();
  let sign_priv = $[0];
  let sign_pub = $[1];
  let $1 = x25519Generate();
  let id_priv = $1[0];
  let id_pub = $1[1];
  return new Account(
    new KeyPair(sign_priv, sign_pub),
    new KeyPair(id_priv, id_pub),
    toList([]),
    0
  );
}
function identity_keys(account) {
  return [
    encode_base64(account.signing.public),
    encode_base64(account.identity.public)
  ];
}
function generate_one_time_keys(loop$account, loop$count) {
  while (true) {
    let account = loop$account;
    let count = loop$count;
    let n = count;
    if (n <= 0) {
      return account;
    } else {
      let $ = x25519Generate();
      let priv = $[0];
      let pub_key = $[1];
      let key = new OneTimeKey(
        "otk" + to_string(account.next_id),
        new KeyPair(priv, pub_key),
        false
      );
      loop$account = new Account(
        account.signing,
        account.identity,
        prepend(key, account.one_time_keys),
        account.next_id + 1
      );
      loop$count = count - 1;
    }
  }
}
function unpublished_one_time_keys(account) {
  let _pipe = account.one_time_keys;
  let _pipe$1 = filter(_pipe, (otk) => {
    return !otk.published;
  });
  return map2(
    _pipe$1,
    (otk) => {
      return [otk.id, encode_base64(otk.key.public)];
    }
  );
}
function mark_published(account) {
  return new Account(
    account.signing,
    account.identity,
    map2(
      account.one_time_keys,
      (otk) => {
        return new OneTimeKey(otk.id, otk.key, true);
      }
    ),
    account.next_id
  );
}
function take_one_time_key(account, public$) {
  let _pipe = account.one_time_keys;
  let _pipe$1 = find(
    _pipe,
    (otk) => {
      return isEqual(otk.key.public, public$);
    }
  );
  return map4(_pipe$1, (otk) => {
    return otk.key;
  });
}
function drop_one_time_key(account, public$) {
  return new Account(
    account.signing,
    account.identity,
    filter(
      account.one_time_keys,
      (otk) => {
        return !isEqual(otk.key.public, public$);
      }
    ),
    account.next_id
  );
}
function session_id(session) {
  let $ = session.prekey;
  if ($ instanceof Some) {
    let pre = $[0];
    return encode_base64(
      sha256(toBitArray([pre.identity, pre.base, pre.one_time]))
    );
  } else {
    return encode_base64(sha256(session.root_key));
  }
}
function create_outbound(account, their_identity, their_one_time) {
  return try$(
    decode_base64(their_identity),
    (bob_identity) => {
      return try$(
        decode_base64(their_one_time),
        (bob_one_time) => {
          let $ = x25519Generate();
          let base_priv = $[0];
          let base_pub = $[1];
          let $1 = x25519Generate();
          let ratchet_priv = $1[0];
          let ratchet_pub = $1[1];
          let secret = toBitArray([
            x25519Ecdh(account.identity.private, bob_one_time),
            x25519Ecdh(base_priv, bob_identity),
            x25519Ecdh(base_priv, bob_one_time)
          ]);
          let derived = hkdfSha256(zero_salt, secret, root_info, 64);
          let root_key;
          let chain_key;
          if (derived.bitSize >= 256 && derived.bitSize === 512) {
            root_key = bitArraySlice(derived, 0, 256);
            chain_key = bitArraySlice(derived, 256, 512);
          } else {
            throw makeError(
              "let_assert",
              FILEPATH,
              "matrix/crypto/olm",
              225,
              "create_outbound",
              "Pattern match failed, no pattern matched the value.",
              {
                value: derived,
                start: 6700,
                end: 6762,
                pattern_start: 6711,
                pattern_end: 6752
              }
            );
          }
          return new Ok(
            new Session(
              root_key,
              new Some(
                new Chain(new KeyPair(ratchet_priv, ratchet_pub), chain_key, 0)
              ),
              toList([]),
              new Some(
                new PreKey(account.identity.public, base_pub, bob_one_time)
              ),
              toList([])
            )
          );
        }
      );
    }
  );
}
function replace_receiver(chains, updated) {
  return map2(
    chains,
    (chain) => {
      let $ = isEqual(chain.ratchet_key, updated.ratchet_key);
      if ($) {
        return updated;
      } else {
        return chain;
      }
    }
  );
}
function advance_chain(chain_key) {
  return hmacSha256(chain_key, toBitArray([2]));
}
function truncate_mac(mac) {
  let $ = bit_array_slice(mac, 0, 8);
  let eight;
  if ($ instanceof Ok) {
    eight = $[0];
  } else {
    throw makeError(
      "let_assert",
      FILEPATH,
      "matrix/crypto/olm",
      546,
      "truncate_mac",
      "Pattern match failed, no pattern matched the value.",
      {
        value: $,
        start: 17289,
        end: 17338,
        pattern_start: 17300,
        pattern_end: 17309
      }
    );
  }
  return eight;
}
function guard(condition, continue$) {
  if (condition) {
    return continue$();
  } else {
    return new Error2(void 0);
  }
}
function cipher_keys(message_key) {
  let okm = hkdfSha256(zero_salt, message_key, cipher_info, 80);
  let aes_key;
  let hmac_key;
  let iv;
  if (okm.bitSize >= 256 && okm.bitSize >= 512 && okm.bitSize === 640) {
    aes_key = bitArraySlice(okm, 0, 256);
    hmac_key = bitArraySlice(okm, 256, 512);
    iv = bitArraySlice(okm, 512, 640);
  } else {
    throw makeError(
      "let_assert",
      FILEPATH,
      "matrix/crypto/olm",
      541,
      "cipher_keys",
      "Pattern match failed, no pattern matched the value.",
      {
        value: okm,
        start: 17142,
        end: 17211,
        pattern_start: 17153,
        pattern_end: 17205
      }
    );
  }
  return [aes_key, hmac_key, iv];
}
function open(message_key, ciphertext, pre_mac, mac) {
  let $ = cipher_keys(message_key);
  let aes_key = $[0];
  let hmac_key = $[1];
  let iv = $[2];
  return guard(
    isEqual(truncate_mac(hmacSha256(hmac_key, pre_mac)), mac),
    () => {
      return aesCbcDecrypt(aes_key, iv, ciphertext);
    }
  );
}
function chain_message_key(chain_key) {
  return hmacSha256(chain_key, toBitArray([1]));
}
function advance_to(loop$chain_key, loop$from, loop$to, loop$ratchet_key, loop$banked) {
  while (true) {
    let chain_key = loop$chain_key;
    let from2 = loop$from;
    let to = loop$to;
    let ratchet_key = loop$ratchet_key;
    let banked = loop$banked;
    let $ = from2 >= to;
    if ($) {
      return [chain_key, banked];
    } else {
      loop$chain_key = advance_chain(chain_key);
      loop$from = from2 + 1;
      loop$to = to;
      loop$ratchet_key = ratchet_key;
      loop$banked = prepend(
        new SkippedKey(ratchet_key, from2, chain_message_key(chain_key)),
        banked
      );
    }
  }
}
function remove_skipped(skipped, ratchet_key, index4) {
  return filter(
    skipped,
    (s) => {
      return !(isEqual(s.ratchet_key, ratchet_key) && s.index === index4);
    }
  );
}
function find_skipped(session, ratchet_key, index4) {
  let _pipe = session.skipped;
  let _pipe$1 = find(
    _pipe,
    (s) => {
      return isEqual(s.ratchet_key, ratchet_key) && s.index === index4;
    }
  );
  return map4(_pipe$1, (s) => {
    return s.message_key;
  });
}
function decrypt_with_chain(session, chain, target_index, ciphertext, pre_mac, mac) {
  let $ = target_index < chain.index;
  if ($) {
    return try$(
      find_skipped(session, chain.ratchet_key, target_index),
      (skipped) => {
        return try$(
          open(skipped, ciphertext, pre_mac, mac),
          (plaintext) => {
            let session$1 = new Session(
              session.root_key,
              session.sending,
              session.receiving,
              session.prekey,
              remove_skipped(session.skipped, chain.ratchet_key, target_index)
            );
            return new Ok([session$1, plaintext]);
          }
        );
      }
    );
  } else {
    return guard(
      target_index - chain.index <= max_skip,
      () => {
        let $1 = advance_to(
          chain.chain_key,
          chain.index,
          target_index,
          chain.ratchet_key,
          toList([])
        );
        let chain_key = $1[0];
        let skipped = $1[1];
        let message_key = chain_message_key(chain_key);
        return try$(
          open(message_key, ciphertext, pre_mac, mac),
          (plaintext) => {
            let advanced = new ReceiverChain(
              chain.ratchet_key,
              advance_chain(chain_key),
              target_index + 1
            );
            let session$1 = new Session(
              session.root_key,
              session.sending,
              replace_receiver(session.receiving, advanced),
              session.prekey,
              append(skipped, session.skipped)
            );
            return new Ok([session$1, plaintext]);
          }
        );
      }
    );
  }
}
function field_bytes(fields, tag) {
  return find_map(
    fields,
    (field2) => {
      if (field2 instanceof BytesValue) {
        let t = field2.tag;
        if (t === tag) {
          let value = field2.value;
          return new Ok(value);
        } else {
          return new Error2(void 0);
        }
      } else {
        return new Error2(void 0);
      }
    }
  );
}
function field_int(fields, tag) {
  return find_map(
    fields,
    (field2) => {
      if (field2 instanceof IntValue) {
        let t = field2.tag;
        if (t === tag) {
          let value = field2.value;
          return new Ok(value);
        } else {
          return new Error2(void 0);
        }
      } else {
        return new Error2(void 0);
      }
    }
  );
}
function parse_fields(loop$input, loop$acc) {
  while (true) {
    let input = loop$input;
    let acc = loop$acc;
    let $ = take_varint(input);
    if ($ instanceof Ok) {
      let tag = $[0][0];
      let rest = $[0][1];
      let $1 = bitwise_and(tag, 7);
      if ($1 === 0) {
        let $2 = take_varint(rest);
        if ($2 instanceof Ok) {
          let value = $2[0][0];
          let more = $2[0][1];
          loop$input = more;
          loop$acc = prepend(new IntValue(tag, value), acc);
        } else {
          return reverse(acc);
        }
      } else if ($1 === 2) {
        let $2 = take_bytes(rest);
        if ($2 instanceof Ok) {
          let value = $2[0][0];
          let more = $2[0][1];
          loop$input = more;
          loop$acc = prepend(new BytesValue(tag, value), acc);
        } else {
          return reverse(acc);
        }
      } else {
        return reverse(acc);
      }
    } else {
      return reverse(acc);
    }
  }
}
function parse_message(message) {
  let total = bit_array_byte_size(message);
  return guard(
    total >= 9,
    () => {
      return try$(
        bit_array_slice(message, 0, total - 8),
        (pre_mac) => {
          return try$(
            bit_array_slice(message, total - 8, 8),
            (mac) => {
              return guard(
                isEqual(
                  bit_array_slice(message, 0, 1),
                  new Ok(toBitArray([3]))
                ),
                () => {
                  return try$(
                    bit_array_slice(pre_mac, 1, total - 9),
                    (payload) => {
                      let fields = parse_fields(payload, toList([]));
                      return try$(
                        field_bytes(fields, tag_ratchet_key),
                        (ratchet_key) => {
                          return try$(
                            field_int(fields, tag_chain_index),
                            (index4) => {
                              return try$(
                                field_bytes(fields, tag_ciphertext),
                                (ciphertext) => {
                                  return new Ok(
                                    [
                                      ratchet_key,
                                      index4,
                                      ciphertext,
                                      pre_mac,
                                      mac
                                    ]
                                  );
                                }
                              );
                            }
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function parse_prekey(message) {
  let total = bit_array_byte_size(message);
  return guard(
    total >= 1,
    () => {
      return guard(
        isEqual(bit_array_slice(message, 0, 1), new Ok(toBitArray([3]))),
        () => {
          return try$(
            bit_array_slice(message, 1, total - 1),
            (payload) => {
              let fields = parse_fields(payload, toList([]));
              return try$(
                field_bytes(fields, tag_one_time_key),
                (one_time) => {
                  return try$(
                    field_bytes(fields, tag_base_key),
                    (base) => {
                      return try$(
                        field_bytes(fields, tag_identity_key),
                        (identity3) => {
                          return try$(
                            field_bytes(fields, tag_message),
                            (inner) => {
                              return new Ok([one_time, base, identity3, inner]);
                            }
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function create_inbound(account, their_identity, body) {
  return try$(
    decode_base64(their_identity),
    (alice_identity) => {
      return try$(
        decode_base64(body),
        (message) => {
          return try$(
            parse_prekey(message),
            (_use0) => {
              let one_time_pub = _use0[0];
              let base_pub = _use0[1];
              let identity_pub = _use0[2];
              let inner = _use0[3];
              return guard(
                isEqual(identity_pub, alice_identity),
                () => {
                  return try$(
                    take_one_time_key(account, one_time_pub),
                    (bob_one_time) => {
                      let secret = toBitArray([
                        x25519Ecdh(bob_one_time.private, alice_identity),
                        x25519Ecdh(account.identity.private, base_pub),
                        x25519Ecdh(bob_one_time.private, base_pub)
                      ]);
                      let derived = hkdfSha256(
                        zero_salt,
                        secret,
                        root_info,
                        64
                      );
                      let root_key;
                      let chain_key;
                      if (derived.bitSize >= 256 && derived.bitSize === 512) {
                        root_key = bitArraySlice(derived, 0, 256);
                        chain_key = bitArraySlice(derived, 256, 512);
                      } else {
                        throw makeError(
                          "let_assert",
                          FILEPATH,
                          "matrix/crypto/olm",
                          276,
                          "create_inbound",
                          "Pattern match failed, no pattern matched the value.",
                          {
                            value: derived,
                            start: 8397,
                            end: 8459,
                            pattern_start: 8408,
                            pattern_end: 8449
                          }
                        );
                      }
                      return try$(
                        parse_message(inner),
                        (_use02) => {
                          let ratchet_key = _use02[0];
                          let index4 = _use02[1];
                          let ciphertext = _use02[2];
                          let pre_mac = _use02[3];
                          let mac = _use02[4];
                          let receiver = new ReceiverChain(
                            ratchet_key,
                            chain_key,
                            0
                          );
                          let session = new Session(
                            root_key,
                            new None(),
                            toList([receiver]),
                            new None(),
                            toList([])
                          );
                          return try$(
                            decrypt_with_chain(
                              session,
                              receiver,
                              index4,
                              ciphertext,
                              pre_mac,
                              mac
                            ),
                            (_use03) => {
                              let session$1 = _use03[0];
                              let plaintext = _use03[1];
                              return new Ok(
                                new Inbound(
                                  drop_one_time_key(account, one_time_pub),
                                  session$1,
                                  plaintext
                                )
                              );
                            }
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function matches_inbound(session, body) {
  let $ = session.prekey;
  let $1 = decode_base64(body);
  if ($ instanceof Some && $1 instanceof Ok) {
    let pre = $[0];
    let message = $1[0];
    let $2 = parse_prekey(message);
    if ($2 instanceof Ok) {
      let base_pub = $2[0][1];
      let identity_pub = $2[0][2];
      return isEqual(base_pub, pre.base) && isEqual(
        identity_pub,
        pre.identity
      );
    } else {
      return false;
    }
  } else {
    return false;
  }
}
function ensure_sending(session) {
  let $ = session.sending;
  if ($ instanceof Some) {
    let chain = $[0];
    return [session, chain];
  } else {
    let $1 = x25519Generate();
    let ratchet_priv = $1[0];
    let ratchet_pub = $1[1];
    let _block;
    let _pipe = first(session.receiving);
    _block = from_result(_pipe);
    let $2 = _block;
    let latest;
    if ($2 instanceof Some) {
      latest = $2[0];
    } else {
      throw makeError(
        "let_assert",
        FILEPATH,
        "matrix/crypto/olm",
        404,
        "ensure_sending",
        "Pattern match failed, no pattern matched the value.",
        {
          value: $2,
          start: 12697,
          end: 12774,
          pattern_start: 12708,
          pattern_end: 12720
        }
      );
    }
    let dh = x25519Ecdh(ratchet_priv, latest.ratchet_key);
    let derived = hkdfSha256(session.root_key, dh, ratchet_info, 64);
    let root_key;
    let chain_key;
    if (derived.bitSize >= 256 && derived.bitSize === 512) {
      root_key = bitArraySlice(derived, 0, 256);
      chain_key = bitArraySlice(derived, 256, 512);
    } else {
      throw makeError(
        "let_assert",
        FILEPATH,
        "matrix/crypto/olm",
        407,
        "ensure_sending",
        "Pattern match failed, no pattern matched the value.",
        {
          value: derived,
          start: 12918,
          end: 12980,
          pattern_start: 12929,
          pattern_end: 12970
        }
      );
    }
    let chain = new Chain(new KeyPair(ratchet_priv, ratchet_pub), chain_key, 0);
    return [
      new Session(
        root_key,
        new Some(chain),
        session.receiving,
        session.prekey,
        session.skipped
      ),
      chain
    ];
  }
}
function encrypt(session, plaintext) {
  let $ = ensure_sending(session);
  let session$1 = $[0];
  let chain = $[1];
  let message_key = chain_message_key(chain.chain_key);
  let next_chain = new Chain(
    chain.ratchet,
    advance_chain(chain.chain_key),
    chain.index + 1
  );
  let $1 = cipher_keys(message_key);
  let aes_key = $1[0];
  let hmac_key = $1[1];
  let iv = $1[2];
  let ciphertext = aesCbcEncrypt(aes_key, iv, plaintext);
  let payload = toBitArray([
    bytes_field(tag_ratchet_key, chain.ratchet.public),
    int_field(tag_chain_index, chain.index),
    bytes_field(tag_ciphertext, ciphertext)
  ]);
  let pre_mac = toBitArray([3, payload]);
  let mac = truncate_mac(hmacSha256(hmac_key, pre_mac));
  let inner = toBitArray([pre_mac, mac]);
  let session$2 = new Session(
    session$1.root_key,
    new Some(next_chain),
    session$1.receiving,
    session$1.prekey,
    session$1.skipped
  );
  let $2 = session$2.prekey;
  if ($2 instanceof Some) {
    let pre = $2[0];
    let wrapper = toBitArray([
      3,
      bytes_field(tag_one_time_key, pre.one_time),
      bytes_field(tag_base_key, pre.base),
      bytes_field(tag_identity_key, pre.identity),
      bytes_field(tag_message, inner)
    ]);
    return [session$2, new PreKeyMessage(), encode_base64(wrapper)];
  } else {
    return [session$2, new NormalMessage(), encode_base64(inner)];
  }
}
function ratchet_in(session, their_ratchet) {
  return try$(
    to_result(session.sending, void 0),
    (sending) => {
      let dh = x25519Ecdh(sending.ratchet.private, their_ratchet);
      let derived = hkdfSha256(session.root_key, dh, ratchet_info, 64);
      let root_key;
      let chain_key;
      if (derived.bitSize >= 256 && derived.bitSize === 512) {
        root_key = bitArraySlice(derived, 0, 256);
        chain_key = bitArraySlice(derived, 256, 512);
      } else {
        throw makeError(
          "let_assert",
          FILEPATH,
          "matrix/crypto/olm",
          423,
          "ratchet_in",
          "Pattern match failed, no pattern matched the value.",
          {
            value: derived,
            start: 13552,
            end: 13614,
            pattern_start: 13563,
            pattern_end: 13604
          }
        );
      }
      let chain = new ReceiverChain(their_ratchet, chain_key, 0);
      let session$1 = new Session(
        root_key,
        new None(),
        prepend(chain, session.receiving),
        session.prekey,
        session.skipped
      );
      return new Ok([session$1, chain]);
    }
  );
}
function find_receiver(session, ratchet_key) {
  let _pipe = session.receiving;
  let _pipe$1 = find(
    _pipe,
    (chain) => {
      return isEqual(chain.ratchet_key, ratchet_key);
    }
  );
  return from_result(_pipe$1);
}
function decrypt(session, message_type, body) {
  return try$(
    decode_base64(body),
    (raw2) => {
      return try$(
        (() => {
          if (message_type instanceof PreKeyMessage) {
            let _pipe = parse_prekey(raw2);
            return map4(_pipe, (parts) => {
              return parts[3];
            });
          } else {
            return new Ok(raw2);
          }
        })(),
        (inner) => {
          return try$(
            parse_message(inner),
            (_use0) => {
              let ratchet_key = _use0[0];
              let index4 = _use0[1];
              let ciphertext = _use0[2];
              let pre_mac = _use0[3];
              let mac = _use0[4];
              let session$1 = new Session(
                session.root_key,
                session.sending,
                session.receiving,
                new None(),
                session.skipped
              );
              let $ = find_receiver(session$1, ratchet_key);
              if ($ instanceof Some) {
                let chain = $[0];
                return decrypt_with_chain(
                  session$1,
                  chain,
                  index4,
                  ciphertext,
                  pre_mac,
                  mac
                );
              } else {
                return try$(
                  ratchet_in(session$1, ratchet_key),
                  (_use02) => {
                    let session$2 = _use02[0];
                    let chain = _use02[1];
                    return decrypt_with_chain(
                      session$2,
                      chain,
                      index4,
                      ciphertext,
                      pre_mac,
                      mac
                    );
                  }
                );
              }
            }
          );
        }
      );
    }
  );
}
function bits2(data2) {
  return string3(encode_base64(data2));
}
function bits_decoder() {
  return then$(
    string2,
    (text) => {
      let $ = decode_base64(text);
      if ($ instanceof Ok) {
        let data2 = $[0];
        return success(data2);
      } else {
        return failure(toBitArray([]), "base64");
      }
    }
  );
}
function account_to_json(account) {
  return object2(
    toList([
      ["sign_priv", bits2(account.signing.private)],
      ["sign_pub", bits2(account.signing.public)],
      ["id_priv", bits2(account.identity.private)],
      ["id_pub", bits2(account.identity.public)],
      ["next_id", int3(account.next_id)],
      [
        "otks",
        array2(
          account.one_time_keys,
          (otk) => {
            return object2(
              toList([
                ["id", string3(otk.id)],
                ["priv", bits2(otk.key.private)],
                ["pub", bits2(otk.key.public)],
                ["published", bool2(otk.published)]
              ])
            );
          }
        )
      ]
    ])
  );
}
function otk_decoder() {
  return field(
    "id",
    string2,
    (id) => {
      return field(
        "priv",
        bits_decoder(),
        (private$) => {
          return field(
            "pub",
            bits_decoder(),
            (public$) => {
              return field(
                "published",
                bool,
                (published) => {
                  return success(
                    new OneTimeKey(
                      id,
                      new KeyPair(private$, public$),
                      published
                    )
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function account_decoder() {
  return field(
    "sign_priv",
    bits_decoder(),
    (sign_priv) => {
      return field(
        "sign_pub",
        bits_decoder(),
        (sign_pub) => {
          return field(
            "id_priv",
            bits_decoder(),
            (id_priv) => {
              return field(
                "id_pub",
                bits_decoder(),
                (id_pub) => {
                  return field(
                    "next_id",
                    int2,
                    (next_id) => {
                      return field(
                        "otks",
                        list2(otk_decoder()),
                        (one_time_keys2) => {
                          return success(
                            new Account(
                              new KeyPair(sign_priv, sign_pub),
                              new KeyPair(id_priv, id_pub),
                              one_time_keys2,
                              next_id
                            )
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function session_to_json(session) {
  return object2(
    toList([
      ["root", bits2(session.root_key)],
      [
        "sending",
        (() => {
          let $ = session.sending;
          if ($ instanceof Some) {
            let chain = $[0];
            return object2(
              toList([
                ["rk_priv", bits2(chain.ratchet.private)],
                ["rk_pub", bits2(chain.ratchet.public)],
                ["ck", bits2(chain.chain_key)],
                ["i", int3(chain.index)]
              ])
            );
          } else {
            return null$();
          }
        })()
      ],
      [
        "receiving",
        array2(
          session.receiving,
          (chain) => {
            return object2(
              toList([
                ["rk", bits2(chain.ratchet_key)],
                ["ck", bits2(chain.chain_key)],
                ["i", int3(chain.index)]
              ])
            );
          }
        )
      ],
      [
        "prekey",
        (() => {
          let $ = session.prekey;
          if ($ instanceof Some) {
            let pre = $[0];
            return object2(
              toList([
                ["identity", bits2(pre.identity)],
                ["base", bits2(pre.base)],
                ["otk", bits2(pre.one_time)]
              ])
            );
          } else {
            return null$();
          }
        })()
      ],
      [
        "skipped",
        array2(
          session.skipped,
          (s) => {
            return object2(
              toList([
                ["rk", bits2(s.ratchet_key)],
                ["i", int3(s.index)],
                ["mk", bits2(s.message_key)]
              ])
            );
          }
        )
      ]
    ])
  );
}
function skipped_decoder() {
  return field(
    "rk",
    bits_decoder(),
    (ratchet_key) => {
      return field(
        "i",
        int2,
        (index4) => {
          return field(
            "mk",
            bits_decoder(),
            (message_key) => {
              return success(
                new SkippedKey(ratchet_key, index4, message_key)
              );
            }
          );
        }
      );
    }
  );
}
function prekey_decoder() {
  return field(
    "identity",
    bits_decoder(),
    (identity3) => {
      return field(
        "base",
        bits_decoder(),
        (base) => {
          return field(
            "otk",
            bits_decoder(),
            (one_time) => {
              return success(new PreKey(identity3, base, one_time));
            }
          );
        }
      );
    }
  );
}
function receiver_decoder() {
  return field(
    "rk",
    bits_decoder(),
    (ratchet_key) => {
      return field(
        "ck",
        bits_decoder(),
        (chain_key) => {
          return field(
            "i",
            int2,
            (index4) => {
              return success(
                new ReceiverChain(ratchet_key, chain_key, index4)
              );
            }
          );
        }
      );
    }
  );
}
function sending_decoder() {
  return field(
    "rk_priv",
    bits_decoder(),
    (rk_priv) => {
      return field(
        "rk_pub",
        bits_decoder(),
        (rk_pub) => {
          return field(
            "ck",
            bits_decoder(),
            (chain_key) => {
              return field(
                "i",
                int2,
                (index4) => {
                  return success(
                    new Chain(new KeyPair(rk_priv, rk_pub), chain_key, index4)
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function session_decoder() {
  return field(
    "root",
    bits_decoder(),
    (root_key) => {
      return field(
        "sending",
        optional(sending_decoder()),
        (sending) => {
          return field(
            "receiving",
            list2(receiver_decoder()),
            (receiving) => {
              return field(
                "prekey",
                optional(prekey_decoder()),
                (prekey) => {
                  return field(
                    "skipped",
                    list2(skipped_decoder()),
                    (skipped) => {
                      return success(
                        new Session(
                          root_key,
                          sending,
                          receiving,
                          prekey,
                          skipped
                        )
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}

// build/dev/javascript/matrix/matrix/crypto/megolm.mjs
var FILEPATH2 = "src/matrix/crypto/megolm.gleam";
var Ratchet = class extends CustomType {
  constructor(r0, r1, r2, r3) {
    super();
    this.r0 = r0;
    this.r1 = r1;
    this.r2 = r2;
    this.r3 = r3;
  }
};
var Ratchet$Ratchet = (r0, r1, r2, r3) => new Ratchet(r0, r1, r2, r3);
var Ratchet$isRatchet = (value) => value instanceof Ratchet;
var Ratchet$Ratchet$r0 = (value) => value.r0;
var Ratchet$Ratchet$0 = (value) => value.r0;
var Ratchet$Ratchet$r1 = (value) => value.r1;
var Ratchet$Ratchet$1 = (value) => value.r1;
var Ratchet$Ratchet$r2 = (value) => value.r2;
var Ratchet$Ratchet$2 = (value) => value.r2;
var Ratchet$Ratchet$r3 = (value) => value.r3;
var Ratchet$Ratchet$3 = (value) => value.r3;
var Outbound = class extends CustomType {
  constructor(signing, ratchet, counter2) {
    super();
    this.signing = signing;
    this.ratchet = ratchet;
    this.counter = counter2;
  }
};
var Outbound$Outbound = (signing, ratchet, counter2) => new Outbound(signing, ratchet, counter2);
var Outbound$isOutbound = (value) => value instanceof Outbound;
var Outbound$Outbound$signing = (value) => value.signing;
var Outbound$Outbound$0 = (value) => value.signing;
var Outbound$Outbound$ratchet = (value) => value.ratchet;
var Outbound$Outbound$1 = (value) => value.ratchet;
var Outbound$Outbound$counter = (value) => value.counter;
var Outbound$Outbound$2 = (value) => value.counter;
var Inbound2 = class extends CustomType {
  constructor(signing_public, initial, initial_counter, current, current_counter) {
    super();
    this.signing_public = signing_public;
    this.initial = initial;
    this.initial_counter = initial_counter;
    this.current = current;
    this.current_counter = current_counter;
  }
};
var Inbound$Inbound2 = (signing_public, initial, initial_counter, current, current_counter) => new Inbound2(signing_public, initial, initial_counter, current, current_counter);
var Inbound$isInbound2 = (value) => value instanceof Inbound2;
var Inbound$Inbound$signing_public = (value) => value.signing_public;
var Inbound$Inbound$02 = (value) => value.signing_public;
var Inbound$Inbound$initial = (value) => value.initial;
var Inbound$Inbound$12 = (value) => value.initial;
var Inbound$Inbound$initial_counter = (value) => value.initial_counter;
var Inbound$Inbound$22 = (value) => value.initial_counter;
var Inbound$Inbound$current = (value) => value.current;
var Inbound$Inbound$3 = (value) => value.current;
var Inbound$Inbound$current_counter = (value) => value.current_counter;
var Inbound$Inbound$4 = (value) => value.current_counter;
var tag_ciphertext2 = 18;
var tag_message_index = 8;
var keys_info = /* @__PURE__ */ toBitArray([stringBits("MEGOLM_KEYS")]);
var max_advance = 1e6;
function olm_keypair() {
  let $ = ed25519Generate();
  let private$ = $[0];
  let public$ = $[1];
  return new KeyPair(private$, public$);
}
function create_outbound2() {
  let ratchet = new Ratchet(
    randomBytes(32),
    randomBytes(32),
    randomBytes(32),
    randomBytes(32)
  );
  return new Outbound(olm_keypair(), ratchet, 0);
}
function outbound_id(session) {
  return encode_base64(session.signing.public);
}
function outbound_session_key(session) {
  let body = toBitArray([
    2,
    sizedInt(session.counter, 32, true),
    session.ratchet.r0,
    session.ratchet.r1,
    session.ratchet.r2,
    session.ratchet.r3,
    session.signing.public
  ]);
  let signature = ed25519Sign(
    session.signing.private,
    session.signing.public,
    body
  );
  return encode_base64(toBitArray([body, signature]));
}
function outbound_message_index(session) {
  return session.counter;
}
function reseeded(current, source, i, h) {
  let $ = i >= h;
  if ($) {
    return hmacSha256(source, toBitArray([i]));
  } else {
    return current;
  }
}
function part(ratchet, index4) {
  if (index4 === 0) {
    return ratchet.r0;
  } else if (index4 === 1) {
    return ratchet.r1;
  } else if (index4 === 2) {
    return ratchet.r2;
  } else {
    return ratchet.r3;
  }
}
function reseed_level(index4) {
  if (remainderInt(index4, 16777216) === 0) {
    return 0;
  } else if (remainderInt(index4, 65536) === 0) {
    return 1;
  } else if (remainderInt(index4, 256) === 0) {
    return 2;
  } else {
    return 3;
  }
}
function advance(ratchet, counter2) {
  let next = counter2 + 1;
  let h = reseed_level(next);
  let source = part(ratchet, h);
  let advanced = new Ratchet(
    reseeded(ratchet.r0, source, 0, h),
    reseeded(ratchet.r1, source, 1, h),
    reseeded(ratchet.r2, source, 2, h),
    reseeded(ratchet.r3, source, 3, h)
  );
  return [advanced, next];
}
function truncate_mac2(mac) {
  let $ = bit_array_slice(mac, 0, 8);
  let eight;
  if ($ instanceof Ok) {
    eight = $[0];
  } else {
    throw makeError(
      "let_assert",
      FILEPATH2,
      "matrix/crypto/megolm",
      369,
      "truncate_mac",
      "Pattern match failed, no pattern matched the value.",
      {
        value: $,
        start: 11932,
        end: 11981,
        pattern_start: 11943,
        pattern_end: 11952
      }
    );
  }
  return eight;
}
function message_keys(ratchet) {
  let material = toBitArray([ratchet.r0, ratchet.r1, ratchet.r2, ratchet.r3]);
  let okm = hkdfSha256(zero_salt, material, keys_info, 80);
  let aes_key;
  let hmac_key;
  let iv;
  if (okm.bitSize >= 256 && okm.bitSize >= 512 && okm.bitSize === 640) {
    aes_key = bitArraySlice(okm, 0, 256);
    hmac_key = bitArraySlice(okm, 256, 512);
    iv = bitArraySlice(okm, 512, 640);
  } else {
    throw makeError(
      "let_assert",
      FILEPATH2,
      "matrix/crypto/megolm",
      364,
      "message_keys",
      "Pattern match failed, no pattern matched the value.",
      {
        value: okm,
        start: 11785,
        end: 11854,
        pattern_start: 11796,
        pattern_end: 11848
      }
    );
  }
  return [aes_key, hmac_key, iv];
}
function encrypt2(session, plaintext) {
  let $ = message_keys(session.ratchet);
  let aes_key = $[0];
  let hmac_key = $[1];
  let iv = $[2];
  let ciphertext = aesCbcEncrypt(aes_key, iv, plaintext);
  let payload = toBitArray([
    int_field(tag_message_index, session.counter),
    bytes_field(tag_ciphertext2, ciphertext)
  ]);
  let pre_mac = toBitArray([3, payload]);
  let mac = truncate_mac2(hmacSha256(hmac_key, pre_mac));
  let unsigned = toBitArray([pre_mac, mac]);
  let signature = ed25519Sign(
    session.signing.private,
    session.signing.public,
    unsigned
  );
  let message = toBitArray([unsigned, signature]);
  let $1 = advance(session.ratchet, session.counter);
  let ratchet = $1[0];
  let counter2 = $1[1];
  return [
    new Outbound(session.signing, ratchet, counter2),
    encode_base64(message)
  ];
}
function new_inbound(public$, ratchet, counter2) {
  return new Inbound2(public$, ratchet, counter2, ratchet, counter2);
}
function import_inbound(session_key) {
  return try$(
    decode_base64(session_key),
    (raw2) => {
      if (raw2.bitSize >= 8 && raw2.byteAt(0) === 2 && raw2.bitSize >= 40 && raw2.bitSize >= 296 && raw2.bitSize >= 552 && raw2.bitSize >= 808 && raw2.bitSize >= 1064 && raw2.bitSize >= 1320 && raw2.bitSize === 1832) {
        let counter2 = bitArraySliceToInt(raw2, 8, 40, true, false);
        let r0 = bitArraySlice(raw2, 40, 296);
        let r1 = bitArraySlice(raw2, 296, 552);
        let r2 = bitArraySlice(raw2, 552, 808);
        let r3 = bitArraySlice(raw2, 808, 1064);
        let public$ = bitArraySlice(raw2, 1064, 1320);
        let signature = bitArraySlice(raw2, 1320, 1832);
        let body = toBitArray([
          2,
          sizedInt(counter2, 32, true),
          r0,
          r1,
          r2,
          r3,
          public$
        ]);
        let $ = ed25519Verify(public$, body, signature);
        if ($) {
          return new Ok(
            new_inbound(public$, new Ratchet(r0, r1, r2, r3), counter2)
          );
        } else {
          return new Error2(void 0);
        }
      } else {
        return new Error2(void 0);
      }
    }
  );
}
function inbound_id(session) {
  return encode_base64(session.signing_public);
}
function inbound_first_index(session) {
  return session.initial_counter;
}
function export_inbound(session) {
  return encode_base64(
    toBitArray([
      1,
      sizedInt(session.initial_counter, 32, true),
      session.initial.r0,
      session.initial.r1,
      session.initial.r2,
      session.initial.r3,
      session.signing_public
    ])
  );
}
function import_exported(exported) {
  return try$(
    decode_base64(exported),
    (raw2) => {
      if (raw2.bitSize >= 8 && raw2.byteAt(0) === 1 && raw2.bitSize >= 40 && raw2.bitSize >= 296 && raw2.bitSize >= 552 && raw2.bitSize >= 808 && raw2.bitSize >= 1064 && raw2.bitSize === 1320) {
        let counter2 = bitArraySliceToInt(raw2, 8, 40, true, false);
        let r0 = bitArraySlice(raw2, 40, 296);
        let r1 = bitArraySlice(raw2, 296, 552);
        let r2 = bitArraySlice(raw2, 552, 808);
        let r3 = bitArraySlice(raw2, 808, 1064);
        let public$ = bitArraySlice(raw2, 1064, 1320);
        return new Ok(
          new_inbound(public$, new Ratchet(r0, r1, r2, r3), counter2)
        );
      } else {
        return new Error2(void 0);
      }
    }
  );
}
function bool_guard(condition, continue$) {
  if (condition) {
    return continue$();
  } else {
    return new Error2(void 0);
  }
}
function advance_to2(loop$ratchet, loop$from, loop$to) {
  while (true) {
    let ratchet = loop$ratchet;
    let from2 = loop$from;
    let to = loop$to;
    let $ = from2 >= to;
    if ($) {
      return ratchet;
    } else {
      let $1 = advance(ratchet, from2);
      let next = $1[0];
      let counter2 = $1[1];
      loop$ratchet = next;
      loop$from = counter2;
      loop$to = to;
    }
  }
}
function parse_payload(payload) {
  return try$(
    take_varint(payload),
    (_use0) => {
      let tag1 = _use0[0];
      let rest1 = _use0[1];
      return bool_guard(
        tag1 === tag_message_index,
        () => {
          return try$(
            take_varint(rest1),
            (_use02) => {
              let index4 = _use02[0];
              let rest2 = _use02[1];
              return try$(
                take_varint(rest2),
                (_use03) => {
                  let tag2 = _use03[0];
                  let rest3 = _use03[1];
                  return bool_guard(
                    tag2 === tag_ciphertext2,
                    () => {
                      return try$(
                        take_bytes(rest3),
                        (_use04) => {
                          let ciphertext = _use04[0];
                          return new Ok([index4, ciphertext]);
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function decrypt2(session, body) {
  return try$(
    decode_base64(body),
    (message) => {
      let total = bit_array_byte_size(message);
      return bool_guard(
        total >= 73,
        () => {
          return try$(
            bit_array_slice(message, 0, total - 64),
            (unsigned) => {
              return try$(
                bit_array_slice(message, total - 64, 64),
                (signature) => {
                  return bool_guard(
                    ed25519Verify(
                      session.signing_public,
                      unsigned,
                      signature
                    ),
                    () => {
                      let mac_len = bit_array_byte_size(unsigned) - 8;
                      return try$(
                        bit_array_slice(unsigned, 0, mac_len),
                        (pre_mac) => {
                          return try$(
                            bit_array_slice(unsigned, mac_len, 8),
                            (mac) => {
                              return bool_guard(
                                isEqual(
                                  bit_array_slice(pre_mac, 0, 1),
                                  new Ok(toBitArray([3]))
                                ),
                                () => {
                                  return try$(
                                    bit_array_slice(pre_mac, 1, mac_len - 1),
                                    (payload) => {
                                      return try$(
                                        parse_payload(payload),
                                        (_use0) => {
                                          let index4 = _use0[0];
                                          let ciphertext = _use0[1];
                                          return bool_guard(
                                            index4 >= session.initial_counter,
                                            () => {
                                              let from_cache = index4 >= session.current_counter;
                                              let _block;
                                              if (from_cache) {
                                                _block = [
                                                  session.current,
                                                  session.current_counter
                                                ];
                                              } else {
                                                _block = [
                                                  session.initial,
                                                  session.initial_counter
                                                ];
                                              }
                                              let $ = _block;
                                              let base = $[0];
                                              let base_counter = $[1];
                                              return bool_guard(
                                                index4 - base_counter <= max_advance,
                                                () => {
                                                  let ratchet = advance_to2(
                                                    base,
                                                    base_counter,
                                                    index4
                                                  );
                                                  let $1 = message_keys(ratchet);
                                                  let aes_key = $1[0];
                                                  let hmac_key = $1[1];
                                                  let iv = $1[2];
                                                  return bool_guard(
                                                    isEqual(
                                                      truncate_mac2(
                                                        hmacSha256(
                                                          hmac_key,
                                                          pre_mac
                                                        )
                                                      ),
                                                      mac
                                                    ),
                                                    () => {
                                                      return try$(
                                                        aesCbcDecrypt(
                                                          aes_key,
                                                          iv,
                                                          ciphertext
                                                        ),
                                                        (plaintext) => {
                                                          let _block$1;
                                                          if (from_cache) {
                                                            _block$1 = new Inbound2(
                                                              session.signing_public,
                                                              session.initial,
                                                              session.initial_counter,
                                                              ratchet,
                                                              index4
                                                            );
                                                          } else {
                                                            _block$1 = session;
                                                          }
                                                          let session$1 = _block$1;
                                                          return new Ok(
                                                            [
                                                              session$1,
                                                              index4,
                                                              plaintext
                                                            ]
                                                          );
                                                        }
                                                      );
                                                    }
                                                  );
                                                }
                                              );
                                            }
                                          );
                                        }
                                      );
                                    }
                                  );
                                }
                              );
                            }
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function pickle_outbound(session) {
  return encode_base64(
    toBitArray([
      sizedInt(session.counter, 32, true),
      session.ratchet.r0,
      session.ratchet.r1,
      session.ratchet.r2,
      session.ratchet.r3,
      session.signing.private,
      session.signing.public
    ])
  );
}
function unpickle_outbound(pickled) {
  return try$(
    decode_base64(pickled),
    (raw2) => {
      if (raw2.bitSize >= 32 && raw2.bitSize >= 288 && raw2.bitSize >= 544 && raw2.bitSize >= 800 && raw2.bitSize >= 1056 && raw2.bitSize >= 1312 && raw2.bitSize === 1568) {
        let counter2 = bitArraySliceToInt(raw2, 0, 32, true, false);
        let r0 = bitArraySlice(raw2, 32, 288);
        let r1 = bitArraySlice(raw2, 288, 544);
        let r2 = bitArraySlice(raw2, 544, 800);
        let r3 = bitArraySlice(raw2, 800, 1056);
        let private$ = bitArraySlice(raw2, 1056, 1312);
        let public$ = bitArraySlice(raw2, 1312, 1568);
        return new Ok(
          new Outbound(
            new KeyPair(private$, public$),
            new Ratchet(r0, r1, r2, r3),
            counter2
          )
        );
      } else {
        return new Error2(void 0);
      }
    }
  );
}

// build/dev/javascript/matrix/matrix/crypto.mjs
var Vault = class extends CustomType {
  constructor(user_id, device_id, account, olm_sessions, inbound_group, outbound_group, seen) {
    super();
    this.user_id = user_id;
    this.device_id = device_id;
    this.account = account;
    this.olm_sessions = olm_sessions;
    this.inbound_group = inbound_group;
    this.outbound_group = outbound_group;
    this.seen = seen;
  }
};
var Vault$Vault = (user_id, device_id, account, olm_sessions, inbound_group, outbound_group, seen) => new Vault(
  user_id,
  device_id,
  account,
  olm_sessions,
  inbound_group,
  outbound_group,
  seen
);
var Vault$isVault = (value) => value instanceof Vault;
var Vault$Vault$user_id = (value) => value.user_id;
var Vault$Vault$0 = (value) => value.user_id;
var Vault$Vault$device_id = (value) => value.device_id;
var Vault$Vault$1 = (value) => value.device_id;
var Vault$Vault$account = (value) => value.account;
var Vault$Vault$2 = (value) => value.account;
var Vault$Vault$olm_sessions = (value) => value.olm_sessions;
var Vault$Vault$3 = (value) => value.olm_sessions;
var Vault$Vault$inbound_group = (value) => value.inbound_group;
var Vault$Vault$4 = (value) => value.inbound_group;
var Vault$Vault$outbound_group = (value) => value.outbound_group;
var Vault$Vault$5 = (value) => value.outbound_group;
var Vault$Vault$seen = (value) => value.seen;
var Vault$Vault$6 = (value) => value.seen;
var DecryptedOlm = class extends CustomType {
  constructor(event_type, content, sender_curve25519) {
    super();
    this.event_type = event_type;
    this.content = content;
    this.sender_curve25519 = sender_curve25519;
  }
};
var DecryptedOlm$DecryptedOlm = (event_type, content, sender_curve25519) => new DecryptedOlm(event_type, content, sender_curve25519);
var DecryptedOlm$isDecryptedOlm = (value) => value instanceof DecryptedOlm;
var DecryptedOlm$DecryptedOlm$event_type = (value) => value.event_type;
var DecryptedOlm$DecryptedOlm$0 = (value) => value.event_type;
var DecryptedOlm$DecryptedOlm$content = (value) => value.content;
var DecryptedOlm$DecryptedOlm$1 = (value) => value.content;
var DecryptedOlm$DecryptedOlm$sender_curve25519 = (value) => value.sender_curve25519;
var DecryptedOlm$DecryptedOlm$2 = (value) => value.sender_curve25519;
var DecryptedEvent = class extends CustomType {
  constructor(event_type, content, room_id) {
    super();
    this.event_type = event_type;
    this.content = content;
    this.room_id = room_id;
  }
};
var DecryptedEvent$DecryptedEvent = (event_type, content, room_id) => new DecryptedEvent(event_type, content, room_id);
var DecryptedEvent$isDecryptedEvent = (value) => value instanceof DecryptedEvent;
var DecryptedEvent$DecryptedEvent$event_type = (value) => value.event_type;
var DecryptedEvent$DecryptedEvent$0 = (value) => value.event_type;
var DecryptedEvent$DecryptedEvent$content = (value) => value.content;
var DecryptedEvent$DecryptedEvent$1 = (value) => value.content;
var DecryptedEvent$DecryptedEvent$room_id = (value) => value.room_id;
var DecryptedEvent$DecryptedEvent$2 = (value) => value.room_id;
var OlmPayload = class extends CustomType {
  constructor(event_type, content, recipient, recipient_ed25519) {
    super();
    this.event_type = event_type;
    this.content = content;
    this.recipient = recipient;
    this.recipient_ed25519 = recipient_ed25519;
  }
};
var RoomKey = class extends CustomType {
  constructor(session_id2, session_key) {
    super();
    this.session_id = session_id2;
    this.session_key = session_key;
  }
};
var Encrypted = class extends CustomType {
  constructor(session_id2, ciphertext) {
    super();
    this.session_id = session_id2;
    this.ciphertext = ciphertext;
  }
};
var megolm_algorithm = "m.megolm.v1.aes-sha2";
var olm_algorithm = "m.olm.v1.curve25519-aes-sha2";
var device_algorithms = /* @__PURE__ */ toList([
  olm_algorithm,
  megolm_algorithm
]);
function new$2(user_id, device_id) {
  return new Vault(
    user_id,
    device_id,
    create_account(),
    make(),
    make(),
    make(),
    make()
  );
}
function identity_keys2(vault) {
  return identity_keys(vault.account);
}
function sign(vault, value) {
  let _block;
  if (value instanceof JsonObject) {
    let entries = value[0];
    _block = entries;
  } else {
    _block = toList([]);
  }
  let fields = _block;
  let unsigned = filter(
    fields,
    (entry) => {
      return entry[0] !== "signatures" && entry[0] !== "unsigned";
    }
  );
  let canonical = canonical_json(new JsonObject(unsigned));
  let signature = ed25519Sign(
    vault.account.signing.private,
    vault.account.signing.public,
    toBitArray([stringBits(canonical)])
  );
  let signatures = new JsonObject(
    toList([
      [
        vault.user_id,
        new JsonObject(
          toList([
            [
              "ed25519:" + vault.device_id,
              new JsonString(encode_base64(signature))
            ]
          ])
        )
      ]
    ])
  );
  return new JsonObject(
    append(unsigned, toList([["signatures", signatures]]))
  );
}
function signed_device_keys(vault) {
  let $ = identity_keys2(vault);
  let ed25519 = $[0];
  let curve25519 = $[1];
  return sign(
    vault,
    new JsonObject(
      toList([
        [
          "algorithms",
          new JsonArray(
            map2(
              device_algorithms,
              (var0) => {
                return new JsonString(var0);
              }
            )
          )
        ],
        ["device_id", new JsonString(vault.device_id)],
        ["user_id", new JsonString(vault.user_id)],
        [
          "keys",
          new JsonObject(
            toList([
              ["ed25519:" + vault.device_id, new JsonString(ed25519)],
              ["curve25519:" + vault.device_id, new JsonString(curve25519)]
            ])
          )
        ]
      ])
    )
  );
}
function to_json(value) {
  if (value instanceof JsonNull) {
    return null$();
  } else if (value instanceof JsonBool) {
    let b = value[0];
    return bool2(b);
  } else if (value instanceof JsonInt) {
    let i = value[0];
    return int3(i);
  } else if (value instanceof JsonString) {
    let s = value[0];
    return string3(s);
  } else if (value instanceof JsonArray) {
    let items = value[0];
    return preprocessed_array(map2(items, to_json));
  } else {
    let entries = value[0];
    return object2(
      map2(entries, (e) => {
        return [e[0], to_json(e[1])];
      })
    );
  }
}
function device_keys(vault) {
  return to_json(signed_device_keys(vault));
}
function one_time_keys(vault, count) {
  let account = generate_one_time_keys(vault.account, count);
  let vault$1 = new Vault(
    vault.user_id,
    vault.device_id,
    account,
    vault.olm_sessions,
    vault.inbound_group,
    vault.outbound_group,
    vault.seen
  );
  let _block;
  let _pipe = unpublished_one_time_keys(account);
  _block = map2(
    _pipe,
    (entry) => {
      let id = entry[0];
      let public$ = entry[1];
      let signed = sign(
        vault$1,
        new JsonObject(toList([["key", new JsonString(public$)]]))
      );
      return ["signed_curve25519:" + id, to_json(signed)];
    }
  );
  let keys2 = _block;
  return [vault$1, object2(keys2)];
}
function mark_keys_published(vault) {
  return new Vault(
    vault.user_id,
    vault.device_id,
    mark_published(vault.account),
    vault.olm_sessions,
    vault.inbound_group,
    vault.outbound_group,
    vault.seen
  );
}
function verify(object3, key, signature) {
  let _block;
  if (object3 instanceof JsonObject) {
    let entries = object3[0];
    _block = entries;
  } else {
    _block = toList([]);
  }
  let fields = _block;
  let unsigned = filter(
    fields,
    (entry) => {
      return entry[0] !== "signatures" && entry[0] !== "unsigned";
    }
  );
  let canonical = canonical_json(new JsonObject(unsigned));
  let $ = decode_base64(key);
  let $1 = decode_base64(signature);
  if ($ instanceof Ok && $1 instanceof Ok) {
    let key_bytes = $[0];
    let sig_bytes = $1[0];
    return ed25519Verify(
      key_bytes,
      toBitArray([stringBits(canonical)]),
      sig_bytes
    );
  } else {
    return false;
  }
}
function establish_olm(vault, peer_identity, peer_one_time) {
  return try$(
    create_outbound(vault.account, peer_identity, peer_one_time),
    (session) => {
      return new Ok(
        new Vault(
          vault.user_id,
          vault.device_id,
          vault.account,
          insert(vault.olm_sessions, peer_identity, session),
          vault.inbound_group,
          vault.outbound_group,
          vault.seen
        )
      );
    }
  );
}
function has_olm_session(vault, peer_identity) {
  return has(vault.olm_sessions, peer_identity);
}
function encrypt_olm(vault, peer_identity, recipient_user, recipient_ed25519, event_type, content) {
  return try$(
    get(vault.olm_sessions, peer_identity),
    (session) => {
      let $ = identity_keys2(vault);
      let our_ed25519 = $[0];
      let our_curve25519 = $[1];
      let payload = new JsonObject(
        toList([
          ["type", new JsonString(event_type)],
          ["content", content],
          ["sender", new JsonString(vault.user_id)],
          ["recipient", new JsonString(recipient_user)],
          [
            "recipient_keys",
            new JsonObject(
              toList([["ed25519", new JsonString(recipient_ed25519)]])
            )
          ],
          [
            "keys",
            new JsonObject(toList([["ed25519", new JsonString(our_ed25519)]]))
          ]
        ])
      );
      let $1 = encrypt(
        session,
        toBitArray([stringBits(canonical_json(payload))])
      );
      let session$1 = $1[0];
      let message_type = $1[1];
      let body = $1[2];
      let _block;
      if (message_type instanceof PreKeyMessage) {
        _block = 0;
      } else {
        _block = 1;
      }
      let type_int = _block;
      let content$1 = object2(
        toList([
          ["algorithm", string3(olm_algorithm)],
          ["sender_key", string3(our_curve25519)],
          [
            "ciphertext",
            object2(
              toList([
                [
                  peer_identity,
                  object2(
                    toList([
                      ["type", int3(type_int)],
                      ["body", string3(body)]
                    ])
                  )
                ]
              ])
            )
          ]
        ])
      );
      return new Ok(
        [
          new Vault(
            vault.user_id,
            vault.device_id,
            vault.account,
            insert(vault.olm_sessions, peer_identity, session$1),
            vault.inbound_group,
            vault.outbound_group,
            vault.seen
          ),
          content$1
        ]
      );
    }
  );
}
function check(condition, continue$) {
  if (condition) {
    return continue$();
  } else {
    return new Error2(void 0);
  }
}
function parse_json_bits(data2, decoder4) {
  let $ = bit_array_to_string(data2);
  if ($ instanceof Ok) {
    let text = $[0];
    let _pipe = parse(text, decoder4);
    return replace_error(_pipe, void 0);
  } else {
    return new Error2(void 0);
  }
}
function parse_olm_payload(plaintext) {
  let decoder4 = field(
    "type",
    string2,
    (event_type) => {
      return field(
        "content",
        dynamic,
        (content) => {
          return optional_field(
            "recipient",
            "",
            string2,
            (recipient) => {
              return optional_field(
                "recipient_keys",
                "",
                at(toList(["ed25519"]), string2),
                (recipient_ed25519) => {
                  return success(
                    new OlmPayload(
                      event_type,
                      content,
                      recipient,
                      recipient_ed25519
                    )
                  );
                }
              );
            }
          );
        }
      );
    }
  );
  return parse_json_bits(plaintext, decoder4);
}
function store_olm(vault, peer, session) {
  return new Vault(
    vault.user_id,
    vault.device_id,
    vault.account,
    insert(vault.olm_sessions, peer, session),
    vault.inbound_group,
    vault.outbound_group,
    vault.seen
  );
}
function decrypt_or_create_olm(vault, sender_curve25519, body) {
  let _block;
  let _pipe = get(vault.olm_sessions, sender_curve25519);
  _block = try$(
    _pipe,
    (session) => {
      let $ = matches_inbound(session, body);
      if ($) {
        return new Ok(session);
      } else {
        return new Error2(void 0);
      }
    }
  );
  let existing = _block;
  if (existing instanceof Ok) {
    let session = existing[0];
    let $ = decrypt(session, new PreKeyMessage(), body);
    if ($ instanceof Ok) {
      let session$1 = $[0][0];
      let plaintext = $[0][1];
      return new Ok([store_olm(vault, sender_curve25519, session$1), plaintext]);
    } else {
      return new Error2(void 0);
    }
  } else {
    return try$(
      create_inbound(vault.account, sender_curve25519, body),
      (inbound) => {
        let vault$1 = new Vault(
          vault.user_id,
          vault.device_id,
          inbound.account,
          vault.olm_sessions,
          vault.inbound_group,
          vault.outbound_group,
          vault.seen
        );
        return new Ok(
          [
            store_olm(vault$1, sender_curve25519, inbound.session),
            inbound.plaintext
          ]
        );
      }
    );
  }
}
function decrypt_existing_olm(vault, sender_curve25519, body) {
  return try$(
    get(vault.olm_sessions, sender_curve25519),
    (session) => {
      return try$(
        decrypt(session, new NormalMessage(), body),
        (_use0) => {
          let session$1 = _use0[0];
          let plaintext = _use0[1];
          return new Ok(
            [store_olm(vault, sender_curve25519, session$1), plaintext]
          );
        }
      );
    }
  );
}
function our_ciphertext(ciphertext, our_curve25519) {
  let decoder4 = field(
    "type",
    int2,
    (type_int) => {
      return field(
        "body",
        string2,
        (body) => {
          return success([type_int, body]);
        }
      );
    }
  );
  let _pipe = run(
    ciphertext,
    at(toList([our_curve25519]), decoder4)
  );
  return replace_error(_pipe, void 0);
}
function decrypt_olm(vault, sender_curve25519, ciphertext) {
  let $ = identity_keys2(vault);
  let our_ed25519 = $[0];
  let our_curve25519 = $[1];
  return try$(
    our_ciphertext(ciphertext, our_curve25519),
    (_use0) => {
      let message_type = _use0[0];
      let body = _use0[1];
      return try$(
        (() => {
          if (message_type === 1) {
            return decrypt_existing_olm(vault, sender_curve25519, body);
          } else if (message_type === 0) {
            return decrypt_or_create_olm(vault, sender_curve25519, body);
          } else {
            return new Error2(void 0);
          }
        })(),
        (_use02) => {
          let vault$1 = _use02[0];
          let plaintext = _use02[1];
          return try$(
            parse_olm_payload(plaintext),
            (payload) => {
              return check(
                payload.recipient === vault$1.user_id,
                () => {
                  return check(
                    payload.recipient_ed25519 === our_ed25519,
                    () => {
                      return new Ok(
                        [
                          vault$1,
                          new DecryptedOlm(
                            payload.event_type,
                            payload.content,
                            sender_curve25519
                          )
                        ]
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function ensure_room_session(vault, room_id) {
  let $ = get(vault.outbound_group, room_id);
  if ($ instanceof Ok) {
    let session = $[0];
    return [vault, outbound_id(session)];
  } else {
    let session = create_outbound2();
    let vault$1 = new Vault(
      vault.user_id,
      vault.device_id,
      vault.account,
      vault.olm_sessions,
      vault.inbound_group,
      insert(vault.outbound_group, room_id, session),
      vault.seen
    );
    return [vault$1, outbound_id(session)];
  }
}
function room_key(vault, room_id) {
  return try$(
    get(vault.outbound_group, room_id),
    (session) => {
      let session_key = outbound_session_key(session);
      let _block;
      let $ = import_inbound(session_key);
      if ($ instanceof Ok) {
        let inbound = $[0];
        _block = new Vault(
          vault.user_id,
          vault.device_id,
          vault.account,
          vault.olm_sessions,
          insert(
            vault.inbound_group,
            inbound_id(inbound),
            inbound
          ),
          vault.outbound_group,
          vault.seen
        );
      } else {
        _block = vault;
      }
      let vault$1 = _block;
      let content = new JsonObject(
        toList([
          ["algorithm", new JsonString(megolm_algorithm)],
          ["room_id", new JsonString(room_id)],
          ["session_id", new JsonString(outbound_id(session))],
          ["session_key", new JsonString(session_key)]
        ])
      );
      return new Ok([vault$1, content]);
    }
  );
}
function encrypt_room_event(vault, room_id, event_type, content) {
  return try$(
    get(vault.outbound_group, room_id),
    (session) => {
      let $ = identity_keys2(vault);
      let our_curve25519 = $[1];
      let plaintext = new JsonObject(
        toList([
          ["type", new JsonString(event_type)],
          ["content", content],
          ["room_id", new JsonString(room_id)]
        ])
      );
      let $1 = encrypt2(
        session,
        toBitArray([stringBits(canonical_json(plaintext))])
      );
      let session$1 = $1[0];
      let body = $1[1];
      let encrypted = object2(
        toList([
          ["algorithm", string3(megolm_algorithm)],
          ["sender_key", string3(our_curve25519)],
          ["session_id", string3(outbound_id(session$1))],
          ["device_id", string3(vault.device_id)],
          ["ciphertext", string3(body)]
        ])
      );
      return new Ok(
        [
          new Vault(
            vault.user_id,
            vault.device_id,
            vault.account,
            vault.olm_sessions,
            vault.inbound_group,
            insert(vault.outbound_group, room_id, session$1),
            vault.seen
          ),
          encrypted
        ]
      );
    }
  );
}
function decode_room_key(content) {
  let decoder4 = field(
    "session_id",
    string2,
    (session_id2) => {
      return field(
        "session_key",
        string2,
        (session_key) => {
          return success(new RoomKey(session_id2, session_key));
        }
      );
    }
  );
  let _pipe = run(content, decoder4);
  return replace_error(_pipe, void 0);
}
function add_inbound_session(vault, key_content) {
  return try$(
    decode_room_key(key_content),
    (shared) => {
      return try$(
        import_inbound(shared.session_key),
        (inbound) => {
          let _block;
          let $ = get(vault.inbound_group, shared.session_id);
          if ($ instanceof Ok) {
            let existing = $[0];
            _block = inbound_first_index(existing) <= inbound_first_index(
              inbound
            );
          } else {
            _block = false;
          }
          let keep = _block;
          if (keep) {
            return new Ok(vault);
          } else {
            return new Ok(
              new Vault(
                vault.user_id,
                vault.device_id,
                vault.account,
                vault.olm_sessions,
                insert(vault.inbound_group, shared.session_id, inbound),
                vault.outbound_group,
                vault.seen
              )
            );
          }
        }
      );
    }
  );
}
function parse_megolm_plaintext(plaintext) {
  let decoder4 = field(
    "type",
    string2,
    (event_type) => {
      return field(
        "content",
        dynamic,
        (content) => {
          return optional_field(
            "room_id",
            "",
            string2,
            (room_id) => {
              return success(
                new DecryptedEvent(event_type, content, room_id)
              );
            }
          );
        }
      );
    }
  );
  return parse_json_bits(plaintext, decoder4);
}
function decode_encrypted(content) {
  let decoder4 = field(
    "session_id",
    string2,
    (session_id2) => {
      return field(
        "ciphertext",
        string2,
        (ciphertext) => {
          return success(new Encrypted(session_id2, ciphertext));
        }
      );
    }
  );
  let _pipe = run(content, decoder4);
  return replace_error(_pipe, void 0);
}
function decrypt_room_event(vault, room_id, content) {
  return try$(
    decode_encrypted(content),
    (encrypted) => {
      return try$(
        get(vault.inbound_group, encrypted.session_id),
        (inbound) => {
          return try$(
            decrypt2(inbound, encrypted.ciphertext),
            (_use0) => {
              let inbound$1 = _use0[0];
              let index4 = _use0[1];
              let plaintext = _use0[2];
              let vault$1 = new Vault(
                vault.user_id,
                vault.device_id,
                vault.account,
                vault.olm_sessions,
                insert(
                  vault.inbound_group,
                  encrypted.session_id,
                  inbound$1
                ),
                vault.outbound_group,
                vault.seen
              );
              let _block;
              let _pipe = get(vault$1.seen, encrypted.session_id);
              _block = unwrap(_pipe, new$());
              let seen = _block;
              return check(
                !contains2(seen, index4),
                () => {
                  let vault$2 = new Vault(
                    vault$1.user_id,
                    vault$1.device_id,
                    vault$1.account,
                    vault$1.olm_sessions,
                    vault$1.inbound_group,
                    vault$1.outbound_group,
                    insert(
                      vault$1.seen,
                      encrypted.session_id,
                      insert2(seen, index4)
                    )
                  );
                  return try$(
                    parse_megolm_plaintext(plaintext),
                    (decrypted) => {
                      return check(
                        decrypted.room_id === room_id,
                        () => {
                          return new Ok([vault$2, decrypted]);
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}
function to_json_string(vault) {
  return to_string2(
    object2(
      toList([
        ["user_id", string3(vault.user_id)],
        ["device_id", string3(vault.device_id)],
        ["account", account_to_json(vault.account)],
        [
          "olm",
          object2(
            (() => {
              let _pipe = to_list(vault.olm_sessions);
              return map2(
                _pipe,
                (e) => {
                  return [e[0], session_to_json(e[1])];
                }
              );
            })()
          )
        ],
        [
          "inbound",
          object2(
            (() => {
              let _pipe = to_list(vault.inbound_group);
              return map2(
                _pipe,
                (e) => {
                  return [e[0], string3(export_inbound(e[1]))];
                }
              );
            })()
          )
        ],
        [
          "outbound",
          object2(
            (() => {
              let _pipe = to_list(vault.outbound_group);
              return map2(
                _pipe,
                (e) => {
                  return [e[0], string3(pickle_outbound(e[1]))];
                }
              );
            })()
          )
        ],
        [
          "seen",
          object2(
            (() => {
              let _pipe = to_list(vault.seen);
              return map2(
                _pipe,
                (e) => {
                  return [e[0], array2(to_list2(e[1]), int3)];
                }
              );
            })()
          )
        ]
      ])
    )
  );
}
function from_json_string(text) {
  let session_pairs = dict2(string2, session_decoder());
  let string_pairs = dict2(string2, string2);
  let seen_pairs = dict2(string2, list2(int2));
  let decoder4 = field(
    "user_id",
    string2,
    (user_id) => {
      return field(
        "device_id",
        string2,
        (device_id) => {
          return field(
            "account",
            account_decoder(),
            (account) => {
              return field(
                "olm",
                session_pairs,
                (olm_sessions) => {
                  return field(
                    "inbound",
                    string_pairs,
                    (inbound_raw) => {
                      return field(
                        "outbound",
                        string_pairs,
                        (outbound_raw) => {
                          return field(
                            "seen",
                            seen_pairs,
                            (seen_raw) => {
                              return success(
                                [
                                  user_id,
                                  device_id,
                                  account,
                                  olm_sessions,
                                  inbound_raw,
                                  outbound_raw,
                                  seen_raw
                                ]
                              );
                            }
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
  return try$(
    (() => {
      let _pipe = parse(text, decoder4);
      return replace_error(_pipe, void 0);
    })(),
    (parsed) => {
      let user_id = parsed[0];
      let device_id = parsed[1];
      let account = parsed[2];
      let olm_sessions = parsed[3];
      let inbound_raw = parsed[4];
      let outbound_raw = parsed[5];
      let seen_raw = parsed[6];
      return try$(
        (() => {
          let _pipe = inbound_raw;
          let _pipe$1 = to_list(_pipe);
          let _pipe$2 = try_map(
            _pipe$1,
            (e) => {
              let _pipe$22 = import_exported(e[1]);
              return map4(_pipe$22, (s) => {
                return [e[0], s];
              });
            }
          );
          return map4(_pipe$2, from_list);
        })(),
        (inbound_group) => {
          return try$(
            (() => {
              let _pipe = outbound_raw;
              let _pipe$1 = to_list(_pipe);
              let _pipe$2 = try_map(
                _pipe$1,
                (e) => {
                  let _pipe$22 = unpickle_outbound(e[1]);
                  return map4(_pipe$22, (s) => {
                    return [e[0], s];
                  });
                }
              );
              return map4(_pipe$2, from_list);
            })(),
            (outbound_group) => {
              let _block;
              let _pipe = seen_raw;
              let _pipe$1 = to_list(_pipe);
              let _pipe$2 = map2(
                _pipe$1,
                (e) => {
                  return [e[0], from_list2(e[1])];
                }
              );
              _block = from_list(_pipe$2);
              let seen = _block;
              return new Ok(
                new Vault(
                  user_id,
                  device_id,
                  account,
                  olm_sessions,
                  inbound_group,
                  outbound_group,
                  seen
                )
              );
            }
          );
        }
      );
    }
  );
}

// build/dev/javascript/matrix/matrix/e2ee.mjs
var e2ee_exports = {};
__export(e2ee_exports, {
  Device: () => Device2,
  Device$Device: () => Device$Device2,
  Device$Device$0: () => Device$Device$02,
  Device$Device$1: () => Device$Device$12,
  Device$Device$2: () => Device$Device$22,
  Device$Device$3: () => Device$Device$32,
  Device$Device$curve25519: () => Device$Device$curve25519,
  Device$Device$device_id: () => Device$Device$device_id2,
  Device$Device$ed25519: () => Device$Device$ed25519,
  Device$Device$user_id: () => Device$Device$user_id,
  Device$isDevice: () => Device$isDevice2,
  claim_keys: () => claim_keys,
  create_backup_version: () => create_backup_version,
  get_backup_key: () => get_backup_key,
  get_backup_keys: () => get_backup_keys,
  get_backup_version: () => get_backup_version,
  publish_keys: () => publish_keys,
  put_backup_key: () => put_backup_key,
  query_keys: () => query_keys,
  send_encrypted: () => send_encrypted,
  send_to_device: () => send_to_device,
  share_room_key: () => share_room_key,
  upload_cross_signing_keys: () => upload_cross_signing_keys,
  upload_signatures: () => upload_signatures
});
var Device2 = class extends CustomType {
  constructor(user_id, device_id, ed25519, curve25519) {
    super();
    this.user_id = user_id;
    this.device_id = device_id;
    this.ed25519 = ed25519;
    this.curve25519 = curve25519;
  }
};
var Device$Device2 = (user_id, device_id, ed25519, curve25519) => new Device2(user_id, device_id, ed25519, curve25519);
var Device$isDevice2 = (value) => value instanceof Device2;
var Device$Device$user_id = (value) => value.user_id;
var Device$Device$02 = (value) => value.user_id;
var Device$Device$device_id2 = (value) => value.device_id;
var Device$Device$12 = (value) => value.device_id;
var Device$Device$ed25519 = (value) => value.ed25519;
var Device$Device$22 = (value) => value.ed25519;
var Device$Device$curve25519 = (value) => value.curve25519;
var Device$Device$32 = (value) => value.curve25519;
function publish_keys(client, vault, count) {
  let $ = one_time_keys(vault, count);
  let vault$1 = $[0];
  let one_time_keys2 = $[1];
  let body = object2(
    toList([
      ["device_keys", device_keys(vault$1)],
      ["one_time_keys", one_time_keys2]
    ])
  );
  return map_try(
    request(
      client,
      new Post(),
      "/_matrix/client/v3/keys/upload",
      toList([]),
      new Some(body)
    ),
    (response) => {
      return new Ok(mark_keys_published(vault$1));
    }
  );
}
function device_keys_decoder() {
  return at(
    toList(["keys"]),
    dict2(string2, string2)
  );
}
function device_query_decoder() {
  return field(
    "device_keys",
    dict2(
      string2,
      dict2(string2, device_keys_decoder())
    ),
    (device_keys2) => {
      return success(
        (() => {
          let _pipe = to_list(device_keys2);
          return flat_map(
            _pipe,
            (user_entry) => {
              let user_id = user_entry[0];
              let devices2 = user_entry[1];
              let _pipe$1 = to_list(devices2);
              return filter_map(
                _pipe$1,
                (device_entry) => {
                  let device_id = device_entry[0];
                  let keys2 = device_entry[1];
                  let $ = get(keys2, "ed25519:" + device_id);
                  let $1 = get(keys2, "curve25519:" + device_id);
                  if ($ instanceof Ok && $1 instanceof Ok) {
                    let ed25519 = $[0];
                    let curve25519 = $1[0];
                    return new Ok(
                      new Device2(user_id, device_id, ed25519, curve25519)
                    );
                  } else {
                    return new Error2(void 0);
                  }
                }
              );
            }
          );
        })()
      );
    }
  );
}
function query_keys(client, users) {
  let body = object2(
    toList([
      [
        "device_keys",
        object2(
          map2(
            users,
            (u) => {
              return [u, preprocessed_array(toList([]))];
            }
          )
        )
      ]
    ])
  );
  return expect(
    client,
    new Post(),
    "/_matrix/client/v3/keys/query",
    toList([]),
    new Some(body),
    device_query_decoder()
  );
}
function one_time_key_decoder() {
  return then$(
    dict2(string2, at(toList(["key"]), string2)),
    (entries) => {
      return success(
        from_result(first(values(entries)))
      );
    }
  );
}
function claim_decoder() {
  return field(
    "one_time_keys",
    dict2(
      string2,
      dict2(string2, one_time_key_decoder())
    ),
    (one_time_keys2) => {
      return success(
        (() => {
          let _pipe = to_list(one_time_keys2);
          let _pipe$1 = flat_map(
            _pipe,
            (user_entry) => {
              let user_id = user_entry[0];
              let devices2 = user_entry[1];
              let _pipe$12 = to_list(devices2);
              return filter_map(
                _pipe$12,
                (device_entry) => {
                  let device_id = device_entry[0];
                  let key = device_entry[1];
                  if (key instanceof Some) {
                    let value = key[0];
                    return new Ok([user_id + "|" + device_id, value]);
                  } else {
                    return new Error2(void 0);
                  }
                }
              );
            }
          );
          return from_list(_pipe$1);
        })()
      );
    }
  );
}
function group_by_user(devices2) {
  let _pipe = fold2(
    devices2,
    make(),
    (acc, device) => {
      let _block;
      let _pipe2 = get(acc, device.user_id);
      _block = unwrap(_pipe2, toList([]));
      let existing = _block;
      return insert(acc, device.user_id, prepend(device, existing));
    }
  );
  return to_list(_pipe);
}
function claim_keys(client, devices2) {
  let by_user = group_by_user(devices2);
  let request2 = object2(
    toList([
      [
        "one_time_keys",
        object2(
          map2(
            by_user,
            (entry) => {
              let user = entry[0];
              let user_devices = entry[1];
              return [
                user,
                object2(
                  map2(
                    user_devices,
                    (d) => {
                      return [d.device_id, string3("signed_curve25519")];
                    }
                  )
                )
              ];
            }
          )
        )
      ]
    ])
  );
  return map_try(
    expect(
      client,
      new Post(),
      "/_matrix/client/v3/keys/claim",
      toList([]),
      new Some(request2),
      claim_decoder()
    ),
    (claimed) => {
      return new Ok(
        filter_map(
          devices2,
          (device) => {
            let $ = get(
              claimed,
              device.user_id + "|" + device.device_id
            );
            if ($ instanceof Ok) {
              let key = $[0];
              return new Ok([device, key]);
            } else {
              return new Error2(void 0);
            }
          }
        )
      );
    }
  );
}
function upload_cross_signing_keys(client, payload) {
  return expect(
    client,
    new Post(),
    "/_matrix/client/v3/keys/device_signing/upload",
    toList([]),
    new Some(payload),
    success(void 0)
  );
}
function upload_signatures(client, signatures) {
  return expect(
    client,
    new Post(),
    "/_matrix/client/v3/keys/signatures/upload",
    toList([]),
    new Some(signatures),
    success(void 0)
  );
}
function create_backup_version(client, auth_data2) {
  let body = object2(
    toList([
      ["algorithm", string3("m.megolm_backup.v1.curve25519-aes-sha2")],
      ["auth_data", auth_data2]
    ])
  );
  return expect(
    client,
    new Post(),
    "/_matrix/client/v3/room_keys/version",
    toList([]),
    new Some(body),
    at(toList(["version"]), string2)
  );
}
function get_backup_version(client) {
  let decoder4 = field(
    "version",
    string2,
    (version) => {
      return field(
        "auth_data",
        at(toList(["public_key"]), string2),
        (public_key3) => {
          return success([version, public_key3]);
        }
      );
    }
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/room_keys/version",
    toList([]),
    new None(),
    decoder4
  );
}
function put_backup_key(client, version, room_id, session_id2, data2) {
  return expect(
    client,
    new Put(),
    "/_matrix/client/v3/room_keys/keys/" + encode(room_id) + "/" + encode(
      session_id2
    ),
    toList([["version", version]]),
    new Some(data2),
    success(void 0)
  );
}
function get_backup_keys(client, version) {
  return request(
    client,
    new Get(),
    "/_matrix/client/v3/room_keys/keys",
    toList([["version", version]]),
    new None()
  );
}
function get_backup_key(client, version, room_id, session_id2) {
  let decoder4 = at(
    toList(["session_data"]),
    field(
      "ephemeral",
      string2,
      (ephemeral) => {
        return field(
          "ciphertext",
          string2,
          (ciphertext) => {
            return field(
              "mac",
              string2,
              (mac) => {
                return success([ephemeral, ciphertext, mac]);
              }
            );
          }
        );
      }
    )
  );
  return expect(
    client,
    new Get(),
    "/_matrix/client/v3/room_keys/keys/" + encode(room_id) + "/" + encode(
      session_id2
    ),
    toList([["version", version]]),
    new None(),
    decoder4
  );
}
function send_to_device(client, event_type, messages2) {
  let path = "/_matrix/client/v3/sendToDevice/" + encode(event_type) + "/" + transactionId();
  let body = object2(toList([["messages", messages2]]));
  return expect(
    client,
    new Put(),
    path,
    toList([]),
    new Some(body),
    success(void 0)
  );
}
function nest_messages(entries) {
  let by_user = fold2(
    entries,
    make(),
    (acc, entry) => {
      let user = entry[0];
      let device = entry[1];
      let content = entry[2];
      let _block;
      let _pipe = get(acc, user);
      _block = unwrap(_pipe, toList([]));
      let existing = _block;
      return insert(acc, user, prepend([device, content], existing));
    }
  );
  return object2(
    (() => {
      let _pipe = to_list(by_user);
      return map2(
        _pipe,
        (entry) => {
          return [entry[0], object2(entry[1])];
        }
      );
    })()
  );
}
function encrypt_room_key_to_devices(vault, devices2, key_content) {
  let $ = fold2(
    devices2,
    [vault, toList([])],
    (acc, device) => {
      let vault$12 = acc[0];
      let messages2 = acc[1];
      let $1 = encrypt_olm(
        vault$12,
        device.curve25519,
        device.user_id,
        device.ed25519,
        "m.room_key",
        key_content
      );
      if ($1 instanceof Ok) {
        let vault$2 = $1[0][0];
        let content = $1[0][1];
        return [
          vault$2,
          prepend([device.user_id, device.device_id, content], messages2)
        ];
      } else {
        return [vault$12, messages2];
      }
    }
  );
  let vault$1 = $[0];
  let entries = $[1];
  return [vault$1, nest_messages(entries)];
}
function share_room_key(client, vault, room_id, devices2) {
  let $ = ensure_room_session(vault, room_id);
  let vault$1 = $[0];
  let session_id2 = $[1];
  let missing = filter(
    devices2,
    (d) => {
      return !has_olm_session(vault$1, d.curve25519);
    }
  );
  return try_await(
    claim_keys(client, missing),
    (claimed) => {
      let vault$2 = fold2(
        claimed,
        vault$1,
        (acc, entry) => {
          let device = entry[0];
          let one_time = entry[1];
          let $12 = establish_olm(acc, device.curve25519, one_time);
          if ($12 instanceof Ok) {
            let updated = $12[0];
            return updated;
          } else {
            return acc;
          }
        }
      );
      let $1 = room_key(vault$2, room_id);
      if ($1 instanceof Ok) {
        let vault$3 = $1[0][0];
        let key_content = $1[0][1];
        let $2 = encrypt_room_key_to_devices(vault$3, devices2, key_content);
        let vault$4 = $2[0];
        let messages2 = $2[1];
        return map_try(
          send_to_device(client, "m.room.encrypted", messages2),
          (_) => {
            return new Ok([vault$4, session_id2]);
          }
        );
      } else {
        return resolve(
          new Error2(new Unexpected("no room session"))
        );
      }
    }
  );
}
function send_encrypted(client, vault, room_id, event_type, content) {
  let $ = encrypt_room_event(vault, room_id, event_type, content);
  if ($ instanceof Ok) {
    let vault$1 = $[0][0];
    let encrypted = $[0][1];
    let path = "/_matrix/client/v3/rooms/" + encode(room_id) + "/send/m.room.encrypted/" + transactionId();
    return map_try(
      expect(
        client,
        new Put(),
        path,
        toList([]),
        new Some(encrypted),
        at(toList(["event_id"]), string2)
      ),
      (event_id) => {
        return new Ok([vault$1, event_id]);
      }
    );
  } else {
    return resolve(new Error2(new Unexpected("no room session")));
  }
}

// build/dev/javascript/matrix/matrix/crypto/cross_signing.mjs
var cross_signing_exports = {};
__export(cross_signing_exports, {
  CrossSigning: () => CrossSigning,
  CrossSigning$CrossSigning: () => CrossSigning$CrossSigning,
  CrossSigning$CrossSigning$0: () => CrossSigning$CrossSigning$0,
  CrossSigning$CrossSigning$1: () => CrossSigning$CrossSigning$1,
  CrossSigning$CrossSigning$2: () => CrossSigning$CrossSigning$2,
  CrossSigning$CrossSigning$master: () => CrossSigning$CrossSigning$master,
  CrossSigning$CrossSigning$self_signing: () => CrossSigning$CrossSigning$self_signing,
  CrossSigning$CrossSigning$user_signing: () => CrossSigning$CrossSigning$user_signing,
  CrossSigning$isCrossSigning: () => CrossSigning$isCrossSigning,
  create: () => create,
  decoder: () => decoder3,
  master_key: () => master_key,
  master_object: () => master_object,
  self_sign_device: () => self_sign_device,
  self_signing_key: () => self_signing_key,
  self_signing_object: () => self_signing_object,
  sign_device: () => sign_device,
  sign_user: () => sign_user,
  to_json: () => to_json2,
  upload_payload: () => upload_payload,
  user_sign_master: () => user_sign_master,
  user_signing_key: () => user_signing_key,
  user_signing_object: () => user_signing_object,
  verify_signature: () => verify_signature
});
var CrossSigning = class extends CustomType {
  constructor(master, self_signing, user_signing) {
    super();
    this.master = master;
    this.self_signing = self_signing;
    this.user_signing = user_signing;
  }
};
var CrossSigning$CrossSigning = (master, self_signing, user_signing) => new CrossSigning(master, self_signing, user_signing);
var CrossSigning$isCrossSigning = (value) => value instanceof CrossSigning;
var CrossSigning$CrossSigning$master = (value) => value.master;
var CrossSigning$CrossSigning$0 = (value) => value.master;
var CrossSigning$CrossSigning$self_signing = (value) => value.self_signing;
var CrossSigning$CrossSigning$1 = (value) => value.self_signing;
var CrossSigning$CrossSigning$user_signing = (value) => value.user_signing;
var CrossSigning$CrossSigning$2 = (value) => value.user_signing;
function ed25519_keypair() {
  let $ = ed25519Generate();
  let private$ = $[0];
  let public$ = $[1];
  return new KeyPair(private$, public$);
}
function create() {
  return new CrossSigning(
    ed25519_keypair(),
    ed25519_keypair(),
    ed25519_keypair()
  );
}
function master_key(cs) {
  return encode_base64(cs.master.public);
}
function self_signing_key(cs) {
  return encode_base64(cs.self_signing.public);
}
function user_signing_key(cs) {
  return encode_base64(cs.user_signing.public);
}
function key_object(user_id, usage, public$) {
  let id = "ed25519:" + encode_base64(public$);
  return new JsonObject(
    toList([
      ["user_id", new JsonString(user_id)],
      ["usage", new JsonArray(toList([new JsonString(usage)]))],
      [
        "keys",
        new JsonObject(
          toList([[id, new JsonString(encode_base64(public$))]])
        )
      ]
    ])
  );
}
function sign_object(signer, user_id, object3) {
  let _block;
  if (object3 instanceof JsonObject) {
    let entries = object3[0];
    _block = entries;
  } else {
    _block = toList([]);
  }
  let fields = _block;
  let unsigned = filter(
    fields,
    (e) => {
      return e[0] !== "signatures" && e[0] !== "unsigned";
    }
  );
  let canonical = canonical_json(new JsonObject(unsigned));
  let signature = ed25519Sign(
    signer.private,
    signer.public,
    toBitArray([stringBits(canonical)])
  );
  let key_id = "ed25519:" + encode_base64(signer.public);
  let new_entry = [key_id, new JsonString(encode_base64(signature))];
  let _block$1;
  let $ = key_find(fields, "signatures");
  if ($ instanceof Ok) {
    let $12 = $[0];
    if ($12 instanceof JsonObject) {
      let sigs = $12[0];
      _block$1 = sigs;
    } else {
      _block$1 = toList([]);
    }
  } else {
    _block$1 = toList([]);
  }
  let existing = _block$1;
  let _block$2;
  let $1 = key_find(existing, user_id);
  if ($1 instanceof Ok) {
    let $2 = $1[0];
    if ($2 instanceof JsonObject) {
      let keys2 = $2[0];
      _block$2 = keys2;
    } else {
      _block$2 = toList([]);
    }
  } else {
    _block$2 = toList([]);
  }
  let user_keys = _block$2;
  let merged_user = new JsonObject(append(user_keys, toList([new_entry])));
  let merged = key_set(existing, user_id, merged_user);
  return new JsonObject(
    append(unsigned, toList([["signatures", new JsonObject(merged)]]))
  );
}
function upload_payload(cs, user_id, auth) {
  let master = key_object(user_id, "master", cs.master.public);
  let self_signing = sign_object(
    cs.master,
    user_id,
    key_object(user_id, "self_signing", cs.self_signing.public)
  );
  let user_signing = sign_object(
    cs.master,
    user_id,
    key_object(user_id, "user_signing", cs.user_signing.public)
  );
  let base = toList([
    ["master_key", to_gleam_json(master)],
    ["self_signing_key", to_gleam_json(self_signing)],
    ["user_signing_key", to_gleam_json(user_signing)]
  ]);
  let _block;
  if (auth instanceof Some) {
    let auth$1 = auth[0];
    _block = prepend(["auth", auth$1], base);
  } else {
    _block = base;
  }
  let fields = _block;
  return object2(fields);
}
function master_object(cs, user_id) {
  return key_object(user_id, "master", cs.master.public);
}
function self_signing_object(cs, user_id) {
  return sign_object(
    cs.master,
    user_id,
    key_object(user_id, "self_signing", cs.self_signing.public)
  );
}
function user_signing_object(cs, user_id) {
  return sign_object(
    cs.master,
    user_id,
    key_object(user_id, "user_signing", cs.user_signing.public)
  );
}
function self_sign_device(cs, user_id, device_object) {
  return sign_object(cs.self_signing, user_id, device_object);
}
function user_sign_master(cs, our_user_id, their_master_object) {
  return sign_object(cs.user_signing, our_user_id, their_master_object);
}
function sign_device(cs, user_id, device_id, device_object) {
  let signed = sign_object(cs.self_signing, user_id, device_object);
  return object2(
    toList([
      [user_id, object2(toList([[device_id, to_gleam_json(signed)]]))]
    ])
  );
}
function sign_user(cs, our_user_id, their_user_id, their_master_key, their_master) {
  let signed = sign_object(cs.user_signing, our_user_id, their_master);
  return object2(
    toList([
      [
        their_user_id,
        object2(
          toList([["ed25519:" + their_master_key, to_gleam_json(signed)]])
        )
      ]
    ])
  );
}
function verify_signature(signed, signer_user, signer_key) {
  let _block;
  if (signed instanceof JsonObject) {
    let entries = signed[0];
    _block = entries;
  } else {
    _block = toList([]);
  }
  let fields = _block;
  let _block$1;
  let _pipe = key_find(fields, "signatures");
  let _pipe$1 = try$(
    _pipe,
    (sigs) => {
      if (sigs instanceof JsonObject) {
        let users = sigs[0];
        return key_find(users, signer_user);
      } else {
        return new Error2(void 0);
      }
    }
  );
  _block$1 = try$(
    _pipe$1,
    (user_sigs) => {
      if (user_sigs instanceof JsonObject) {
        let keys2 = user_sigs[0];
        return key_find(keys2, "ed25519:" + signer_key);
      } else {
        return new Error2(void 0);
      }
    }
  );
  let signature = _block$1;
  let unsigned = filter(
    fields,
    (e) => {
      return e[0] !== "signatures" && e[0] !== "unsigned";
    }
  );
  let canonical = canonical_json(new JsonObject(unsigned));
  let $ = decode_base64(signer_key);
  if (signature instanceof Ok && $ instanceof Ok) {
    let $1 = signature[0];
    if ($1 instanceof JsonString) {
      let key_bytes = $[0];
      let sig_b64 = $1[0];
      let $2 = decode_base64(sig_b64);
      if ($2 instanceof Ok) {
        let sig = $2[0];
        return ed25519Verify(
          key_bytes,
          toBitArray([stringBits(canonical)]),
          sig
        );
      } else {
        return false;
      }
    } else {
      return false;
    }
  } else {
    return false;
  }
}
function to_json2(cs) {
  return object2(
    toList([
      ["master_priv", string3(encode_base64(cs.master.private))],
      ["master_pub", string3(encode_base64(cs.master.public))],
      ["ssk_priv", string3(encode_base64(cs.self_signing.private))],
      ["ssk_pub", string3(encode_base64(cs.self_signing.public))],
      ["usk_priv", string3(encode_base64(cs.user_signing.private))],
      ["usk_pub", string3(encode_base64(cs.user_signing.public))]
    ])
  );
}
function bits3() {
  return then$(
    string2,
    (text) => {
      let $ = decode_base64(text);
      if ($ instanceof Ok) {
        let data2 = $[0];
        return success(data2);
      } else {
        return failure(toBitArray([]), "base64");
      }
    }
  );
}
function decoder3() {
  return field(
    "master_priv",
    bits3(),
    (master_priv) => {
      return field(
        "master_pub",
        bits3(),
        (master_pub) => {
          return field(
            "ssk_priv",
            bits3(),
            (ssk_priv) => {
              return field(
                "ssk_pub",
                bits3(),
                (ssk_pub) => {
                  return field(
                    "usk_priv",
                    bits3(),
                    (usk_priv) => {
                      return field(
                        "usk_pub",
                        bits3(),
                        (usk_pub) => {
                          return success(
                            new CrossSigning(
                              new KeyPair(master_priv, master_pub),
                              new KeyPair(ssk_priv, ssk_pub),
                              new KeyPair(usk_priv, usk_pub)
                            )
                          );
                        }
                      );
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
}

// build/dev/javascript/matrix/matrix/crypto/verification.mjs
var verification_exports = {};
__export(verification_exports, {
  Party: () => Party,
  Party$Party: () => Party$Party,
  Party$Party$0: () => Party$Party$0,
  Party$Party$1: () => Party$Party$1,
  Party$Party$2: () => Party$Party$2,
  Party$Party$device_id: () => Party$Party$device_id,
  Party$Party$sas_key: () => Party$Party$sas_key,
  Party$Party$user_id: () => Party$Party$user_id,
  Party$isParty: () => Party$isParty,
  Sas: () => Sas,
  Sas$Sas: () => Sas$Sas,
  Sas$Sas$0: () => Sas$Sas$0,
  Sas$Sas$keypair: () => Sas$Sas$keypair,
  Sas$isSas: () => Sas$isSas,
  calculate_mac: () => calculate_mac,
  commitment: () => commitment,
  decimal: () => decimal,
  emoji: () => emoji,
  emoji_char: () => emoji_char,
  emoji_name: () => emoji_name,
  emoji_table: () => emoji_table,
  generate: () => generate,
  key_ids_value: () => key_ids_value,
  mac_info: () => mac_info,
  public_key: () => public_key,
  sas_info: () => sas_info,
  shared_secret: () => shared_secret
});
var FILEPATH3 = "src/matrix/crypto/verification.gleam";
var Party = class extends CustomType {
  constructor(user_id, device_id, sas_key) {
    super();
    this.user_id = user_id;
    this.device_id = device_id;
    this.sas_key = sas_key;
  }
};
var Party$Party = (user_id, device_id, sas_key) => new Party(user_id, device_id, sas_key);
var Party$isParty = (value) => value instanceof Party;
var Party$Party$user_id = (value) => value.user_id;
var Party$Party$0 = (value) => value.user_id;
var Party$Party$device_id = (value) => value.device_id;
var Party$Party$1 = (value) => value.device_id;
var Party$Party$sas_key = (value) => value.sas_key;
var Party$Party$2 = (value) => value.sas_key;
var Sas = class extends CustomType {
  constructor(keypair) {
    super();
    this.keypair = keypair;
  }
};
var Sas$Sas = (keypair) => new Sas(keypair);
var Sas$isSas = (value) => value instanceof Sas;
var Sas$Sas$keypair = (value) => value.keypair;
var Sas$Sas$0 = (value) => value.keypair;
var sas_info_prefix = "MATRIX_KEY_VERIFICATION_SAS|";
var mac_info_prefix = "MATRIX_KEY_VERIFICATION_MAC";
function generate() {
  let $ = x25519Generate();
  let private$ = $[0];
  let public$ = $[1];
  return new Sas(new KeyPair(private$, public$));
}
function public_key(sas) {
  return encode_base64(sas.keypair.public);
}
function shared_secret(sas, their_public) {
  return map4(
    decode_base64(their_public),
    (their) => {
      return x25519Ecdh(sas.keypair.private, their);
    }
  );
}
function sas_info(started, accepted, transaction_id) {
  return sas_info_prefix + started.user_id + "|" + started.device_id + "|" + started.sas_key + "|" + accepted.user_id + "|" + accepted.device_id + "|" + accepted.sas_key + "|" + transaction_id;
}
function shr(value, by) {
  return bitwise_shift_right(value, by);
}
function band(a, b) {
  return bitwise_and(a, b);
}
function shl(value, by) {
  return bitwise_shift_left(value, by);
}
function bor(a, b) {
  return bitwise_or(a, b);
}
function sas_bytes(shared, info, length3) {
  return hkdfSha256(
    toBitArray([]),
    shared,
    toBitArray([stringBits(info)]),
    length3
  );
}
function decimal(shared, info) {
  let $ = sas_bytes(shared, info, 5);
  let b0;
  let b1;
  let b2;
  let b3;
  let b4;
  if ($.bitSize >= 8 && $.bitSize >= 16 && $.bitSize >= 24 && $.bitSize >= 32 && $.bitSize >= 40) {
    b0 = $.byteAt(0);
    b1 = $.byteAt(1);
    b2 = $.byteAt(2);
    b3 = $.byteAt(3);
    b4 = $.byteAt(4);
  } else {
    throw makeError(
      "let_assert",
      FILEPATH3,
      "matrix/crypto/verification",
      81,
      "decimal",
      "Pattern match failed, no pattern matched the value.",
      {
        value: $,
        start: 2601,
        end: 2671,
        pattern_start: 2612,
        pattern_end: 2642
      }
    );
  }
  let first2 = bor(shl(b0, 5), shr(b1, 3)) + 1e3;
  let second = bor(bor(shl(band(b1, 7), 10), shl(b2, 2)), shr(b3, 6)) + 1e3;
  let third = bor(shl(band(b3, 63), 7), shr(b4, 1)) + 1e3;
  return [first2, second, third];
}
function emoji(shared, info) {
  let $ = sas_bytes(shared, info, 6);
  let b0;
  let b1;
  let b2;
  let b3;
  let b4;
  let b5;
  if ($.bitSize >= 8 && $.bitSize >= 16 && $.bitSize >= 24 && $.bitSize >= 32 && $.bitSize >= 40 && $.bitSize >= 48) {
    b0 = $.byteAt(0);
    b1 = $.byteAt(1);
    b2 = $.byteAt(2);
    b3 = $.byteAt(3);
    b4 = $.byteAt(4);
    b5 = $.byteAt(5);
  } else {
    throw makeError(
      "let_assert",
      FILEPATH3,
      "matrix/crypto/verification",
      92,
      "emoji",
      "Pattern match failed, no pattern matched the value.",
      {
        value: $,
        start: 3067,
        end: 3141,
        pattern_start: 3078,
        pattern_end: 3112
      }
    );
  }
  return toList([
    shr(b0, 2),
    bor(shl(band(b0, 3), 4), shr(b1, 4)),
    bor(shl(band(b1, 15), 2), shr(b2, 6)),
    band(b2, 63),
    shr(b3, 2),
    bor(shl(band(b3, 3), 4), shr(b4, 4)),
    bor(shl(band(b4, 15), 2), shr(b5, 6))
  ]);
}
function mac_info(maced_user, maced_device, other_user, other_device, transaction_id, key_id) {
  return mac_info_prefix + maced_user + maced_device + other_user + other_device + transaction_id + key_id;
}
function calculate_mac(shared, info, value) {
  let mac_key = hkdfSha256(
    toBitArray([]),
    shared,
    toBitArray([stringBits(info)]),
    32
  );
  return encode_base64(
    hmacSha256(mac_key, toBitArray([stringBits(value)]))
  );
}
function join_comma(items) {
  return join(items, ",");
}
function string_compare(a, b) {
  return compare(a, b);
}
function key_ids_value(key_ids) {
  let _pipe = key_ids;
  let _pipe$1 = sort(_pipe, string_compare);
  return join_comma(_pipe$1);
}
function commitment(their_sas_public, start_canonical) {
  return encode_base64(
    sha256(
      toBitArray([stringBits(their_sas_public), stringBits(start_canonical)])
    )
  );
}
function emoji_table() {
  return toList([
    ["\u{1F436}", "Dog"],
    ["\u{1F431}", "Cat"],
    ["\u{1F981}", "Lion"],
    ["\u{1F40E}", "Horse"],
    ["\u{1F984}", "Unicorn"],
    ["\u{1F437}", "Pig"],
    ["\u{1F418}", "Elephant"],
    ["\u{1F430}", "Rabbit"],
    ["\u{1F43C}", "Panda"],
    ["\u{1F413}", "Rooster"],
    ["\u{1F427}", "Penguin"],
    ["\u{1F422}", "Turtle"],
    ["\u{1F41F}", "Fish"],
    ["\u{1F419}", "Octopus"],
    ["\u{1F98B}", "Butterfly"],
    ["\u{1F337}", "Flower"],
    ["\u{1F333}", "Tree"],
    ["\u{1F335}", "Cactus"],
    ["\u{1F344}", "Mushroom"],
    ["\u{1F30F}", "Globe"],
    ["\u{1F319}", "Moon"],
    ["\u2601\uFE0F", "Cloud"],
    ["\u{1F525}", "Fire"],
    ["\u{1F34C}", "Banana"],
    ["\u{1F34E}", "Apple"],
    ["\u{1F353}", "Strawberry"],
    ["\u{1F33D}", "Corn"],
    ["\u{1F355}", "Pizza"],
    ["\u{1F382}", "Cake"],
    ["\u2764\uFE0F", "Heart"],
    ["\u{1F642}", "Smiley"],
    ["\u{1F916}", "Robot"],
    ["\u{1F3A9}", "Hat"],
    ["\u{1F453}", "Glasses"],
    ["\u{1F527}", "Spanner"],
    ["\u{1F385}", "Santa"],
    ["\u{1F44D}", "Thumbs Up"],
    ["\u2602\uFE0F", "Umbrella"],
    ["\u231B", "Hourglass"],
    ["\u23F0", "Clock"],
    ["\u{1F381}", "Gift"],
    ["\u{1F4A1}", "Light Bulb"],
    ["\u{1F4D5}", "Book"],
    ["\u270F\uFE0F", "Pencil"],
    ["\u{1F4CE}", "Paperclip"],
    ["\u2702\uFE0F", "Scissors"],
    ["\u{1F512}", "Lock"],
    ["\u{1F511}", "Key"],
    ["\u{1F528}", "Hammer"],
    ["\u260E\uFE0F", "Telephone"],
    ["\u{1F3C1}", "Flag"],
    ["\u{1F682}", "Train"],
    ["\u{1F6B2}", "Bicycle"],
    ["\u2708\uFE0F", "Aeroplane"],
    ["\u{1F680}", "Rocket"],
    ["\u{1F3C6}", "Trophy"],
    ["\u26BD", "Ball"],
    ["\u{1F3B8}", "Guitar"],
    ["\u{1F3BA}", "Trumpet"],
    ["\u{1F514}", "Bell"],
    ["\u2693", "Anchor"],
    ["\u{1F3A7}", "Headphones"],
    ["\u{1F4C1}", "Folder"],
    ["\u{1F4CC}", "Pin"]
  ]);
}
function drop_at(loop$items, loop$n) {
  while (true) {
    let items = loop$items;
    let n = loop$n;
    if (items instanceof Empty) {
      return new Error2(void 0);
    } else if (n === 0) {
      let first2 = items.head;
      return new Ok(first2);
    } else {
      let rest = items.tail;
      loop$items = rest;
      loop$n = n - 1;
    }
  }
}
function lookup2(table, index4) {
  let $ = index4 < 0;
  if ($) {
    return new Error2(void 0);
  } else {
    return drop_at(table, index4);
  }
}
function emoji_char(index4) {
  let $ = lookup2(emoji_table(), index4);
  if ($ instanceof Ok) {
    let char = $[0][0];
    return char;
  } else {
    return "";
  }
}
function emoji_name(index4) {
  let $ = lookup2(emoji_table(), index4);
  if ($ instanceof Ok) {
    let name = $[0][1];
    return name;
  } else {
    return "";
  }
}

// build/dev/javascript/matrix/matrix/crypto/secret_storage.mjs
var secret_storage_exports = {};
__export(secret_storage_exports, {
  Encrypted: () => Encrypted2,
  Encrypted$Encrypted: () => Encrypted$Encrypted,
  Encrypted$Encrypted$0: () => Encrypted$Encrypted$0,
  Encrypted$Encrypted$1: () => Encrypted$Encrypted$1,
  Encrypted$Encrypted$2: () => Encrypted$Encrypted$2,
  Encrypted$Encrypted$ciphertext: () => Encrypted$Encrypted$ciphertext,
  Encrypted$Encrypted$iv: () => Encrypted$Encrypted$iv,
  Encrypted$Encrypted$mac: () => Encrypted$Encrypted$mac,
  Encrypted$isEncrypted: () => Encrypted$isEncrypted,
  check_key: () => check_key,
  decode_recovery_key: () => decode_recovery_key,
  decrypt: () => decrypt3,
  encode_recovery_key: () => encode_recovery_key,
  encrypt: () => encrypt3,
  key_from_passphrase: () => key_from_passphrase
});
var FILEPATH4 = "src/matrix/crypto/secret_storage.gleam";
var Encrypted2 = class extends CustomType {
  constructor(iv, ciphertext, mac) {
    super();
    this.iv = iv;
    this.ciphertext = ciphertext;
    this.mac = mac;
  }
};
var Encrypted$Encrypted = (iv, ciphertext, mac) => new Encrypted2(iv, ciphertext, mac);
var Encrypted$isEncrypted = (value) => value instanceof Encrypted2;
var Encrypted$Encrypted$iv = (value) => value.iv;
var Encrypted$Encrypted$0 = (value) => value.iv;
var Encrypted$Encrypted$ciphertext = (value) => value.ciphertext;
var Encrypted$Encrypted$1 = (value) => value.ciphertext;
var Encrypted$Encrypted$mac = (value) => value.mac;
var Encrypted$Encrypted$2 = (value) => value.mac;
function key_from_passphrase(passphrase, salt, iterations, bits4) {
  return pbkdf2Sha512(
    passphrase,
    toBitArray([stringBits(salt)]),
    iterations,
    globalThis.Math.trunc(bits4 / 8)
  );
}
function group(text) {
  let _pipe = graphemes(text);
  return index_fold(
    _pipe,
    "",
    (acc, char, i) => {
      let $ = i > 0 && i % 4 === 0;
      if ($) {
        return acc + " " + char;
      } else {
        return acc + char;
      }
    }
  );
}
function xor_all(loop$data, loop$acc) {
  while (true) {
    let data2 = loop$data;
    let acc = loop$acc;
    if (data2.bitSize >= 8) {
      let byte = data2.byteAt(0);
      let rest = bitArraySlice(data2, 8);
      loop$data = rest;
      loop$acc = bitwise_exclusive_or(acc, byte);
    } else {
      return acc;
    }
  }
}
function encode_recovery_key(key) {
  let body = toBitArray([139, 1, key]);
  let parity = xor_all(body, 0);
  return group(base58Encode(toBitArray([body, parity])));
}
function strip_spaces(text) {
  return replace(text, " ", "");
}
function decode_recovery_key(text) {
  return try$(
    base58Decode(strip_spaces(text)),
    (raw2) => {
      if (raw2.bitSize >= 8 && raw2.byteAt(0) === 139 && raw2.bitSize >= 16 && raw2.byteAt(1) === 1 && raw2.bitSize >= 272 && raw2.bitSize === 280) {
        let key = bitArraySlice(raw2, 16, 272);
        let parity = raw2.byteAt(34);
        let expected = xor_all(toBitArray([139, 1, key]), 0);
        let $ = expected === parity;
        if ($) {
          return new Ok(key);
        } else {
          return new Error2(void 0);
        }
      } else {
        return new Error2(void 0);
      }
    }
  );
}
function ctr_iv() {
  let $ = randomBytes(16);
  let head;
  let b8;
  let tail;
  if ($.bitSize >= 64 && $.bitSize >= 72 && $.bitSize === 128) {
    head = bitArraySlice($, 0, 64);
    b8 = $.byteAt(8);
    tail = bitArraySlice($, 72, 128);
  } else {
    throw makeError(
      "let_assert",
      FILEPATH4,
      "matrix/crypto/secret_storage",
      124,
      "ctr_iv",
      "Pattern match failed, no pattern matched the value.",
      {
        value: $,
        start: 4341,
        end: 4407,
        pattern_start: 4352,
        pattern_end: 4386
      }
    );
  }
  let cleared = bitwise_and(b8, 127);
  return toBitArray([head, cleared, tail]);
}
function derive_keys(storage_key, name) {
  let okm = hkdfSha256(
    zero_salt,
    storage_key,
    toBitArray([stringBits(name)]),
    64
  );
  let aes_key;
  let mac_key;
  if (okm.bitSize >= 256 && okm.bitSize === 512) {
    aes_key = bitArraySlice(okm, 0, 256);
    mac_key = bitArraySlice(okm, 256, 512);
  } else {
    throw makeError(
      "let_assert",
      FILEPATH4,
      "matrix/crypto/secret_storage",
      116,
      "derive_keys",
      "Pattern match failed, no pattern matched the value.",
      {
        value: okm,
        start: 4077,
        end: 4132,
        pattern_start: 4088,
        pattern_end: 4126
      }
    );
  }
  return [aes_key, mac_key];
}
function encrypt3(storage_key, name, plaintext) {
  let $ = derive_keys(storage_key, name);
  let aes_key = $[0];
  let mac_key = $[1];
  let iv = ctr_iv();
  let ciphertext = aesCtr(aes_key, iv, plaintext);
  let mac = hmacSha256(mac_key, ciphertext);
  return new Encrypted2(
    encode_base64(iv),
    encode_base64(ciphertext),
    encode_base64(mac)
  );
}
function decrypt3(storage_key, name, encrypted) {
  let $ = derive_keys(storage_key, name);
  let aes_key = $[0];
  let mac_key = $[1];
  return try$(
    decode_base64(encrypted.iv),
    (iv) => {
      return try$(
        decode_base64(encrypted.ciphertext),
        (ciphertext) => {
          return try$(
            decode_base64(encrypted.mac),
            (expected_mac) => {
              let $1 = isEqual(
                hmacSha256(mac_key, ciphertext),
                expected_mac
              );
              if ($1) {
                return new Ok(aesCtr(aes_key, iv, ciphertext));
              } else {
                return new Error2(void 0);
              }
            }
          );
        }
      );
    }
  );
}
function check_key(storage_key, iv, mac) {
  let $ = derive_keys(storage_key, "");
  let mac_key = $[1];
  let $1 = decode_base64(iv);
  let $2 = decode_base64(mac);
  if ($1 instanceof Ok && $2 instanceof Ok) {
    let iv_bytes = $1[0];
    let expected = $2[0];
    let $3 = derive_keys(storage_key, "");
    let aes_key = $3[0];
    let zeros = toBitArray([sizedInt(0, 256, true)]);
    let ciphertext = aesCtr(aes_key, iv_bytes, zeros);
    return isEqual(hmacSha256(mac_key, ciphertext), expected);
  } else {
    return false;
  }
}

// build/dev/javascript/matrix/matrix/crypto/key_backup.mjs
var key_backup_exports = {};
__export(key_backup_exports, {
  Backup: () => Backup,
  Backup$Backup: () => Backup$Backup,
  Backup$Backup$0: () => Backup$Backup$0,
  Backup$Backup$keypair: () => Backup$Backup$keypair,
  Backup$isBackup: () => Backup$isBackup,
  SessionData: () => SessionData,
  SessionData$SessionData: () => SessionData$SessionData,
  SessionData$SessionData$0: () => SessionData$SessionData$0,
  SessionData$SessionData$1: () => SessionData$SessionData$1,
  SessionData$SessionData$2: () => SessionData$SessionData$2,
  SessionData$SessionData$ciphertext: () => SessionData$SessionData$ciphertext,
  SessionData$SessionData$ephemeral: () => SessionData$SessionData$ephemeral,
  SessionData$SessionData$mac: () => SessionData$SessionData$mac,
  SessionData$isSessionData: () => SessionData$isSessionData,
  auth_data: () => auth_data,
  backed_up_session: () => backed_up_session,
  create: () => create2,
  decrypt: () => decrypt4,
  encrypt: () => encrypt4,
  from_private: () => from_private,
  key_backup_data: () => key_backup_data,
  private_key: () => private_key,
  public_key: () => public_key2
});
var FILEPATH5 = "src/matrix/crypto/key_backup.gleam";
var Backup = class extends CustomType {
  constructor(keypair) {
    super();
    this.keypair = keypair;
  }
};
var Backup$Backup = (keypair) => new Backup(keypair);
var Backup$isBackup = (value) => value instanceof Backup;
var Backup$Backup$keypair = (value) => value.keypair;
var Backup$Backup$0 = (value) => value.keypair;
var SessionData = class extends CustomType {
  constructor(ephemeral, ciphertext, mac) {
    super();
    this.ephemeral = ephemeral;
    this.ciphertext = ciphertext;
    this.mac = mac;
  }
};
var SessionData$SessionData = (ephemeral, ciphertext, mac) => new SessionData(ephemeral, ciphertext, mac);
var SessionData$isSessionData = (value) => value instanceof SessionData;
var SessionData$SessionData$ephemeral = (value) => value.ephemeral;
var SessionData$SessionData$0 = (value) => value.ephemeral;
var SessionData$SessionData$ciphertext = (value) => value.ciphertext;
var SessionData$SessionData$1 = (value) => value.ciphertext;
var SessionData$SessionData$mac = (value) => value.mac;
var SessionData$SessionData$2 = (value) => value.mac;
function create2() {
  let $ = x25519Generate();
  let private$ = $[0];
  let public$ = $[1];
  return new Backup(new KeyPair(private$, public$));
}
function from_private(private$) {
  return new Backup(new KeyPair(private$, x25519Public(private$)));
}
function public_key2(backup) {
  return encode_base64(backup.keypair.public);
}
function private_key(backup) {
  return backup.keypair.private;
}
function auth_data(backup) {
  return object2(
    toList([["public_key", string3(public_key2(backup))]])
  );
}
function truncate2(mac) {
  let $ = bit_array_slice(mac, 0, 8);
  let eight;
  if ($ instanceof Ok) {
    eight = $[0];
  } else {
    throw makeError(
      "let_assert",
      FILEPATH5,
      "matrix/crypto/key_backup",
      93,
      "truncate",
      "Pattern match failed, no pattern matched the value.",
      {
        value: $,
        start: 3674,
        end: 3723,
        pattern_start: 3685,
        pattern_end: 3694
      }
    );
  }
  return eight;
}
function derive_keys2(shared) {
  let okm = hkdfSha256(zero_salt, shared, toBitArray([]), 80);
  let aes_key;
  let mac_key;
  let iv;
  if (okm.bitSize >= 256 && okm.bitSize >= 512 && okm.bitSize === 640) {
    aes_key = bitArraySlice(okm, 0, 256);
    mac_key = bitArraySlice(okm, 256, 512);
    iv = bitArraySlice(okm, 512, 640);
  } else {
    throw makeError(
      "let_assert",
      FILEPATH5,
      "matrix/crypto/key_backup",
      88,
      "derive_keys",
      "Pattern match failed, no pattern matched the value.",
      {
        value: okm,
        start: 3533,
        end: 3601,
        pattern_start: 3544,
        pattern_end: 3595
      }
    );
  }
  return [aes_key, mac_key, iv];
}
function encrypt4(backup_public, plaintext) {
  return map4(
    decode_base64(backup_public),
    (backup_pub) => {
      let $ = x25519Generate();
      let ephemeral_priv = $[0];
      let ephemeral_pub = $[1];
      let shared = x25519Ecdh(ephemeral_priv, backup_pub);
      let $1 = derive_keys2(shared);
      let aes_key = $1[0];
      let mac_key = $1[1];
      let iv = $1[2];
      let ciphertext = aesCbcEncrypt(aes_key, iv, plaintext);
      let mac = truncate2(hmacSha256(mac_key, toBitArray([])));
      return new SessionData(
        encode_base64(ephemeral_pub),
        encode_base64(ciphertext),
        encode_base64(mac)
      );
    }
  );
}
function decrypt4(backup, data2) {
  return try$(
    decode_base64(data2.ephemeral),
    (ephemeral) => {
      return try$(
        decode_base64(data2.ciphertext),
        (ciphertext) => {
          return try$(
            decode_base64(data2.mac),
            (expected_mac) => {
              let shared = x25519Ecdh(backup.keypair.private, ephemeral);
              let $ = derive_keys2(shared);
              let aes_key = $[0];
              let mac_key = $[1];
              let iv = $[2];
              let $1 = isEqual(
                truncate2(hmacSha256(mac_key, toBitArray([]))),
                expected_mac
              );
              if ($1) {
                return aesCbcDecrypt(aes_key, iv, ciphertext);
              } else {
                return new Error2(void 0);
              }
            }
          );
        }
      );
    }
  );
}
function backed_up_session(sender_curve25519, sender_ed25519, session_key) {
  return object2(
    toList([
      ["algorithm", string3("m.megolm.v1.aes-sha2")],
      ["sender_key", string3(sender_curve25519)],
      [
        "sender_claimed_keys",
        object2(toList([["ed25519", string3(sender_ed25519)]]))
      ],
      ["forwarding_curve25519_key_chain", preprocessed_array(toList([]))],
      ["session_key", string3(session_key)]
    ])
  );
}
function key_backup_data(first_message_index, data2) {
  return object2(
    toList([
      ["first_message_index", int3(first_message_index)],
      ["forwarded_count", int3(0)],
      ["is_verified", bool2(true)],
      [
        "session_data",
        object2(
          toList([
            ["ephemeral", string3(data2.ephemeral)],
            ["ciphertext", string3(data2.ciphertext)],
            ["mac", string3(data2.mac)]
          ])
        )
      ]
    ])
  );
}

// ts/index.ts
function event(ev) {
  return {
    type: ev.event_type,
    eventId: opt(ev.id),
    sender: opt(ev.sender),
    stateKey: opt(ev.state_key),
    timestamp: opt(ev.timestamp),
    content: ev.content
  };
}
function timeline(t) {
  return {
    events: arrayOf(t.events, event),
    limited: t.limited,
    prevBatch: opt(t.prev_batch)
  };
}
function joinedRoom(jr) {
  return {
    state: arrayOf(jr.state, event),
    timeline: timeline(jr.timeline),
    ephemeral: arrayOf(jr.ephemeral, event),
    accountData: arrayOf(jr.account_data, event),
    notificationCount: jr.notification_count,
    highlightCount: jr.highlight_count
  };
}
function syncResult(s) {
  return {
    nextBatch: s.next_batch,
    joined: dictToObject(s.joined, joinedRoom),
    invited: dictToObject(s.invited, (evs) => arrayOf(evs, event)),
    left: arrayOf(s.left),
    accountData: arrayOf(s.account_data, event),
    presence: arrayOf(s.presence, event),
    toDevice: arrayOf(s.to_device, event)
  };
}
function preset(value) {
  switch (value) {
    case "trusted_private":
      return new matrix_exports.TrustedPrivateChat();
    case "public":
      return new matrix_exports.PublicChat();
    default:
      return new matrix_exports.PrivateChat();
  }
}
function method(value) {
  switch (value.toUpperCase()) {
    case "POST":
      return new api_exports.Post();
    case "PUT":
      return new api_exports.Put();
    case "DELETE":
      return new api_exports.Delete();
    default:
      return new api_exports.Get();
  }
}
var MatrixClient = class _MatrixClient {
  /** @internal */
  constructor(gleam) {
    this.gleam = gleam;
  }
  gleam;
  // -- session --
  static async login(homeserver, username, password) {
    return new _MatrixClient(await call(matrix_exports.login(homeserver, username, password)));
  }
  static async register(homeserver, username, password, registrationToken) {
    return new _MatrixClient(
      await call(matrix_exports.register_with_token(homeserver, username, password, registrationToken))
    );
  }
  static async restore(homeserver, accessToken) {
    return new _MatrixClient(await call(matrix_exports.restore(homeserver, accessToken)));
  }
  static versions(homeserver) {
    return call(matrix_exports.versions(homeserver), (l) => arrayOf(l));
  }
  static loginFlows(homeserver) {
    return call(matrix_exports.login_flows(homeserver), (l) => arrayOf(l));
  }
  get userId() {
    return this.gleam.user_id;
  }
  get deviceId() {
    return this.gleam.device_id;
  }
  get accessToken() {
    return this.gleam.access_token;
  }
  get homeserver() {
    return this.gleam.homeserver;
  }
  logout() {
    return call(matrix_exports.logout(this.gleam));
  }
  // -- sending --
  /** Send a plain-text message, returning the new event ID. */
  sendText(roomId, body) {
    return call(matrix_exports.send_text(this.gleam, roomId, body));
  }
  sendHtml(roomId, body, html) {
    return call(matrix_exports.send_html(this.gleam, roomId, body, html));
  }
  /** Send an `m.room.message` with arbitrary content. */
  sendMessage(roomId, content) {
    return call(matrix_exports.send_event(this.gleam, roomId, "m.room.message", toGleamJson(content)));
  }
  sendEvent(roomId, eventType, content) {
    return call(matrix_exports.send_event(this.gleam, roomId, eventType, toGleamJson(content)));
  }
  sendState(roomId, eventType, stateKey, content) {
    return call(matrix_exports.send_state(this.gleam, roomId, eventType, stateKey, toGleamJson(content)));
  }
  sendReaction(roomId, targetEventId, key) {
    return call(matrix_exports.send_reaction(this.gleam, roomId, targetEventId, key));
  }
  sendReply(roomId, targetEventId, body) {
    return call(matrix_exports.send_reply(this.gleam, roomId, targetEventId, body));
  }
  editText(roomId, targetEventId, newBody) {
    return call(matrix_exports.edit_text(this.gleam, roomId, targetEventId, newBody));
  }
  redact(roomId, eventId, reason) {
    return call(matrix_exports.redact(this.gleam, roomId, eventId, optionOf(reason)));
  }
  // -- rooms --
  createRoom(opts = {}) {
    return call(
      matrix_exports.create_room(
        this.gleam,
        optionOf(opts.name),
        preset(opts.preset ?? "private"),
        gleamList(opts.invite ?? [])
      )
    );
  }
  join(roomIdOrAlias) {
    return call(matrix_exports.join(this.gleam, roomIdOrAlias));
  }
  leave(roomId) {
    return call(matrix_exports.leave(this.gleam, roomId));
  }
  forget(roomId) {
    return call(matrix_exports.forget(this.gleam, roomId));
  }
  knock(roomIdOrAlias, reason) {
    return call(matrix_exports.knock(this.gleam, roomIdOrAlias, optionOf(reason)));
  }
  invite(roomId, userId) {
    return call(matrix_exports.invite(this.gleam, roomId, userId));
  }
  kick(roomId, userId, reason) {
    return call(matrix_exports.kick(this.gleam, roomId, userId, optionOf(reason)));
  }
  ban(roomId, userId, reason) {
    return call(matrix_exports.ban(this.gleam, roomId, userId, optionOf(reason)));
  }
  unban(roomId, userId) {
    return call(matrix_exports.unban(this.gleam, roomId, userId));
  }
  setRoomName(roomId, name) {
    return call(matrix_exports.set_room_name(this.gleam, roomId, name));
  }
  setRoomTopic(roomId, topic) {
    return call(matrix_exports.set_room_topic(this.gleam, roomId, topic));
  }
  setRoomAvatar(roomId, mxcUri) {
    return call(matrix_exports.set_room_avatar(this.gleam, roomId, mxcUri));
  }
  joinedRooms() {
    return call(matrix_exports.joined_rooms(this.gleam), (l) => arrayOf(l));
  }
  resolveAlias(alias) {
    return call(matrix_exports.resolve_alias(this.gleam, alias), (t) => ({
      roomId: t[0],
      servers: arrayOf(t[1])
    }));
  }
  // -- reading --
  /** Sync once. Pass `since` to continue; omit it for the initial snapshot. */
  sync(opts = {}) {
    return call(
      sync_exports.once(this.gleam, optionOf(opts.since), opts.timeoutMs ?? 3e4),
      syncResult
    );
  }
  messages(roomId, opts = {}) {
    const dir = opts.direction === "forward" ? new matrix_exports.Forward() : new matrix_exports.Backward();
    return call(
      matrix_exports.messages(this.gleam, roomId, dir, optionOf(opts.from), opts.limit ?? 20),
      (m) => ({ events: arrayOf(m.events, event), next: opt(m.next) })
    );
  }
  state(roomId) {
    return call(matrix_exports.state(this.gleam, roomId), (l) => arrayOf(l, event));
  }
  context(roomId, eventId, limit = 10) {
    return call(matrix_exports.context(this.gleam, roomId, eventId, limit), (c) => {
      const anchor = opt(c.event);
      return {
        event: anchor ? event(anchor) : null,
        before: arrayOf(c.before, event),
        after: arrayOf(c.after, event),
        state: arrayOf(c.state, event),
        start: opt(c.start),
        end: opt(c.end)
      };
    });
  }
  relations(roomId, eventId, opts = {}) {
    return call(
      matrix_exports.relations(
        this.gleam,
        roomId,
        eventId,
        optionOf(opts.relType),
        optionOf(opts.from),
        opts.limit ?? 50
      ),
      (r) => ({
        events: arrayOf(r.events, event),
        nextBatch: opt(r.next_batch),
        prevBatch: opt(r.prev_batch)
      })
    );
  }
  search(opts) {
    return call(
      matrix_exports.search(
        this.gleam,
        opts.term,
        opts.orderBy ?? "recent",
        opts.context ?? 0,
        optionOf(opts.from)
      ),
      (s) => ({
        count: s.count,
        results: arrayOf(s.results, (r) => ({
          rank: r.rank,
          event: event(r.event),
          before: arrayOf(r.before, event),
          after: arrayOf(r.after, event)
        })),
        highlights: arrayOf(s.highlights),
        nextBatch: opt(s.next_batch)
      })
    );
  }
  // -- account data --
  accountData(eventType) {
    return call(matrix_exports.account_data(this.gleam, eventType));
  }
  setAccountData(eventType, content) {
    return call(matrix_exports.set_account_data(this.gleam, eventType, toGleamJson(content)));
  }
  roomAccountData(roomId, eventType) {
    return call(matrix_exports.room_account_data(this.gleam, roomId, eventType));
  }
  setRoomAccountData(roomId, eventType, content) {
    return call(
      matrix_exports.set_room_account_data(this.gleam, roomId, eventType, toGleamJson(content))
    );
  }
  // -- presence --
  setTyping(roomId, typing) {
    return call(matrix_exports.set_typing(this.gleam, roomId, typing));
  }
  markRead(roomId, eventId) {
    return call(matrix_exports.mark_read(this.gleam, roomId, eventId));
  }
  // -- profile --
  profile(userId) {
    return call(matrix_exports.profile(this.gleam, userId), (p) => ({
      displayName: opt(p.display_name),
      avatar: opt(p.avatar)
    }));
  }
  setDisplayName(name) {
    return call(matrix_exports.set_display_name(this.gleam, name));
  }
  setAvatarUrl(mxcUri) {
    return call(matrix_exports.set_avatar_url(this.gleam, mxcUri));
  }
  // -- media --
  /** Upload bytes, returning the `mxc://` URI. */
  upload(contentType, filename, data2) {
    return call(matrix_exports.upload(this.gleam, contentType, filename, bitArrayOf(data2)));
  }
  /** Download the bytes behind an `mxc://` URI. */
  download(mxcUri) {
    return call(matrix_exports.download(this.gleam, mxcUri), bytesOf2);
  }
  sendFile(roomId, filename, contentType, data2) {
    return call(matrix_exports.send_file(this.gleam, roomId, filename, contentType, bitArrayOf(data2)));
  }
  sendImage(roomId, filename, contentType, width, height, data2) {
    return call(
      matrix_exports.send_image(this.gleam, roomId, filename, contentType, width, height, bitArrayOf(data2))
    );
  }
  // -- discovery --
  devices() {
    return call(
      matrix_exports.devices(this.gleam),
      (l) => arrayOf(l, (d) => ({
        deviceId: d.device_id,
        displayName: opt(d.display_name),
        lastSeenIp: opt(d.last_seen_ip),
        lastSeenTs: opt(d.last_seen_ts)
      }))
    );
  }
  capabilities() {
    return call(matrix_exports.capabilities(this.gleam));
  }
  mediaConfig() {
    return call(matrix_exports.media_config(this.gleam));
  }
  hierarchy(spaceId, opts = {}) {
    return call(
      matrix_exports.hierarchy(this.gleam, spaceId, optionOf(opts.from), opts.limit ?? 50),
      (h) => ({
        rooms: arrayOf(h.rooms, (r) => ({
          roomId: r.room_id,
          name: opt(r.name),
          topic: opt(r.topic),
          canonicalAlias: opt(r.canonical_alias),
          numJoinedMembers: r.num_joined_members,
          roomType: opt(r.room_type)
        })),
        nextBatch: opt(h.next_batch)
      })
    );
  }
  // -- escape hatch --
  /** Call any Client-Server endpoint the wrapper does not cover. */
  request(httpMethod, path, opts = {}) {
    const query = gleamList(Object.entries(opts.query ?? {}));
    const body = opts.body === void 0 ? optionOf(void 0) : optionOf(toGleamJson(opts.body));
    return call(api_exports.request(this.gleam, method(httpMethod), path, query, body));
  }
};
var raw = raw_exports;
export {
  MatrixClient,
  MatrixError,
  raw
};

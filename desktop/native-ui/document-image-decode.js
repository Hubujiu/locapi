import { decode as decodePNG } from "fast-png";
import { Unzlib } from "fflate";
import decodeJPEG from "jpeg-js/lib/decoder.js";

function boundedPNG(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  // Allow for 16-bit RGBA, row filters and interlaced padding.
  const maxScanBytes = width * height * 8 + height * 14;
  const output = new Uint8Array(bytes.length);
  output.set(bytes.subarray(0, 8));
  let written = 8;
  let scanBytes = 0;
  let seenData = false;
  const inflate = new Unzlib((chunk) => {
    scanBytes += chunk.length;
    if (scanBytes > maxScanBytes) throw Error("PNG image data exceeds dimensions");
  });
  for (let offset = 8; offset + 12 <= bytes.length; ) {
    const size = view.getUint32(offset);
    const end = offset + 12 + size;
    if (end > bytes.length) break;
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (type === "IHDR" && (offset !== 8 || size !== 13))
      throw Error("Invalid PNG image header");
    if (type === "IDAT") {
      seenData = true;
      // Limit the output allocation of any individual inflate call.
      for (let start = offset + 8; start < end - 4; start += 512)
        inflate.push(bytes.subarray(start, Math.min(start + 512, end - 4)));
    }
    // The pixel decoder does not need compressed ancillary metadata.
    if ((bytes[offset + 4] & 32) === 0 || type === "tRNS") {
      output.set(bytes.subarray(offset, end), written);
      written += end - offset;
    }
    if (type === "IEND" && size === 0 && seenData && end === bytes.length) {
      inflate.push(new Uint8Array(0), true);
      return output.subarray(0, written);
    }
    offset = end;
  }
  throw Error("Incomplete PNG image");
}

// File size and dimensions have already been checked by inlineImageURI.
export function decodeDocumentImage(bytes, mime) {
  if (mime === "image/png") {
    decodePNG(boundedPNG(bytes), { checkCrc: true });
  } else {
    decodeJPEG(bytes, {
      useTArray: true,
      formatAsRGBA: false,
      tolerantDecoding: false,
      maxResolutionInMP: 16,
      maxMemoryUsageInMB: 256,
    });
  }
}

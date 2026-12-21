import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

// Synthetic room illustrations for isolated samples and integration tests.
export async function samplePhotos(tx, unitId, uploaderId, dir) {
  await mkdir(dir, { recursive: true });
  const ids = [];
  for (const [sortOrder, color] of [
    "#297c75",
    "#b66f45",
    "#35567a",
  ].entries()) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640">
<rect width="960" height="640" fill="#f5eee3"/><path d="M0 448H960V640H0Z" fill="#d4ae82"/>
<g transform="translate(${[0, 335, 115][sortOrder]} 0)">
<rect x="100" y="65" width="340" height="270" rx="4" fill="#fff"/>
<rect x="112" y="78" width="316" height="244" fill="#bfe2ed"/><circle cx="355" cy="129" r="29" fill="#fff7ca"/>
<path d="M112 279L226 198L336 270L428 222V322H112Z" fill="#7ca99c"/>
<path d="M270 68V330M110 195H430" stroke="#fff" stroke-width="10"/></g>
<rect x="90" y="370" width="474" height="171" rx="13" fill="#895936"/>
<rect x="90" y="410" width="486" height="95" rx="23" fill="white"/>
<rect x="115" y="386" width="138" height="47" rx="18" fill="#e5ddcf"/>
<path d="M264 409H557Q583 409 583 440V515H264Z" fill="${color}"/>
<path d="M651 522V380H874V522M637 380H888" fill="none" stroke="#80502e" stroke-width="14"/>
<path d="M816 375V302" stroke="#333" stroke-width="6"/><path d="M797 287H836L851 328H781Z" fill="${color}"/>
<text x="906" y="596" text-anchor="end" font-family="sans-serif" font-size="25" fill="#52351e">DEMO / 0${sortOrder + 1}</text></svg>`;
    const bytes = await sharp(Buffer.from(svg)).webp().toBuffer();
    const storageKey = randomUUID() + ".webp";
    await writeFile(join(dir, storageKey), bytes, { flag: "wx", mode: 0o600 });
    const { id } = await tx.mediaAsset.create({
      data: {
        storageKey,
        uploaderId,
        mimeType: "image/webp",
        width: 960,
        height: 640,
        sizeBytes: BigInt(bytes.length),
      },
    });
    await tx.unitMedia.create({
      data: { unitId, mediaId: id, sortOrder, isCover: sortOrder === 0 },
    });
    ids.push(id);
  }
  return ids;
}

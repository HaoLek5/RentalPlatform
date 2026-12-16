import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";

export abstract class ImageStore {
  abstract put(key: string, data: Buffer): Promise<void>;
  abstract get(key: string): Promise<Buffer>;
  abstract remove(key: string): Promise<void>;
}
@Injectable()
export class LocalImageStore extends ImageStore {
  private root = resolve(
    process.env.PRIVATE_MEDIA_DIR ||
      join(__dirname, "../../../../../.local/media"),
  );
  private file(key: string) {
    if (!/^[a-f0-9-]{36}\.webp$/.test(key))
      throw new NotFoundException("Không tìm thấy ảnh.");
    return join(this.root, key);
  }
  async put(key: string, data: Buffer) {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    await writeFile(this.file(key), data, { flag: "wx", mode: 0o600 });
  }
  async get(key: string) {
    try {
      return await readFile(this.file(key));
    } catch {
      throw new NotFoundException("Không tìm thấy ảnh.");
    }
  }
  async remove(key: string) {
    try {
      await unlink(this.file(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }
}

export async function encodePhoto(buffer: Buffer) {
  try {
    const image = sharp(buffer, {
      failOn: "warning",
      limitInputPixels: 40000000,
    });
    const meta = await image.metadata();
    if (
      !["jpeg", "png", "webp"].includes(meta.format ?? "") ||
      (meta.pages ?? 1) > 1
    )
      throw Error();
    // Decode pixels, honor the original orientation and discard all embedded metadata.
    return await image
      .rotate()
      .resize({
        width: 2560,
        height: 2560,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new BadRequestException(
      "Cần ảnh tĩnh JPEG, PNG hoặc WebP hợp lệ, tối đa 40 triệu điểm ảnh.",
    );
  }
}

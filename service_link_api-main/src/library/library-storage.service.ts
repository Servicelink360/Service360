import { Injectable, Logger } from '@nestjs/common';
import { S3, Endpoint } from 'aws-sdk';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import { dirname, join, normalize, resolve, sep } from 'path';
import config from '../config';
import { getPrivateRoot } from '../paths';

@Injectable()
export class LibraryStorageService {
  private readonly logger = new Logger(LibraryStorageService.name);

  usesS3(): boolean {
    const force = String(process.env.LIBRARY_USE_S3 ?? '').trim().toLowerCase();
    const configured = !!(config.S3_BUCKET && config.S3_ACCESS_KEY && config.S3_SECRET_ACCCESS);
    if (force === 'true' || force === '1') return configured;
    if (force === 'false' || force === '0') return false;
    const mode = String(process.env.MODE ?? '').trim().toUpperCase();
    if (mode === 'DEV') return false;
    return configured;
  }

  checksum(buffer: Buffer): string {
    return createHash('sha256').update(buffer).digest('hex');
  }

  async put(storageKey: string, buffer: Buffer, mimeType: string): Promise<void> {
    this.assertKey(storageKey);
    if (this.usesS3()) {
      await this.s3Put(storageKey, buffer, mimeType);
      return;
    }
    const fullPath = this.localPath(storageKey);
    await fs.mkdir(dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
  }

  async get(storageKey: string): Promise<Buffer> {
    this.assertKey(storageKey);
    if (this.usesS3()) return this.s3Get(storageKey);
    return fs.readFile(this.localPath(storageKey));
  }

  async delete(storageKey: string): Promise<void> {
    this.assertKey(storageKey);
    if (this.usesS3()) {
      await this.s3Delete(storageKey);
      return;
    }
    try {
      await fs.unlink(this.localPath(storageKey));
    } catch (error: any) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }

  private assertKey(storageKey: string): void {
    if (!/^library\/\d+\/[a-zA-Z0-9._-]+$/.test(storageKey)) {
      throw new Error('Invalid storage key');
    }
  }

  private localPath(storageKey: string): string {
    const root = resolve(getPrivateRoot(), 'library');
    const full = resolve(root, storageKey.replace(/^library\//, ''));
    const normalizedRoot = normalize(root + sep);
    if (!normalize(full).startsWith(normalizedRoot)) {
      throw new Error('Invalid storage path');
    }
    return full;
  }

  private client(): S3 {
    return new S3({
      endpoint: new Endpoint(config.S3_URL),
      accessKeyId: config.S3_ACCESS_KEY,
      secretAccessKey: config.S3_SECRET_ACCCESS,
      s3ForcePathStyle: false,
    });
  }

  private s3Put(storageKey: string, buffer: Buffer, mimeType: string): Promise<void> {
    const req = this.client().putObject({
      Bucket: config.S3_BUCKET,
      Key: storageKey,
      Body: buffer,
      ContentType: mimeType || 'application/octet-stream',
      ACL: 'private',
    });
    return new Promise((resolvePromise, reject) => {
      req.send((err: Error) => (err ? reject(err) : resolvePromise()));
    });
  }

  private s3Get(storageKey: string): Promise<Buffer> {
    const req = this.client().getObject({
      Bucket: config.S3_BUCKET,
      Key: storageKey,
    });
    return new Promise((resolvePromise, reject) => {
      req.send((err: Error, data: any) => {
        if (err) reject(err);
        else resolvePromise(Buffer.from(data?.Body || []));
      });
    });
  }

  private s3Delete(storageKey: string): Promise<void> {
    const req = this.client().deleteObject({
      Bucket: config.S3_BUCKET,
      Key: storageKey,
    });
    return new Promise((resolvePromise, reject) => {
      req.send((err: Error) => {
        if (err) {
          this.logger.warn(`Library storage delete failed for ${storageKey}`);
          reject(err);
        } else resolvePromise();
      });
    });
  }
}

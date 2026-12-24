import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

let cachedClient: S3Client | null = null;

function clean(value: string | undefined): string {
  return value?.trim() || "";
}

export function isR2Configured(): boolean {
  return Boolean(
    clean(process.env.R2_ACCOUNT_ID)
    && clean(process.env.R2_ACCESS_KEY_ID)
    && clean(process.env.R2_SECRET_ACCESS_KEY)
    && clean(process.env.R2_BUCKET_NAME),
  );
}

function getR2Client(): S3Client {
  if (cachedClient) return cachedClient;

  const accountId = clean(process.env.R2_ACCOUNT_ID);
  const accessKeyId = clean(process.env.R2_ACCESS_KEY_ID);
  const secretAccessKey = clean(process.env.R2_SECRET_ACCESS_KEY);

  cachedClient = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return cachedClient;
}

function publicBucket(): string {
  return clean(process.env.R2_BUCKET_NAME);
}

function privateBucket(): string {
  return clean(process.env.R2_PRIVATE_BUCKET_NAME) || publicBucket();
}

export function r2PublicUrl(key: string): string {
  const base = clean(process.env.R2_PUBLIC_URL).replace(/\/+$/, "");
  if (base) {
    return `${base}/${key.replace(/^\/+/, "")}`;
  }
  return `/uploads/${key.replace(/^\/+/, "")}`;
}

export async function r2PutObject(
  key: string,
  body: Buffer | string,
  contentType: string,
  options?: { isPrivate?: boolean },
): Promise<void> {
  const bucket = options?.isPrivate ? privateBucket() : publicBucket();
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

export async function r2GetObject(
  key: string,
  options?: { isPrivate?: boolean },
): Promise<{ bytes: Buffer; contentType?: string } | null> {
  const bucket = options?.isPrivate ? privateBucket() : publicBucket();
  try {
    const res = await getR2Client().send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
    if (!res.Body) return null;
    const arrayBuffer = await res.Body.transformToByteArray();
    return {
      bytes: Buffer.from(arrayBuffer),
      contentType: res.ContentType,
    };
  } catch (error: unknown) {
    if (
      typeof error === "object"
      && error !== null
      && "name" in error
      && (error.name === "NoSuchKey" || error.name === "NotFound")
    ) {
      return null;
    }
    throw error;
  }
}

export async function r2HeadObject(
  key: string,
  options?: { isPrivate?: boolean },
): Promise<boolean> {
  const bucket = options?.isPrivate ? privateBucket() : publicBucket();
  try {
    await getR2Client().send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export async function r2DeleteObject(
  key: string,
  options?: { isPrivate?: boolean },
): Promise<void> {
  const bucket = options?.isPrivate ? privateBucket() : publicBucket();
  await getR2Client().send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}

export async function r2ListKeys(
  prefix: string,
  options?: { isPrivate?: boolean },
): Promise<string[]> {
  const bucket = options?.isPrivate ? privateBucket() : publicBucket();
  const res = await getR2Client().send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
    }),
  );
  return (res.Contents || [])
    .map((item) => item.Key || "")
    .filter(Boolean)
    .sort();
}

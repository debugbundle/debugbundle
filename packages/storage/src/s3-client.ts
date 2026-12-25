import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetBucketVersioningCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { readBoundedS3Object } from "./s3-bounded-read.js";
import { z } from "zod";

import type {
  CreateS3ObjectStoreClientInput,
  ObjectStoreClient,
  ObjectStorePrefixDeleter,
  ObjectStorePutInput,
  ObjectStoreReadInput,
  ObjectStoreReader
} from "./types.js";

function toNodeBuffer(body: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(body)) {
    return Promise.resolve(body);
  }

  if (body !== null && typeof body === "object" && "transformToByteArray" in body) {
    const transform = body.transformToByteArray as (() => Promise<Uint8Array>) | undefined;
    if (transform !== undefined) {
      return transform().then((value) => Buffer.from(value));
    }
  }

  throw new Error("unsupported_s3_body");
}

export function createS3ObjectStoreClient(
  input: CreateS3ObjectStoreClientInput
): ObjectStoreClient &
  ObjectStoreReader &
  ObjectStorePrefixDeleter &
  Required<Pick<ObjectStorePrefixDeleter, "deletePrefixPage">> {
  const s3 = new S3Client({
    endpoint: input.endpoint,
    region: input.region,
    forcePathStyle: input.forcePathStyle ?? true,
    credentials: {
      accessKeyId: input.accessKeyId,
      secretAccessKey: input.secretAccessKey
    }
  });

  let unversionedVerifiedUntil = 0;
  async function deleteKeys(keys: string[], signal?: AbortSignal): Promise<void> {
    const result = await s3.send(
      new DeleteObjectsCommand({
        Bucket: input.bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true }
      }),
      signal === undefined ? undefined : { abortSignal: signal }
    );
    if ((result?.Errors?.length ?? 0) > 0) throw new Error("s3_batch_delete_incomplete");
  }

  return {
    async putObject(request: ObjectStorePutInput): Promise<void> {
      const signal =
        request.timeoutMs === undefined
          ? undefined
          : AbortSignal.timeout(z.number().int().min(100).max(60000).parse(request.timeoutMs));
      const isCustomLocalEndpoint =
        typeof input.endpoint === "string" &&
        input.endpoint.trim().length > 0 &&
        !/amazonaws\.com/i.test(input.endpoint);
      const command = new PutObjectCommand({
        Bucket: input.bucket,
        Key: request.key,
        Body: request.body,
        ContentType: request.contentType,
        ContentEncoding: request.contentEncoding,
        ...(isCustomLocalEndpoint ? {} : { ServerSideEncryption: "AES256" })
      });
      if (signal === undefined) await s3.send(command);
      else await s3.send(command, { abortSignal: signal });
    },

    async deleteObject(request): Promise<void> {
      const signal =
        request.timeoutMs === undefined
          ? undefined
          : AbortSignal.timeout(z.number().int().min(100).max(60000).parse(request.timeoutMs));
      try {
        const command = new DeleteObjectCommand({
          Bucket: input.bucket,
          Key: request.key
        });
        if (signal === undefined) await s3.send(command);
        else await s3.send(command, { abortSignal: signal });
      } catch (error) {
        const errorName =
          typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
        const statusCode =
          typeof error === "object" &&
          error !== null &&
          "$metadata" in error &&
          typeof error.$metadata === "object" &&
          error.$metadata !== null &&
          "httpStatusCode" in error.$metadata
            ? Number(error.$metadata.httpStatusCode)
            : NaN;

        if (errorName === "NoSuchKey" || statusCode === 404) {
          return;
        }

        throw error;
      }
    },

    async deleteObjectsByPrefix(prefix: string): Promise<void> {
      let continuationToken: string | undefined;

      do {
        const listResult = await s3.send(
          new ListObjectsV2Command({
            Bucket: input.bucket,
            Prefix: prefix,
            MaxKeys: 1000,
            ContinuationToken: continuationToken
          })
        );

        const keys = (listResult.Contents ?? [])
          .map((obj) => obj.Key)
          .filter((key): key is string => key !== undefined);

        if (keys.length > 0) await deleteKeys(keys);

        continuationToken =
          listResult.IsTruncated === true ? listResult.NextContinuationToken : undefined;
      } while (continuationToken !== undefined);
    },

    async deletePrefixPage(prefix): Promise<boolean> {
      const signal = AbortSignal.timeout(10_000);
      if (performance.now() >= unversionedVerifiedUntil) {
        const versioning = await s3.send(new GetBucketVersioningCommand({ Bucket: input.bucket }), {
          abortSignal: signal
        });
        if (versioning.Status !== undefined) throw new Error("s3_versioned_cleanup_unavailable");
        unversionedVerifiedUntil = performance.now() + 300_000;
      }
      const page = await s3.send(
        new ListObjectsV2Command({ Bucket: input.bucket, Prefix: prefix, MaxKeys: 250 }),
        { abortSignal: signal }
      );
      const keys = (page.Contents ?? []).map(({ Key }) => {
        if (Key === undefined || !Key.startsWith(prefix))
          throw new Error("s3_invalid_prefix_listing");
        return Key;
      });
      if (keys.length === 0) {
        if (page.IsTruncated) throw new Error("s3_incomplete_prefix_listing");
        return true;
      }
      await deleteKeys(keys, signal);
      return false;
    },

    async getObject(request: ObjectStoreReadInput): Promise<Buffer> {
      if (request.maxBytes !== undefined || request.timeoutMs !== undefined) {
        if (request.maxBytes === undefined) throw new Error("s3_read_bounds_required");
        return readBoundedS3Object(s3, {
          bucket: input.bucket,
          key: request.key,
          maxBytes: request.maxBytes,
          timeoutMs: request.timeoutMs
        });
      }
      let response;
      try {
        response = await s3.send(
          new GetObjectCommand({
            Bucket: input.bucket,
            Key: request.key
          })
        );
      } catch (error) {
        const errorName =
          typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
        const statusCode =
          typeof error === "object" &&
          error !== null &&
          "$metadata" in error &&
          typeof error.$metadata === "object" &&
          error.$metadata !== null &&
          "httpStatusCode" in error.$metadata
            ? Number(error.$metadata.httpStatusCode)
            : NaN;

        if (errorName === "NoSuchKey" || statusCode === 404) {
          throw new Error("s3_object_not_found");
        }

        throw error;
      }

      if (response.Body === undefined) {
        throw new Error("s3_object_not_found");
      }

      return toNodeBuffer(response.Body);
    }
  };
}

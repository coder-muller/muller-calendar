import { S3Client } from "@aws-sdk/client-s3"

import { getEnv } from "../env"

let client: S3Client | undefined

/** Created on first use so importing this module never reads env. */
export function r2() {
  const env = getEnv()
  client ??= new S3Client({
    region: "auto",
    endpoint: r2Origin(env.R2_ACCOUNT_ID),
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  })
  return client
}

export function r2Bucket() {
  return getEnv().R2_BUCKET
}

/** Where the browser PUTs uploads (the CSP `connect-src` needs it). */
export function r2Origin(accountId: string) {
  return `https://${accountId}.r2.cloudflarestorage.com`
}

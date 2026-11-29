/** Minimal serverless runtime shape; API routes only read server environment configuration. */
declare const process: {
  env: Record<string, string | undefined>
}

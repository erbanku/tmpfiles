export type AppEnv = Env & {
  REPORT_KEY?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  PUBLIC_ORIGIN?: string;
};

export type FileRow = {
  id: string;
  name: string;
  size: number;
  content_type: string;
  created_at: number;
  expires_at: number;
  delete_token_hash: string;
  source: string;
  downloads: number;
  object_key?: string;
};

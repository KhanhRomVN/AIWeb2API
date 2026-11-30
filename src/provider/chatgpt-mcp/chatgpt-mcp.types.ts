/**
 * ------------------------------------------------------------------
 * ChatGPT MCP Types
 * ------------------------------------------------------------------
 * Type definitions cho provider ChatGPT MCP.
 *
 * Main exports:
 * - ChatgptMcpSession   : Session browser (CDP) của 1 account
 * - ChatgptMcpBinding   : Binding account -> project/conversation hiện tại
 * - ChatgptMcpLoginResult : Kết quả login
 * ------------------------------------------------------------------
 */

// ─── Session ─────────────────────────────────────────────────────────

export interface ChatgptMcpSession {
  accountId: string;
  userDataDir: string;
  profileDirectory?: string;
}

// ─── Binding ─────────────────────────────────────────────────────────

/** Gắn account ChatGPT với project đang chạy để MCP gateway route tool call. */
export interface ChatgptMcpBinding {
  accountId: string;
  projectId?: string;
  conversationId?: string;
  updatedAt: number;
}

// ─── Login ───────────────────────────────────────────────────────────

export interface ChatgptMcpLoginResult {
  user_data_dir?: string;
}
import { Message } from './message.types';

export interface SendMessageOptions {
  credential: string;
  provider_id: string;
  accountId?: string;
  model: string;
  messages: Message[];
  conversationId?: string;
  parent_message_id?: string;
  search?: boolean;
  ref_file_ids?: Array<
    | string
    | {
        file_id: string;
        url: string;
        type?: string;
        name?: string;
        file_type?: string;
        showType?: string;
        file_class?: string;
      }
  >;
  thinking?: boolean;
  // Edit message support
  edit_message_id?: string; // ID của message cần edit (fid trong Qwen)
  user_action?: 'chat' | 'edit'; // Action type: chat (mới), edit (sửa nội dung hoặc regenerate)
  message_fid?: string; // Pre-generated fid for normal chat (Qwen) to ensure UI/server UUID match
  onContent: (chunk: string) => void;
  onThinking?: (chunk: string) => void;
  onMetadata?: (meta: any) => void;
  onDone: () => void;
  onError: (err: any) => void;
  onRaw?: (data: string) => void;
  onSessionCreated?: (sessionId: string) => void;
  /**
   * Được gọi khi provider rotate credential (ví dụ DeepSeek check_device trả token mới).
   * Caller (service layer) chịu trách nhiệm persist credential mới vào DB.
   */
  onCredentialRotated?: (newCredential: string) => void | Promise<void>;
}

export interface McpSessionStartInput {
  email: string;
  profileFolder?: string;
  projectId?: string;
}

export interface McpSessionCapability {
  start(input: McpSessionStartInput): Promise<unknown>;
  isAlive(accountId: string): Promise<boolean>;
  open(account: { id: string; user_data_dir: string }): Promise<void>;
}

export interface Provider {
  name: string;
  mcpSession?: McpSessionCapability;
  handleMessage(options: SendMessageOptions): Promise<void>;
  uploadFile?(
    credential: string,
    file: any,
    conversationId?: string,
  ): Promise<any>;
  getModels?(credential: string, accountId?: string): Promise<any[]>;
  login?(options?: any): Promise<any>;
  getUserProfile?(credential: string): Promise<{ email: string | null }>;
  refreshToken?(refreshToken: string): Promise<any>;
  getUsage?(
    credential: string,
  ): Promise<{ usage: number; resetUsageAt: string | null }>;
  proxyHandler?: any;
}

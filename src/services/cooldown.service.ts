/**
 * ------------------------------------------------------------------
 * Cooldown Service
 * ------------------------------------------------------------------
 * Quản lý thời gian chờ bắt buộc giữa các request gửi lên Upstream AI.
 * Đọc cooldown của từng provider từ ../provider/cooldowns.ts.
 * ------------------------------------------------------------------
 */

import { PROVIDER_CONSTANTS } from '../provider/cooldowns';

// Map lưu trữ timestamp (ms) của lần request gần nhất cho mỗi key.
const lastRequestTimestamps = new Map<string, number>();

const registry: Record<string, number> = PROVIDER_CONSTANTS;

async function getCooldownMs(providerId: string): Promise<number> {
  const value = registry[providerId];
  if (value === undefined || value <= 0) {
    return 0;
  }

  return value;
}

/**
 * Chờ cho đến khi đủ thời gian cooldown kể từ lần request trước đó.
 *
 * @param key - Khóa duy nhất để track cooldown (ví dụ: accountId).
 * @param providerId - ID của provider để tra cứu cấu hình cooldown.
 */
export async function waitForProviderCooldown(
  key: string,
  providerId: string,
): Promise<void> {
  const cooldownMs = await getCooldownMs(providerId);

  // Nếu provider chưa được đăng ký hoặc cooldown <= 0 -> Bỏ qua
  if (!cooldownMs || cooldownMs <= 0) {
    return;
  }

  const now = Date.now();
  const lastTime = lastRequestTimestamps.get(key) || 0;
  const elapsed = now - lastTime;
  if (elapsed < cooldownMs) {
    const waitTime = cooldownMs - elapsed;
    await new Promise((resolve) => setTimeout(resolve, waitTime));
  }

  // Cập nhật lại thời điểm request hiện tại vừa bắt đầu/chờ xong
  lastRequestTimestamps.set(key, Date.now());
}

export function markProviderRequestFinished(key: string): void {
  lastRequestTimestamps.set(key, Date.now());
}

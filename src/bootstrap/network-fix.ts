/**
 * Network Fix (side-effect module)
 * ------------------------------------------------------------------
 * Node 20+ bật `autoSelectFamily` (Happy Eyeballs): thử song song IPv4 và
 * IPv6. Trên mạng không có route IPv6 (phổ biến ở VN), IPv6 fail ngay với
 * ENETUNREACH và kết thúc cả attempt trước khi IPv4 kịp kết nối → ETIMEDOUT.
 * `dns.setDefaultResultOrder('ipv4first')` KHÔNG đủ (đã kiểm chứng), phải
 * tắt autoSelectFamily. Import module này ở đầu entry để áp dụng cho mọi
 * đường vào (kể cả khi `startBackend()` được import từ extension).
 * ------------------------------------------------------------------
 */
import * as dns from 'dns';
import * as net from 'net';

try {
  if (typeof (net as any).setDefaultAutoSelectFamily === 'function') {
    (net as any).setDefaultAutoSelectFamily(false);
  }
} catch {
  // Node cũ không có API này — bỏ qua an toàn.
}
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

/**
 * Nạp biến môi trường từ `.env` gốc. Phải được import đầu tiên
 * (side-effect import) trước mọi module đọc `process.env`.
 */
import dotenv from 'dotenv';
import { ENV_FILE } from '../config/paths';

dotenv.config({ path: ENV_FILE });

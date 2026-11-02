/**
 * ------------------------------------------------------------------
 * Jev Constants
 * ------------------------------------------------------------------
 * Constant của model Jev (decision model). Jev là MODEL, không gắn với
 * provider nào: nhiều provider có thể cung cấp cùng model này.
 *
 * Main exports:
 * - MODEL_JEV_* / DEFAULT_MODEL_ID
 * - MODEL_CONTEXT_TOKENS / MODEL_STATE_TOKENS
 * ------------------------------------------------------------------
 */

export const MODEL_JEV_LATEST = 'jev-latest';
export const MODEL_JEV_PREVIEW = 'jev-preview';
export const MODEL_JEV_VERSIONED = 'jev-1.13.0';
export const DEFAULT_MODEL_ID = MODEL_JEV_LATEST;

export const MODEL_CONTEXT_TOKENS = 64000;
export const MODEL_STATE_TOKENS = 32000;
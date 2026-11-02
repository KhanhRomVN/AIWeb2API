/**
 * ------------------------------------------------------------------
 * Decision Models
 * ------------------------------------------------------------------
 * Gộp catalogue của mọi họ decision model. Thêm họ model mới: tạo
 * `models/<family>.models.ts` (getBuiltinModels / getAliasNames) rồi
 * thêm vào FAMILIES bên dưới.
 *
 * Main exports:
 * - getBuiltinModels() : Catalogue của tất cả họ model
 * - getAliasNames()    : Alias → id catalogue của tất cả họ model
 * ------------------------------------------------------------------
 */

import * as jev from './models/jev.models';
import { DecisionModelSpec } from './decision.types';

const FAMILIES = [jev];

export function getBuiltinModels(): DecisionModelSpec[] {
  return FAMILIES.flatMap((family) => family.getBuiltinModels());
}

export function getAliasNames(): Record<string, string> {
  return Object.assign({}, ...FAMILIES.map((family) => family.getAliasNames()));
}

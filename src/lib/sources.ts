import { ORDER_SOURCE_LABELS } from './format';

export const NEW_ORDER_SOURCES = [
  'threads',
  'facebook',
  'instagram',
  'zalo',
  'tiktok',
  'other',
] as const;

export type NewOrderSource = (typeof NEW_ORDER_SOURCES)[number];

export const ALL_ORDER_SOURCES = [...NEW_ORDER_SOURCES, 'unknown'] as const;

export const ORDER_SOURCE_OPTIONS = NEW_ORDER_SOURCES.map((value) => ({
  value,
  label: ORDER_SOURCE_LABELS[value],
}));

export const ALL_ORDER_SOURCE_OPTIONS = ALL_ORDER_SOURCES.map((value) => ({
  value,
  label: ORDER_SOURCE_LABELS[value],
}));

export function isNewOrderSource(value: unknown): value is (typeof NEW_ORDER_SOURCES)[number] {
  return typeof value === 'string' && (NEW_ORDER_SOURCES as readonly string[]).includes(value);
}

export function isOrderSource(value: unknown): value is (typeof ALL_ORDER_SOURCES)[number] {
  return typeof value === 'string' && (ALL_ORDER_SOURCES as readonly string[]).includes(value);
}

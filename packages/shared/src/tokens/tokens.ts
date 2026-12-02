import tokensJson from './tokens.json';

export const GRAVITAS_TOKENS = tokensJson;

export type GravitasTokens = typeof GRAVITAS_TOKENS;

export const GRAVITAS_CHART_SERIES = {
  accent: GRAVITAS_TOKENS.color.accent.primary,
  accentText: GRAVITAS_TOKENS.color.accent.text,
  grid: GRAVITAS_TOKENS.color.border.subtle,
  axis: GRAVITAS_TOKENS.color.text.muted,
  cursor: GRAVITAS_TOKENS.color.canvas.subtle,
  surface: GRAVITAS_TOKENS.color.canvas.surface,
  border: GRAVITAS_TOKENS.color.border.default,
  textPrimary: GRAVITAS_TOKENS.color.text.primary,
  status: {
    'Received': GRAVITAS_TOKENS.color.status.neutral.solid,
    'In Progress': GRAVITAS_TOKENS.color.status.info.solid,
    'Waiting for Materials': GRAVITAS_TOKENS.color.status.warning.solid,
    'Completed': GRAVITAS_TOKENS.color.status.success.solid,
    'Not Repairable': GRAVITAS_TOKENS.color.status.danger.solid,
    'Delivered': GRAVITAS_TOKENS.color.accent.primary,
    'Cancelled': GRAVITAS_TOKENS.color.status.danger.solid,
  } as Record<string, string>,
} as const;

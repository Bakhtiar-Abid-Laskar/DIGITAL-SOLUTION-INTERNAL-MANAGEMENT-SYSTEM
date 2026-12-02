import { GRAVITAS_TOKENS } from '@repairshop/shared';

const c = GRAVITAS_TOKENS.color;
const t = GRAVITAS_TOKENS.typography.scale;
const r = GRAVITAS_TOKENS.radius;
const s = GRAVITAS_TOKENS.spacing;
const m = GRAVITAS_TOKENS.motion;

export const colors = {
  // Canvas & Surfaces (Derived from GRAVITAS_TOKENS)
  background: c.canvas.base,
  backgroundAlt: c.canvas.subtle,
  surface: c.canvas.surface,
  surfaceSubtle: c.canvas.subtle,
  surfaceHover: c.canvas.hover,
  surfaceDark: c.canvas.dark,

  // Semantic Web Admin Aliases
  bgBase: c.canvas.base,
  bgSurface: c.canvas.surface,
  bgSubtle: c.canvas.subtle,
  bgHover: c.canvas.hover,
  bgDark: c.canvas.dark,

  // Text (WCAG 2.2 AA Slate Hierarchy)
  textPrimary: c.text.primary,
  textSecondary: c.text.secondary,
  textMuted: c.text.muted,
  textMutedSubtle: c.text.mutedOnSubtle,
  textInverse: c.text.inverse,

  // Status pairs (All >= 4.5:1 text on fill)
  statusReceivedBg: c.status.neutral.fill,
  statusReceivedFg: c.status.neutral.text,
  statusReceivedBorder: c.status.neutral.border,
  statusInProgressBg: c.status.info.fill,
  statusInProgressFg: c.status.info.text,
  statusInProgressBorder: c.status.info.border,
  statusCompletedBg: c.status.success.fill,
  statusCompletedFg: c.status.success.text,
  statusCompletedBorder: c.status.success.border,
  statusWaitingBg: c.status.warning.fill,
  statusWaitingFg: c.status.warning.text,
  statusWaitingBorder: c.status.warning.border,
  statusAssignedBg: c.status.neutral.fill,
  statusAssignedFg: c.status.neutral.text,
  statusUrgentBg: c.status.danger.fill,
  statusUrgentFg: c.status.danger.text,
  statusUrgentBorder: c.status.danger.border,
  statusHighBg: c.status.warning.fill,
  statusHighFg: c.status.warning.text,
  statusNormalBg: c.status.neutral.fill,
  statusNormalFg: c.status.neutral.text,
  statusPendingBg: c.status.warning.fill,
  statusPendingFg: c.status.warning.text,

  // Single Brand Accent (#4F46E5 — 6.29:1 with white)
  primary: c.accent.primary,
  accent: c.accent.primary,
  accentDark: c.accent.hover,
  accentSubtle: c.accent.subtle,
  accentText: c.accent.text,
  accentBlue: c.status.info.text,
  accentGreen: c.status.success.text,
  accentRed: c.status.danger.text,
  accentOrange: c.status.warning.text,

  // Legacy Brand Map (cleanly flattened to Gravitas tokens; no gradients/alt blues)
  brand: {
    navyDark: c.canvas.dark,
    blueBright: c.accent.primary,
    blueDeep: c.text.primary,
    blueAccent: c.accent.primary,
    buttonGradientStart: c.accent.primary,
    buttonGradientEnd: c.accent.primary,
  },
  surfaceCard: c.canvas.surface,
  surfaceInputBg: c.canvas.subtle,
  surfaceIconChip: c.accent.subtle,
  borderSubtle: c.border.subtle,
  borderControl: c.border.control,
  brandTextSecondary: c.text.secondary,

  // Nav
  navBackground: c.sidebar.bg,
  navActive: c.accent.primary,
  navInactive: c.sidebar.inactiveText,
  navTextInverse: c.sidebar.activeText,

  // Borders
  border: c.border.default,
  borderStrong: c.border.control,

  // Feedback
  success: c.status.success.text,
  successBg: c.status.success.fill,
  successBorder: c.status.success.border,
  error: c.status.danger.text,
  errorBg: c.status.danger.fill,
  errorBorder: c.status.danger.border,
  warning: c.status.warning.text,
  warningBg: c.status.warning.fill,
  warningBorder: c.status.warning.border,

  // Legacy aliases remapped to semantic tokens (eliminates rainbow tiles)
  warningAmber: c.status.warning.text,
  warningAmberBg: c.status.warning.fill,
  accentTeal: c.status.info.text,
  accentTealDim: c.status.info.fill,
  accentLightPurple: c.accent.text,
  accentLightPurpleDim: c.accent.subtle,
};

export const QUICK_ACTION_COLORS = {
  blueTile:        { bg: c.canvas.subtle,        fg: c.text.primary },
  purpleTile:      { bg: c.accent.subtle,         fg: c.accent.text },
  redTile:         { bg: c.status.danger.fill,    fg: c.status.danger.text },
  tealTile:        { bg: c.status.info.fill,      fg: c.status.info.text },
  orangeTile:      { bg: c.status.warning.fill,   fg: c.status.warning.text },
  lightPurpleTile: { bg: c.accent.subtle,         fg: c.accent.text },
  grayTile:        { bg: c.canvas.subtle,         fg: c.text.secondary },
  greenTile:       { bg: c.status.success.fill,   fg: c.status.success.text },
};

export const spacing = {
  xxs: 2,
  xs: s.xs,
  sm: s.sm,
  md: s.md,
  lg: s.lg,
  xl: 20,
  xxl: s.xl,
  xxxl: s.xxl,
  base: s.lg,
};

export const radius = {
  sm: r.sm,
  md: r.md,
  card: r.lg,
  lg: r.lg,
  sheet: r.sheet,
  pill: r.pill,
};

export const typography = {
  display:    { fontFamily: 'Inter_700Bold',    fontSize: t.display.fontSize, fontWeight: '700' as const, lineHeight: t.display.lineHeight },
  h1:         { fontFamily: 'Inter_700Bold',    fontSize: t.h1.fontSize,      fontWeight: '700' as const, lineHeight: t.h1.lineHeight },
  h2:         { fontFamily: 'Inter_700Bold',    fontSize: t.h2.fontSize,      fontWeight: '700' as const, lineHeight: t.h2.lineHeight },
  h3:         { fontFamily: 'Inter_600SemiBold',fontSize: t.h3.fontSize,      fontWeight: '600' as const, lineHeight: t.h3.lineHeight },
  body:       { fontFamily: 'Inter_400Regular', fontSize: t.body.fontSize,    fontWeight: '400' as const, lineHeight: t.body.lineHeight },
  bodyMedium: { fontFamily: 'Inter_500Medium',  fontSize: t.body.fontSize,    fontWeight: '500' as const, lineHeight: t.body.lineHeight },
  bodyBold:   { fontFamily: 'Inter_600SemiBold',fontSize: t.body.fontSize,    fontWeight: '600' as const, lineHeight: t.body.lineHeight },
  caption:    { fontFamily: 'Inter_400Regular', fontSize: t.caption.fontSize, fontWeight: '400' as const, lineHeight: t.caption.lineHeight },
  label:      { fontFamily: 'Inter_600SemiBold',fontSize: t.label.fontSize,   fontWeight: '600' as const, lineHeight: t.label.lineHeight, letterSpacing: t.label.letterSpacing, textTransform: 'uppercase' as const },
  micro:      { fontFamily: 'Inter_400Regular', fontSize: 12,                 fontWeight: '400' as const, lineHeight: 16 },
  stat:       { fontFamily: 'Inter_700Bold',    fontSize: t.stat.fontSize,    fontWeight: '700' as const, lineHeight: t.stat.lineHeight, fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
};

// Flat Gravitas Elevation (card + overlay only)
const flatCardShadow = {
  shadowColor: c.text.primary,
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.06,
  shadowRadius: 2,
  elevation: 1,
};

const flatOverlayShadow = {
  shadowColor: c.text.primary,
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.14,
  shadowRadius: 24,
  elevation: 6,
};

export const shadow = {
  card: flatCardShadow,
  overlay: flatOverlayShadow,
  medium: flatOverlayShadow,
  nav: flatCardShadow,
  fab: flatOverlayShadow,
};

export const kpiAccents = {
  total:     { fill: c.canvas.subtle,        ink: c.text.primary,         stripe: c.border.default },
  progress:  { fill: c.status.info.fill,     ink: c.status.info.text,     stripe: c.status.info.text },
  completed: { fill: c.status.success.fill,  ink: c.status.success.text,  stripe: c.status.success.text },
  urgent:    { fill: c.status.danger.fill,   ink: c.status.danger.text,   stripe: c.status.danger.text },
};

export const SPRING = {
  damping: m.mobileSpring.damping,
  stiffness: m.mobileSpring.stiffness,
  mass: m.mobileSpring.mass,
  overshootClamping: m.mobileSpring.overshootClamping,
};

export const FLAT_TAB_HEIGHT = 60;
export const BOTTOM_TAB_HEIGHT = FLAT_TAB_HEIGHT;

export const ANIM = {
  duration_fast: m.durationFast,
  duration_standard: m.durationBase,
  duration_slow: m.durationSlow,
  easing_spring: SPRING,
};

export type JobStatus = 'Received' | 'In Progress' | 'Waiting for Materials' | 'Delay for Customer Response' | 'Other' | 'Completed' | 'Not Repairable' | 'Assigned' | 'Delivered' | 'Cancelled';
export type JobStatusKey = JobStatus;

export const STATUS_CARD: Record<JobStatusKey, { fill: string; ink: string; border: string }> = {
  'Received':                   { fill: c.status.neutral.fill, ink: c.status.neutral.text, border: c.status.neutral.border },
  'In Progress':                { fill: c.status.info.fill,    ink: c.status.info.text,    border: c.status.info.border },
  'Waiting for Materials':      { fill: c.status.warning.fill, ink: c.status.warning.text, border: c.status.warning.border },
  'Delay for Customer Response':{ fill: c.status.warning.fill, ink: c.status.warning.text, border: c.status.warning.border },
  'Other':                      { fill: c.status.neutral.fill, ink: c.status.neutral.text, border: c.status.neutral.border },
  'Completed':                  { fill: c.status.success.fill, ink: c.status.success.text, border: c.status.success.border },
  'Not Repairable':             { fill: c.status.danger.fill,  ink: c.status.danger.text,  border: c.status.danger.border },
  'Assigned':                   { fill: c.status.neutral.fill, ink: c.status.neutral.text, border: c.status.neutral.border },
  'Delivered':                  { fill: c.status.info.fill,    ink: c.status.info.text,    border: c.status.info.border },
  'Cancelled':                  { fill: c.status.danger.fill,  ink: c.status.danger.text,  border: c.status.danger.border },
};

export function getStatusCard(status: string): { fill: string; ink: string; border: string } {
  return STATUS_CARD[status as JobStatusKey] ?? STATUS_CARD['Received'];
}

export type JobPriorityKey = 'Normal' | 'High' | 'Urgent';

export const PRIORITY_CARD: Record<JobPriorityKey, { fill: string; ink: string; border: string }> = {
  'Normal': { fill: c.status.neutral.fill, ink: c.status.neutral.text, border: c.status.neutral.border },
  'High':   { fill: c.status.warning.fill, ink: c.status.warning.text, border: c.status.warning.border },
  'Urgent': { fill: c.status.danger.fill,  ink: c.status.danger.text,  border: c.status.danger.border },
};

export function getPriorityCard(priority: string): { fill: string; ink: string; border: string } {
  return PRIORITY_CARD[priority as JobPriorityKey] ?? PRIORITY_CARD['Normal'];
}

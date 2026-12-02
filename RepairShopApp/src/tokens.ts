import { GRAVITAS_TOKENS } from '@repairshop/shared';

const c = GRAVITAS_TOKENS.color;
const mob = GRAVITAS_TOKENS.mobile;
const t = GRAVITAS_TOKENS.typography.scale;
const mr = mob.radius;
const ms = mob.status;
const s = GRAVITAS_TOKENS.spacing;
const m = GRAVITAS_TOKENS.motion;

export const colors = {
  // Canvas & Surfaces (Digital Solution Mobile Tinted Blue-Slate System)
  background: mob.surface.canvas,
  backgroundAlt: mob.surface.subtle,
  surface: mob.surface.card,
  surfaceSubtle: mob.surface.subtle,
  surfaceHover: mob.surface.hover,
  tintBlue: mob.surface.tintBlue,
  surfaceDark: mob.brand.navy,

  // Semantic Aliases
  bgBase: mob.surface.canvas,
  bgSurface: mob.surface.card,
  bgSubtle: mob.surface.subtle,
  bgHover: mob.surface.hover,
  bgDark: mob.brand.navy,

  // Text (WCAG 2.2 AA verified on #FFFFFF, #EEF3FB, #E8F0FE)
  textPrimary: mob.text.primary,
  textSecondary: mob.text.secondary,
  textMuted: mob.text.muted,
  textMutedSubtle: mob.text.mutedOnTint,
  textInverse: mob.text.inverse,

  // Status pairs (All >= 4.5:1 text on fill)
  statusReceivedBg: ms.received.fill,
  statusReceivedFg: ms.received.text,
  statusReceivedBorder: ms.received.border,
  statusInProgressBg: ms.inProgress.fill,
  statusInProgressFg: ms.inProgress.text,
  statusInProgressBorder: ms.inProgress.border,
  statusCompletedBg: ms.completed.fill,
  statusCompletedFg: ms.completed.text,
  statusCompletedBorder: ms.completed.border,
  statusWaitingBg: ms.waiting.fill,
  statusWaitingFg: ms.waiting.text,
  statusWaitingBorder: ms.waiting.border,
  statusDeliveredBg: ms.delivered.fill,
  statusDeliveredFg: ms.delivered.text,
  statusDeliveredBorder: ms.delivered.border,
  statusAssignedBg: ms.received.fill,
  statusAssignedFg: ms.received.text,
  statusUrgentBg: ms.danger.fill,
  statusUrgentFg: ms.danger.text,
  statusUrgentBorder: ms.danger.border,
  statusHighBg: ms.waiting.fill,
  statusHighFg: ms.waiting.text,
  statusNormalBg: ms.received.fill,
  statusNormalFg: ms.received.text,
  statusPendingBg: ms.waiting.fill,
  statusPendingFg: ms.waiting.text,

  // Digital Solution Brand Accent (#1E56CC — 6.45:1 with white)
  primary: mob.brand.blue,
  accent: mob.brand.blue,
  accentDark: mob.brand.blueDark,
  accentSubtle: mob.surface.tintBlue,
  accentText: mob.brand.blue,
  accentBlue: ms.inProgress.text,
  accentGreen: ms.completed.text,
  accentRed: ms.danger.text,
  accentOrange: ms.waiting.text,

  // Digital Solution Brand Map (Navy + Brand Blue)
  brand: {
    navyDark: mob.brand.navy,
    navyDeep: mob.brand.navyDeep,
    blue: mob.brand.blue,
    blueDark: mob.brand.blueDark,
    blueBright: mob.brand.blueBright,
    sky: mob.brand.sky,
    blueDeep: mob.brand.navyDeep,
    blueAccent: mob.brand.blue,
    buttonGradientStart: mob.brand.blueDark,
    buttonGradientEnd: mob.brand.blueBright,
  },
  surfaceCard: mob.surface.card,
  surfaceInputBg: mob.surface.subtle,
  surfaceIconChip: mob.surface.tintBlue,
  borderSubtle: mob.border.subtle,
  borderControl: mob.border.control,
  borderBlueTint: mob.border.blueTint,
  brandTextSecondary: mob.text.secondary,

  // Nav
  navBackground: mob.brand.navy,
  navActive: mob.brand.blue,
  navInactive: c.sidebar.inactiveText,
  navTextInverse: mob.text.inverse,

  // Borders
  border: mob.border.default,
  borderStrong: mob.border.control,

  // Feedback
  success: ms.completed.text,
  successBg: ms.completed.fill,
  successBorder: ms.completed.border,
  error: ms.danger.text,
  errorBg: ms.danger.fill,
  errorBorder: ms.danger.border,
  warning: ms.waiting.text,
  warningBg: ms.waiting.fill,
  warningBorder: ms.waiting.border,

  // Legacy aliases mapped cleanly to semantic category tokens
  warningAmber: ms.waiting.text,
  warningAmberBg: ms.waiting.fill,
  accentTeal: mob.category.materials.fg,
  accentTealDim: mob.category.materials.bg,
  accentLightPurple: mob.category.people.fg,
  accentLightPurpleDim: mob.category.people.bg,
};

export const categories = mob.category;

export const QUICK_ACTION_COLORS = {
  blueTile:        { bg: mob.category.jobs.bg,        fg: mob.category.jobs.fg },
  purpleTile:      { bg: mob.category.people.bg,      fg: mob.category.people.fg },
  redTile:         { bg: mob.category.financeOut.bg,  fg: mob.category.financeOut.fg },
  tealTile:        { bg: mob.category.materials.bg,   fg: mob.category.materials.fg },
  orangeTile:      { bg: mob.category.paymentsDue.bg, fg: mob.category.paymentsDue.fg },
  lightPurpleTile: { bg: mob.category.insight.bg,     fg: mob.category.insight.fg },
  grayTile:        { bg: mob.category.time.bg,        fg: mob.category.time.fg },
  greenTile:       { bg: mob.category.sales.bg,       fg: mob.category.sales.fg },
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
  sm: mr.sm,
  md: mr.md,
  card: mr.card,
  lg: mr.md,
  sheet: mr.sheet,
  pill: mr.pill,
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

// Mobile Elevation (Navy-tinted shadow for #FFFFFF cards on #EEF3FB canvas)
const flatCardShadow = {
  shadowColor: mob.brand.navy,
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.08,
  shadowRadius: 8,
  elevation: 2,
};

const flatOverlayShadow = {
  shadowColor: mob.brand.navy,
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.16,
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
  total:     { fill: mob.category.jobs.bg,      ink: mob.category.jobs.fg,      stripe: mob.brand.blue },
  progress:  { fill: ms.inProgress.fill,        ink: ms.inProgress.text,        stripe: ms.inProgress.solid },
  completed: { fill: ms.completed.fill,         ink: ms.completed.text,         stripe: ms.completed.solid },
  urgent:    { fill: ms.danger.fill,            ink: ms.danger.text,            stripe: ms.danger.solid },
};

export const SPRING = {
  damping: m.mobileSpring.damping,
  stiffness: m.mobileSpring.stiffness,
  mass: m.mobileSpring.mass,
  overshootClamping: m.mobileSpring.overshootClamping,
};

export const FLAT_TAB_HEIGHT = 60;
export const FAB_OVERHANG = 18;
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
  'Received':                   { fill: ms.received.fill,   ink: ms.received.text,   border: ms.received.border },
  'In Progress':                { fill: ms.inProgress.fill, ink: ms.inProgress.text, border: ms.inProgress.border },
  'Waiting for Materials':      { fill: ms.waiting.fill,    ink: ms.waiting.text,    border: ms.waiting.border },
  'Delay for Customer Response':{ fill: ms.waiting.fill,    ink: ms.waiting.text,    border: ms.waiting.border },
  'Other':                      { fill: ms.received.fill,   ink: ms.received.text,   border: ms.received.border },
  'Completed':                  { fill: ms.completed.fill,  ink: ms.completed.text,  border: ms.completed.border },
  'Not Repairable':             { fill: ms.danger.fill,     ink: ms.danger.text,     border: ms.danger.border },
  'Assigned':                   { fill: ms.received.fill,   ink: ms.received.text,   border: ms.received.border },
  'Delivered':                  { fill: ms.delivered.fill,  ink: ms.delivered.text,  border: ms.delivered.border },
  'Cancelled':                  { fill: ms.danger.fill,     ink: ms.danger.text,     border: ms.danger.border },
};

export function getStatusCard(status: string): { fill: string; ink: string; border: string } {
  return STATUS_CARD[status as JobStatusKey] ?? STATUS_CARD['Received'];
}

export type JobPriorityKey = 'Normal' | 'High' | 'Urgent';

export const PRIORITY_CARD: Record<JobPriorityKey, { fill: string; ink: string; border: string }> = {
  'Normal': { fill: ms.received.fill, ink: ms.received.text, border: ms.received.border },
  'High':   { fill: ms.waiting.fill,  ink: ms.waiting.text,  border: ms.waiting.border },
  'Urgent': { fill: ms.danger.fill,   ink: ms.danger.text,   border: ms.danger.border },
};

export function getPriorityCard(priority: string): { fill: string; ink: string; border: string } {
  return PRIORITY_CARD[priority as JobPriorityKey] ?? PRIORITY_CARD['Normal'];
}

import { redirect } from 'next/navigation';
import { resolveMainSiteUrl } from '@/lib/feedbackConfig';

export const dynamic = 'force-dynamic';

export default function FeedbackIndexPage() {
  redirect(resolveMainSiteUrl());
}

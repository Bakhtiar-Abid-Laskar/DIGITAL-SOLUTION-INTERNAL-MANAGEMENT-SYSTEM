import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { resolveFeedbackRequestServer } from '@/lib/feedbackServer';
import { FeedbackFormClient } from './FeedbackFormClient';

export const dynamic = 'force-dynamic';

export default async function CustomerFeedbackPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const reqHeaders = await headers();
  const resolution = await resolveFeedbackRequestServer(token, reqHeaders);

  if (resolution.state === 'invalid') {
    redirect(resolution.mainSiteUrl);
  }

  if (resolution.state === 'submitted') {
    return (
      <FeedbackFormClient
        token={token}
        initialState="submitted"
        initialJobDisplayId={resolution.jobDisplayId}
        mainSiteUrl={resolution.mainSiteUrl}
      />
    );
  }

  if (resolution.state === 'rate_limited' || resolution.state === 'error') {
    return (
      <FeedbackFormClient
        token={token}
        initialState={resolution.state}
        initialError={resolution.message}
        mainSiteUrl={resolution.mainSiteUrl}
      />
    );
  }

  return (
    <FeedbackFormClient
      token={token}
      initialState="valid"
      initialContext={resolution.context}
      mainSiteUrl={resolution.mainSiteUrl}
    />
  );
}

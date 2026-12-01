// @ts-ignore
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
// @ts-ignore
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { authorizeEdgeRequest } from '../_shared/notifications.ts';
import { sendDueFeedbackReminders } from '../_shared/feedbackRequests.ts';

declare const Deno: any;

serve(async (req: Request) => {
  try {
    const authResult = await authorizeEdgeRequest(req, ['admin']);
    if (!authResult.isAuthorized) {
      return new Response(
        JSON.stringify({ error: authResult.error || 'Unauthorized' }),
        { headers: { 'Content-Type': 'application/json' }, status: authResult.status || 401 }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'Server configuration error' }), {
        headers: { 'Content-Type': 'application/json' },
        status: 500,
      });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const result = await sendDueFeedbackReminders(supabase);

    return new Response(JSON.stringify({ success: true, ...result }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (err: any) {
    console.error('[send-feedback-reminders error]:', err?.message || err);
    return new Response(JSON.stringify({ error: 'Failed to process feedback reminders' }), {
      headers: { 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});

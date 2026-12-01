// @ts-ignore
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
// @ts-ignore
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import { sendPushNotification, authorizeEdgeRequest } from '../_shared/notifications.ts'
import { queueCustomerWhatsApp } from '../_shared/whatsappOutbox.ts'
import { buildWhatsAppMessage, WhatsAppEventType } from '../_shared/whatsappTemplates.ts'

declare const Deno: any;

serve(async (req: Request) => {

  try {
    const authResult = await authorizeEdgeRequest(req, ['admin', 'receptionist', 'technician']);
    if (!authResult.isAuthorized) {
      return new Response(JSON.stringify({ error: authResult.error || 'Unauthorized' }), {
        headers: { 'Content-Type': 'application/json' },
        status: authResult.status || 401,
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    
    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
    }

    const supabase = createClient(supabaseUrl, supabaseKey)

    const payload = await req.json()
    console.log('Received payload:', payload)
    
    if (payload.type === 'UPDATE' && payload.table === 'jobs') {
      const newJob = payload.record
      const oldJob = payload.old_record
      
      const statusChanged = newJob.status !== oldJob.status
      const techChanged = newJob.technician_id !== oldJob.technician_id

      if (!statusChanged && !techChanged) {
        return new Response(JSON.stringify({ message: 'No relevant fields changed' }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        })
      }

      // -- Branch A: Job Reassignment --
      if (techChanged && newJob.technician_id) {
        console.log(`Job ${newJob.job_code} reassigned to ${newJob.technician_id}`)
        
        const { data: newTech } = await supabase
          .from('users')
          .select('expo_push_token, name')
          .eq('id', newJob.technician_id)
          .single()
          
        if (newTech && newTech.expo_push_token) {
          // Open Question: Should the previous technician also get an "unassigned" push?
          await sendPushNotification(supabase, {
            userId: newJob.technician_id,
            pushToken: newTech.expo_push_token,
            title: 'Job Reassigned',
            body: `Job ${newJob.job_code} has been reassigned to you.`,
            data: { screen: 'JobDetail', jobId: newJob.id },
            jobId: newJob.id,
          })
        }
      }

      // -- Branch B: Status Changed --
      if (statusChanged) {
        console.log(`Job ${newJob.job_code} status changed: ${oldJob.status} -> ${newJob.status}`)

        let techName = 'Unknown Technician'
        if (newJob.technician_id) {
          const { data: tech } = await supabase.from('users').select('name').eq('id', newJob.technician_id).single()
          if (tech) techName = tech.name
        }

        const isWaitingForMaterials = newJob.status === 'Waiting for Materials'

        // 1. Notify Receptionists & Admins (including web-only users without push tokens)
        const { data: staffUsers } = await supabase
          .from('users')
          .select('id, expo_push_token, role')
          .in('role', ['admin', 'receptionist'])

        if (staffUsers && staffUsers.length > 0) {
          // Send push notifications in parallel
          await Promise.all(staffUsers.map(async (user: any) => {
            const title = isWaitingForMaterials ? 'Materials Needed' : 'Job Status Update'
            const body = isWaitingForMaterials 
              ? `Tech ${techName} needs parts for Job ${newJob.job_code}. Please check inventory.`
              : `Job ${newJob.job_code} is now ${newJob.status}.`
              
            await sendPushNotification(supabase, {
              userId: user.id,
              pushToken: user.expo_push_token,
              title: title,
              body: body,
              data: { screen: 'JobDetail', jobId: newJob.id },
              jobId: newJob.id,
            })
          }))
        }

        // 2. Notify ALL assigned Technicians
        const { data: jobTechs } = await supabase
          .from('job_technicians')
          .select('technician:users(id, expo_push_token)')
          .eq('job_id', newJob.id)
          .is('removed_at', null)

        if (jobTechs && jobTechs.length > 0) {
          const techTokens = jobTechs
            .map((jt: any) => jt.technician)
            .filter((t: any) => t && t.expo_push_token)
          
          await Promise.all(techTokens.map(async (tech: any) => {
            await sendPushNotification(supabase, {
              userId: tech.id,
              pushToken: tech.expo_push_token,
              title: 'Job Status Updated',
              body: `Job ${newJob.job_code} status is now ${newJob.status}.`,
              data: { screen: 'JobDetail', jobId: newJob.id },
              jobId: newJob.id,
            })
          }))
        }

        // 3. Automated Customer WhatsApp Notifications (never staff)
        if (newJob.customer_contact) {
          const deviceLabel = newJob.device_type_id || newJob.device_type;
          const changeStamp = newJob.status_changed_at || newJob.updated_at || '';

          if (newJob.status === 'Completed') {
            // Check if an invoice exists to include bill total and balance due
            let grandTotal: number | undefined;
            let balanceDue: number | undefined;
            try {
              const { data: inv } = await supabase
                .from('invoices')
                .select('grand_total, amount_paid')
                .eq('job_id', newJob.id)
                .maybeSingle();

              if (inv?.grand_total && Number(inv.grand_total) > 0) {
                grandTotal = Number(inv.grand_total);
                balanceDue = Math.max(0, grandTotal - Number(inv.amount_paid || 0));
              }
            } catch (_) {
              // Non-critical, continue without total
            }

            const readyMsg = buildWhatsAppMessage(WhatsAppEventType.READY_FOR_PICKUP, {
              customerName: newJob.customer_name,
              jobCode: newJob.job_code,
              device: deviceLabel,
              grandTotal,
              balanceDue,
            });

            await queueCustomerWhatsApp(supabase, {
              phone: newJob.customer_contact,
              customerName: newJob.customer_name,
              eventType: 'JOB_COMPLETED',
              messageText: readyMsg,
              jobId: newJob.id,
              dedupeKey: `job_completed:${newJob.id}:${newJob.completed_at || changeStamp}`,
            });

          } else if (newJob.status === 'Delivered') {
            // Customer collected device -> Queue Google Form Review Link (respects quiet hours)
            let reviewUrl: string | undefined;
            try {
              const { data: ws } = await supabase
                .from('whatsapp_settings')
                .select('google_review_url')
                .eq('is_active', true)
                .limit(1)
                .maybeSingle();

              if (ws?.google_review_url?.trim()) {
                reviewUrl = ws.google_review_url.trim();
              }
            } catch (_) {}

            const reviewMsg = buildWhatsAppMessage(WhatsAppEventType.REVIEW_REQUEST, {
              customerName: newJob.customer_name,
              jobCode: newJob.job_code,
              reviewUrl,
            });

            await queueCustomerWhatsApp(supabase, {
              phone: newJob.customer_contact,
              customerName: newJob.customer_name,
              eventType: 'REVIEW_REQUEST',
              messageText: reviewMsg,
              jobId: newJob.id,
              dedupeKey: `job_review:${newJob.id}`,
            });

          } else if (newJob.status === 'Waiting for Materials') {
            const partsMsg = buildWhatsAppMessage(WhatsAppEventType.JOB_WAITING_MATERIALS, {
              customerName: newJob.customer_name,
              jobCode: newJob.job_code,
              device: deviceLabel,
            });

            await queueCustomerWhatsApp(supabase, {
              phone: newJob.customer_contact,
              customerName: newJob.customer_name,
              eventType: 'JOB_STATUS_CHANGED',
              messageText: partsMsg,
              jobId: newJob.id,
              dedupeKey: `job_status:${newJob.id}:Waiting for Materials:${changeStamp}`,
            });

          } else if (newJob.status === 'In Progress') {
            const progressMsg = buildWhatsAppMessage(WhatsAppEventType.JOB_IN_PROGRESS, {
              customerName: newJob.customer_name,
              jobCode: newJob.job_code,
              device: deviceLabel,
            });

            await queueCustomerWhatsApp(supabase, {
              phone: newJob.customer_contact,
              customerName: newJob.customer_name,
              eventType: 'JOB_STATUS_CHANGED',
              messageText: progressMsg,
              jobId: newJob.id,
              dedupeKey: `job_status:${newJob.id}:In Progress:${changeStamp}`,
            });
          }
        }
      } // End of Status Changed Branch



      return new Response(JSON.stringify({ success: true, message: 'Status notifications processed' }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    return new Response(JSON.stringify({ error: 'Payload ignored' }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (error: any) {
    console.error('Edge Function Error:', error)
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { 'Content-Type': 'application/json' },
      status: 500,
    })
  }
})

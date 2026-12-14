import {
  computeOverviewInvoiceKpis,
  computeOverviewJobKpis,
  parseServerJobStatusCounts,
} from './overviewMetrics';

describe('overviewMetrics', () => {
  it('counts all jobs created today even if already completed (+1 today vs +0 open)', () => {
    const serverCounts = parseServerJobStatusCounts({
      total: 228,
      counts: {
        Received: 64,
        'In Progress': 10,
        'Waiting for Materials': 0,
        'Delay for Customer Response': 1,
        Other: 2,
        Completed: 8,
        'Not Repairable': 9,
        Delivered: 134,
      },
    });

    const kpis = computeOverviewJobKpis({
      serverCounts,
      jobsTodayCount: 1,
      openJobsTodayCount: 0,
      recentJobs: [
        { status: 'Completed', created_at: '2026-12-14T02:50:11Z' },
      ],
      isSameDay: (iso) => Boolean(iso?.startsWith('2026-12-14')),
    });

    expect(kpis.openJobs).toBe(77);
    expect(kpis.jobsToday).toBe(1);
    expect(kpis.openJobsToday).toBe(0);
    expect(kpis.receivedJobs).toBe(64);
    expect(kpis.inProgress).toBe(10);
    expect(kpis.waitingParts).toBe(0);
    expect(kpis.pausedOtherJobs).toBe(3);
    expect(kpis.readyPickup).toBe(8);
    expect(kpis.pipeline.map((s) => s.status)).toEqual([
      'Received',
      'In Progress',
      'Waiting for Materials',
      'Delay for Customer Response',
      'Other',
      'Completed',
    ]);
  });

  it('never caps unpaid invoice count to the Action Required slice(0, 3)', () => {
    const invoices = Array.from({ length: 12 }, (_, idx) => ({
      id: `inv-${idx + 1}`,
      invoice_code: `INV-2026-${idx + 1}`,
      customer_name: `Cust ${idx + 1}`,
      status: idx === 0 ? 'partial' : 'unpaid',
      grand_total: 1000,
      amount_paid: idx === 0 ? 200 : 0,
      created_at: '2026-12-10T10:00:00Z',
      paid_at: null,
    }));

    const excluded = [
      {
        id: 'inv-cancelled',
        invoice_code: 'INV-C',
        customer_name: 'Cancelled',
        status: 'cancelled',
        grand_total: 5000,
        amount_paid: 0,
        created_at: '2026-12-10T10:00:00Z',
        paid_at: null,
      },
      {
        id: 'inv-amended',
        invoice_code: 'INV-A',
        customer_name: 'Amended',
        status: 'amended',
        grand_total: 5000,
        amount_paid: 0,
        created_at: '2026-12-10T10:00:00Z',
        paid_at: null,
      },
      {
        id: 'inv-draft',
        invoice_code: 'INV-D',
        customer_name: 'Draft',
        status: 'draft',
        grand_total: 5000,
        amount_paid: 0,
        created_at: '2026-12-10T10:00:00Z',
        paid_at: null,
      },
    ];

    const res = computeOverviewInvoiceKpis([...invoices, ...excluded]);

    expect(res.unpaidCount).toBe(12);
    expect(res.pendingInvoiceRows).toHaveLength(12);
    expect(res.pendingPaymentsTotal).toBe(11800);
  });
});

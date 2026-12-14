import fs from 'node:fs';
import type { SupabaseClient } from '@supabase/supabase-js';
import puppeteer from 'puppeteer-core';
import type { OutboxRow } from './outbox.js';

const INVOICE_PDF_BUCKET = 'invoice-pdfs';
const SIGNED_URL_TTL_SECONDS = 3600; // 1 hour

// Serialize Chromium invocations strictly (max concurrency = 1) to protect Node RAM/OOM
let pdfRenderTail: Promise<void> = Promise.resolve();

function runPdfExclusive<T>(task: () => Promise<T>): Promise<T> {
  const next = pdfRenderTail.then(task, task);
  pdfRenderTail = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export interface RenderedPdfResult {
  pdfBuffer: Buffer;
  storageBucket: string;
  storagePath: string;
  signedUrl: string | null;
  fileName: string;
}

function findChromiumExecutable(): string {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    'Chromium executable not found. Set PUPPETEER_EXECUTABLE_PATH or install chromium.'
  );
}

/**
 * Renders self-contained A4 invoice HTML into a real PDF buffer via headless Chromium.
 * Enforces a strict concurrency limit of 1 so multiple PDF jobs never spike container RAM.
 */
export async function renderHtmlToPdf(html: string): Promise<Buffer> {
  return runPdfExclusive(async () => {
    const executablePath = findChromiumExecutable();
    const browser = await puppeteer.launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    });

    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load', timeout: 25_000 });
      const pdfUint8 = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
      });
      return Buffer.from(pdfUint8);
    } finally {
      await Promise.race([
        browser.close().catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
      ]);
      try {
        browser.process()?.kill('SIGKILL');
      } catch {
        // Ignore if process already exited
      }
    }
  });
}

function sanitizePdfFilename(raw: string): string {
  const cleaned = String(raw || 'Invoice')
    .replace(/[/\\:*?"<>|]/g, '-')
    .replace(/\s+/g, '_');
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

/**
 * Fetches canonical invoice HTML from generate-invoice, renders it to PDF,
 * stores it in the private `invoice-pdfs` Storage bucket, and returns a
 * short-lived signed URL alongside the PDF buffer.
 */
export async function generateAndStoreInvoicePdf(
  supabase: SupabaseClient,
  supabaseUrl: string,
  serviceRoleKey: string,
  row: OutboxRow
): Promise<RenderedPdfResult> {
  let docType: 'final' | 'receipt' | 'sale' = 'final';
  let invoiceId = row.invoice_id || undefined;
  const jobId = row.job_id || undefined;
  const saleId = row.sale_id || undefined;

  if (!invoiceId && jobId) {
    const { data: latestInv } = await supabase
      .from('invoices')
      .select('id, invoice_code, created_at')
      .eq('job_id', jobId)
      .not('status', 'in', '("cancelled","amended")')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestInv?.id) {
      invoiceId = latestInv.id;
    } else {
      docType = 'receipt';
    }
  } else if (!invoiceId && saleId) {
    docType = 'sale';
  }

  if (!invoiceId && !jobId && !saleId) {
    throw new Error('Cannot render invoice PDF: missing invoice_id, job_id, and sale_id');
  }

  const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/generate-invoice`;
  const genRes = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${serviceRoleKey}`,
    },
    body: JSON.stringify({
      docType,
      invoiceId,
      jobId,
      saleId,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!genRes.ok) {
    const errBody = await genRes.text().catch(() => '');
    throw new Error(`generate-invoice returned HTTP ${genRes.status}: ${errBody.slice(0, 200)}`);
  }

  const genJson = (await genRes.json()) as { html?: string };
  if (!genJson?.html) {
    throw new Error('generate-invoice response did not contain html');
  }

  const pdfBuffer = await renderHtmlToPdf(genJson.html);

  const fileName = sanitizePdfFilename(
    row.attachment_name || `Invoice-${invoiceId || jobId || saleId}`
  );
  const now = new Date();
  const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const storagePath = `invoices/${ym}/${fileName}`;

  const { error: uploadErr } = await supabase.storage
    .from(INVOICE_PDF_BUCKET)
    .upload(storagePath, pdfBuffer, {
      contentType: 'application/pdf',
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(`Storage upload failed: ${uploadErr.message}`);
  }

  const { data: signedData } = await supabase.storage
    .from(INVOICE_PDF_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

  return {
    pdfBuffer,
    storageBucket: INVOICE_PDF_BUCKET,
    storagePath,
    signedUrl: signedData?.signedUrl || null,
    fileName,
  };
}

/**
 * Downloads an already-stored file from private storage using authenticated service_role
 * download first (immune to short-lived URL expiry), and mints a fresh signed URL.
 */
export async function downloadPrivateInvoicePdf(
  supabase: SupabaseClient,
  storageBucket: string,
  storagePath: string
): Promise<{ pdfBuffer: Buffer; signedUrl: string | null }> {
  const [{ data: blobData, error: dlErr }, { data: signedData, error: signErr }] = await Promise.all([
    supabase.storage.from(storageBucket).download(storagePath),
    supabase.storage.from(storageBucket).createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS),
  ]);

  if (blobData && !dlErr) {
    const ab = await blobData.arrayBuffer();
    return {
      pdfBuffer: Buffer.from(ab),
      signedUrl: signedData?.signedUrl || null,
    };
  }

  if (signErr || !signedData?.signedUrl) {
    throw new Error(
      `Failed downloading stored invoice PDF (${dlErr?.message || signErr?.message || 'unknown'})`
    );
  }

  const res = await fetch(signedData.signedUrl, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    throw new Error(`Failed downloading stored invoice PDF (HTTP ${res.status})`);
  }
  const ab = await res.arrayBuffer();
  return {
    pdfBuffer: Buffer.from(ab),
    signedUrl: signedData.signedUrl,
  };
}

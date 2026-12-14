import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeExternalAttachmentUrl,
  parseSupabaseStorageObjectUrl,
} from '../dist/helpers.js';

test('parseSupabaseStorageObjectUrl parses signed, public, and authenticated Supabase storage URLs', () => {
  const signedUrl =
    'https://sssdjuxbelektszepikt.supabase.co/storage/v1/object/sign/invoice-pdfs/invoices/2026-12/DS-2026-27-0086.pdf?token=expired-jwt';
  assert.deepEqual(parseSupabaseStorageObjectUrl(signedUrl), {
    bucket: 'invoice-pdfs',
    path: 'invoices/2026-12/DS-2026-27-0086.pdf',
  });

  const publicUrl =
    'https://sssdjuxbelektszepikt.supabase.co/storage/v1/object/public/purchase-invoices/invoices/inv-1.jpg';
  assert.deepEqual(parseSupabaseStorageObjectUrl(publicUrl), {
    bucket: 'purchase-invoices',
    path: 'invoices/inv-1.jpg',
  });

  assert.equal(parseSupabaseStorageObjectUrl('https://example.com/file.pdf'), null);
  assert.equal(parseSupabaseStorageObjectUrl(''), null);
});

test('normalizeExternalAttachmentUrl converts Google Drive share links to direct download URLs', () => {
  assert.equal(
    normalizeExternalAttachmentUrl('https://drive.google.com/file/d/1a2B3c4D5e/view?usp=sharing'),
    'https://drive.google.com/uc?export=download&id=1a2B3c4D5e'
  );
  assert.equal(
    normalizeExternalAttachmentUrl('https://drive.google.com/open?id=1a2B3c4D5e'),
    'https://drive.google.com/uc?export=download&id=1a2B3c4D5e'
  );
  assert.equal(
    normalizeExternalAttachmentUrl('https://cdn.example.com/invoice.pdf'),
    'https://cdn.example.com/invoice.pdf'
  );
});

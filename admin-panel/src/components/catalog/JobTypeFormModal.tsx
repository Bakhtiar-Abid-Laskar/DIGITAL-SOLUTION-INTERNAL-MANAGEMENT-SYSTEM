"use client";

import React, { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { JobTypeItem } from '@/types/salary';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { Modal } from '../common/Modal';
import { Tag } from 'lucide-react';

interface Props {
  item: JobTypeItem | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function JobTypeFormModal({ item, onClose, onSuccess }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: item?.title || '',
    customer_charge_amount: item?.customer_charge_amount?.toString() || '0',
    technician_incentive: item?.technician_incentive?.toString() || '0',
    is_active: item ? item.is_active : true,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const title = form.title.trim();
    if (!title) {
      setError('Title is required');
      return;
    }

    const customerCharge = parseFloat(form.customer_charge_amount);
    const technicianIncentive = parseFloat(form.technician_incentive);

    if (isNaN(customerCharge) || customerCharge < 0) {
      setError('Customer charge amount must be a non-negative number');
      return;
    }
    if (isNaN(technicianIncentive) || technicianIncentive < 0) {
      setError('Technician incentive must be a non-negative number');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        title,
        customer_charge_amount: customerCharge,
        technician_incentive: technicianIncentive,
        is_active: form.is_active,
      };

      if (item) {
        const { error: err } = await supabase
          .from('job_types')
          .update(payload)
          .eq('id', item.id);
        if (err) throw new Error(err.message);
      } else {
        const { error: err } = await supabase
          .from('job_types')
          .insert(payload);
        if (err) throw new Error(err.message);
      }

      onSuccess();
    } catch (err: unknown) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Failed to save Job Type');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      size="md"
      closeOnOutsideClick={false}
      title={
        <span className="flex items-center gap-2">
          <Tag size={18} className="text-admin-accent" />
          <span>{item ? 'Edit Job Type' : 'Add New Job Type'}</span>
        </span>
      }
      footer={
        <>
          <Button variant="outline" type="button" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" form="job-type-form" disabled={loading} isLoading={loading}>
            {item ? 'Update Job Type' : 'Create Job Type'}
          </Button>
        </>
      }
    >
      <form id="job-type-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="p-3 bg-admin-urgent-bg border border-admin-urgent-border text-admin-urgent-fg rounded-md text-sm">
            {error}
          </div>
        )}

        <Input
          label="Title / Service Name *"
          type="text"
          placeholder="e.g. Screen Replacement, OS Formatting"
          value={form.title}
          onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          required
        />

        <Input
          label="Base Customer Charge (₹) *"
          type="number"
          min="0"
          step="0.01"
          placeholder="0.00"
          value={form.customer_charge_amount}
          onChange={(e) => setForm((prev) => ({ ...prev, customer_charge_amount: e.target.value }))}
          required
        />

        <Input
          label="Technician Incentive (₹)"
          type="number"
          min="0"
          step="0.01"
          placeholder="0.00"
          value={form.technician_incentive}
          onChange={(e) => setForm((prev) => ({ ...prev, technician_incentive: e.target.value }))}
          required
        />

        <div className="flex items-center gap-2.5 pt-2 min-h-[44px]">
          <input
            type="checkbox"
            id="is_active"
            checked={form.is_active}
            onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
            className="rounded border-admin-border-control text-admin-accent focus:ring-admin-accent h-4 w-4 cursor-pointer"
          />
          <label htmlFor="is_active" className="text-sm text-admin-text-primary select-none cursor-pointer">
            Active (Available in job intake dropdowns)
          </label>
        </div>
      </form>
    </Modal>
  );
}

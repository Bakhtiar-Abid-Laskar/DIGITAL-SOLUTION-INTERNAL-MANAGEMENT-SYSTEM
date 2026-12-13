'use client';

import { useRef, useState } from 'react';
import { getAttendanceDateIST, getISTDateKey, parseValidYmdDate } from '@repairshop/shared';
import { supabase } from '@/lib/supabase';
import { Payment, PaymentType } from '@/types/salary';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { Select } from '@/components/common/Select';
import { Textarea } from '@/components/common/Textarea';
import { useToast } from '@/components/common/ToastProvider';
import { AlertCircle } from 'lucide-react';

export const MANUAL_EXPENDITURE_TYPES: Array<{ value: PaymentType; label: string }> = [
  { value: 'daily_expenditure', label: 'Daily Expenditure' },
  { value: 'materials_purchase', label: 'Materials Purchase' },
  { value: 'office_development', label: 'Office Development' },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentAdminId: string | null;
  initialPayment?: Payment | null;
  onSuccess: (savedMonth: string) => void;
}

interface FieldErrors {
  type?: string;
  amount?: string;
  date?: string;
  description?: string;
  submit?: string;
}

function buildExpenseTimestampIST(ymd: string, existingPayment?: Payment | null): string {
  const todayIST = getAttendanceDateIST();
  if (existingPayment) {
    const existingYmd = getISTDateKey(existingPayment.created_at);
    if (existingYmd === ymd) {
      return existingPayment.created_at;
    }
  }
  if (ymd === todayIST) {
    return new Date().toISOString();
  }
  return new Date(`${ymd}T12:00:00.000+05:30`).toISOString();
}

export default function ExpenditureForm({
  isOpen,
  onClose,
  currentAdminId,
  initialPayment = null,
  onSuccess,
}: Props) {
  const isEditing = Boolean(initialPayment);
  const { showToast } = useToast();

  const [type, setType] = useState<PaymentType | ''>(() => {
    if (initialPayment && MANUAL_EXPENDITURE_TYPES.some((t) => t.value === initialPayment.type)) {
      return initialPayment.type;
    }
    return 'daily_expenditure';
  });
  const [amount, setAmount] = useState(() =>
    initialPayment ? Number(initialPayment.amount).toFixed(2).replace(/\.00$/, '') : ''
  );
  const [date, setDate] = useState(
    () => (initialPayment ? getISTDateKey(initialPayment.created_at) : '') || getAttendanceDateIST()
  );
  const [description, setDescription] = useState(() => initialPayment?.description || '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const validate = (): {
    valid: boolean;
    parsedAmount: number;
    validDate: string;
    trimmedDescription: string;
  } => {
    const nextErrors: FieldErrors = {};
    const validType = MANUAL_EXPENDITURE_TYPES.some((t) => t.value === type);
    if (!type || !validType) {
      nextErrors.type = 'Please select an expenditure category.';
    }

    const trimmedAmt = amount.trim();
    const parsed = Number(trimmedAmt);
    if (!trimmedAmt || !Number.isFinite(parsed) || parsed <= 0) {
      nextErrors.amount = 'Enter a valid amount greater than 0.';
    } else if (!/^\d+(\.\d{1,2})?$/.test(trimmedAmt)) {
      nextErrors.amount = 'Amount can have at most 2 decimal places.';
    } else if (parsed > 100_000_000) {
      nextErrors.amount = 'Amount exceeds maximum single entry limit.';
    }

    const validDate = parseValidYmdDate(date);
    if (!validDate) {
      nextErrors.date = 'Select a valid expense date.';
    }

    const trimmedDescription = description.trim();
    if (!trimmedDescription) {
      nextErrors.description = 'Description is required.';
    }

    setErrors(nextErrors);
    return {
      valid: Object.keys(nextErrors).length === 0,
      parsedAmount: Math.round(parsed * 100) / 100,
      validDate: validDate || '',
      trimmedDescription,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;

    const result = validate();
    if (!result.valid) return;

    savingRef.current = true;
    setSaving(true);
    setErrors((prev) => ({ ...prev, submit: undefined }));

    try {
      const createdAtIso = buildExpenseTimestampIST(result.validDate, initialPayment);
      const payload = {
        type: type as PaymentType,
        amount: result.parsedAmount,
        description: result.trimmedDescription,
        created_at: createdAtIso,
      };

      if (isEditing && initialPayment) {
        const { data: updated, error } = await supabase
          .from('payments')
          .update(payload)
          .eq('id', initialPayment.id)
          .is('source_id', null)
          .select('id')
          .single();

        if (error) throw new Error(error.message);
        if (!updated) throw new Error('Unable to update this expenditure record.');
      } else {
        const { error } = await supabase.from('payments').insert({
          ...payload,
          user_id: null,
          created_by: currentAdminId || null,
        });

        if (error) throw new Error(error.message);
      }

      onClose();
      onSuccess(result.validDate.slice(0, 7));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save expenditure.';
      setErrors((prev) => ({ ...prev, submit: message }));
      showToast(message, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const formId = 'expenditure-modal-form';

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={isEditing ? 'Edit Expenditure' : 'Add Expenditure'}
      description={
        isEditing
          ? 'Update this manual expense entry. Dates follow India Standard Time (IST).'
          : 'Record a shop expense in INR. Dates follow India Standard Time (IST).'
      }
      size="md"
      closeOnOutsideClick={false}
      footer={
        <>
          <Button variant="ghost" type="button" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form={formId} isLoading={saving} disabled={saving}>
            {isEditing ? 'Save Changes' : 'Save Expenditure'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.submit && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-admin-danger-border bg-admin-urgent-bg px-3 py-2 text-xs font-medium text-admin-urgent-fg"
          >
            <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errors.submit}</span>
          </div>
        )}

        <Select
          label="Category"
          required
          value={type}
          onChange={(e) => {
            setType(e.target.value as PaymentType | '');
            if (errors.type) setErrors((prev) => ({ ...prev, type: undefined }));
          }}
          error={errors.type}
          disabled={saving}
        >
          <option value="">Select category...</option>
          {MANUAL_EXPENDITURE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Amount (INR)"
            required
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            placeholder="e.g. 450.00"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
            }}
            error={errors.amount}
            disabled={saving}
          />

          <Input
            label="Expense Date"
            required
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
            }}
            error={errors.date}
            disabled={saving}
          />
        </div>

        <Textarea
          label="Description"
          required
          rows={3}
          placeholder="e.g. Solder wire and flux refill, shop electricity bill..."
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
            if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
          }}
          error={errors.description}
          disabled={saving}
        />
      </form>
    </Modal>
  );
}

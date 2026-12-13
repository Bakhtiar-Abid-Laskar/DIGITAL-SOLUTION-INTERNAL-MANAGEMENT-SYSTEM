import React, { useEffect, useState } from 'react';
import {
  JobMaterial,
  validateJobMaterial,
  formatCurrency,
  sanitizeNumericDraft,
  parseNumericDraft,
  normalizeNumericBlur,
} from '@repairshop/shared';
import { Card } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Trash2, Plus, ScanLine, AlertCircle, Hash } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/common/ToastProvider";
import { CameraBarcodeScannerModal } from "@/components/common/CameraBarcodeScannerModal";

interface JobMaterialsCardProps {
  jobId: string;
  job?: any;
  materials: JobMaterial[];
  newMaterial: { name: string; serialNumber: string; qty: number; unitCost: number; serialId?: string | null };
  addingMaterial: boolean;
  onUpdateMaterials: (materials: JobMaterial[]) => void;
  onUpdateNewMaterial: (payload: Partial<{ name: string; serialNumber: string; qty: number; unitCost: number; serialId?: string | null }>) => void;
  onResetNewMaterial: () => void;
  onSetAddingMaterial: (adding: boolean) => void;
  setConfirmModal: (modal: any) => void;
}

export function JobMaterialsCard({
  jobId, job, materials, newMaterial, addingMaterial,
  onUpdateMaterials, onUpdateNewMaterial, onResetNewMaterial, onSetAddingMaterial, setConfirmModal
}: JobMaterialsCardProps) {
  const { showToast } = useToast();
  const [serialError, setSerialError] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [qtyInput, setQtyInput] = useState(String(newMaterial.qty || 1));
  const [costInput, setCostInput] = useState(newMaterial.unitCost > 0 ? String(newMaterial.unitCost) : '');

  useEffect(() => {
    if (
      newMaterial.name === '' &&
      newMaterial.serialNumber === '' &&
      newMaterial.qty === 1 &&
      newMaterial.unitCost === 0
    ) {
      setQtyInput('1');
      setCostInput('');
    }
  }, [newMaterial.name, newMaterial.serialNumber, newMaterial.qty, newMaterial.unitCost]);

  const handleAddMaterial = async () => {
    const trimmedSerial = (newMaterial.serialNumber || '').trim();
    const resolvedQty = qtyInput.trim() === '' ? 0 : parseNumericDraft(qtyInput, 0);
    const resolvedCost = parseNumericDraft(costInput, 0);

    if (qtyInput.trim() === '' || resolvedQty <= 0) {
      showToast('Quantity must be greater than 0.', 'error');
      return;
    }

    const validation = validateJobMaterial({
      material_name: newMaterial.name,
      serial_number: trimmedSerial || undefined,
      quantity: resolvedQty,
      unit_cost: resolvedCost,
    });

    if (!validation.valid) {
      showToast(validation.error || "Invalid material details.", "error");
      return;
    }

    setSerialError(false);
    onSetAddingMaterial(true);
    try {
      const techId = job?.technician_id || null;
      const { error } = await supabase.from('job_materials').insert({
        job_id: jobId,
        material_name: newMaterial.name.trim(),
        serial_number: trimmedSerial || null,
        serial_id: newMaterial.serialId || null,
        quantity: newMaterial.qty,
        added_qty: newMaterial.qty,
        used_qty: newMaterial.qty,
        remaining_qty: 0,
        unit_cost: newMaterial.unitCost,
        technician_id: techId,
        checkout_status: 'checked_out',
      });
      if (error) throw error;
      
      onResetNewMaterial();
      const { data } = await supabase.from('job_materials').select('*').eq('job_id', jobId);
      if (data) onUpdateMaterials(data);
      showToast('Material added with serial number successfully', 'success');
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      onSetAddingMaterial(false);
    }
  };

  const handleDeleteMaterial = (matId: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Material',
      message: 'Are you sure you want to delete this material? This will affect the billing parts total.',
      isDestructive: true,
      onConfirm: async () => {
        const { error } = await supabase.from('job_materials').delete().eq('id', matId);
        if (error) {
          showToast(error.message, "error");
        } else {
          onUpdateMaterials(materials.filter(m => m.id !== matId));
          showToast("Material deleted", "success");
        }
        setConfirmModal(null);
      }
    });
  };

  return (
    <Card>
      <div className="p-6 border-b border-admin-border flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold leading-none tracking-tight">Materials & Parts Logged</h3>
          <p className="text-xs text-admin-text-secondary mt-1">Track parts used, serial numbers, and costs for this repair.</p>
        </div>
        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-admin-bg-subtle text-admin-text-secondary border border-admin-border">
          {materials.length} {materials.length === 1 ? 'part' : 'parts'}
        </span>
      </div>
      <div className="w-full min-w-0">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="bg-admin-bg-subtle text-admin-text-secondary border-b border-admin-border text-xs uppercase tracking-wider">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-medium w-[28%]">Material</th>
              <th scope="col" className="px-3 py-2.5 font-medium w-[20%] hidden lg:table-cell">Serial No.</th>
              <th scope="col" className="px-3 py-2.5 font-medium text-center w-[10%]">Qty</th>
              <th scope="col" className="px-3 py-2.5 font-medium text-right w-[14%]">Price</th>
              <th scope="col" className="px-3 py-2.5 font-medium text-right w-[16%]">Total</th>
              <th scope="col" className="px-3 py-2.5 font-medium text-right w-[12%]"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-admin-border">
            {materials.map(mat => (
              <tr key={mat.id} className="hover:bg-admin-bg-hover transition-colors">
                <td className="px-3 py-2.5 font-medium text-admin-text-primary min-w-0">
                  <div className="truncate" title={mat.material_name}>{mat.material_name}</div>
                  {mat.serial_number && mat.serial_number.trim() && (
                    <div className="lg:hidden text-[11px] font-mono text-admin-text-muted truncate">SN: {mat.serial_number}</div>
                  )}
                </td>
                <td className="px-3 py-2.5 hidden lg:table-cell min-w-0">
                  {mat.serial_number && mat.serial_number.trim() ? (
                    <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-admin-bg-subtle border border-admin-border/60 max-w-full">
                      <Hash size={11} className="text-admin-accent-text shrink-0" />
                      <code className="font-mono text-xs font-semibold text-admin-text-primary truncate" title={mat.serial_number}>
                        {mat.serial_number}
                      </code>
                    </div>
                  ) : (
                    <span className="text-xs text-admin-text-muted">None</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-admin-text-secondary text-center">{mat.quantity}</td>
                <td className="px-3 py-2.5 text-admin-text-secondary text-right">{formatCurrency(mat.unit_cost)}</td>
                <td className="px-3 py-2.5 font-bold text-admin-text-primary text-right">{formatCurrency(mat.total_cost)}</td>
                <td className="px-3 py-2.5 text-right">
                  <button onClick={() => handleDeleteMaterial(mat.id)} className="text-admin-danger p-1 hover:bg-admin-danger/10 hover:text-admin-danger rounded transition-colors" title="Delete" aria-label="Delete material">
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {materials.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-admin-text-secondary">
                  No materials logged for this job. Add parts below.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="bg-admin-bg-subtle/40 border-t border-admin-border p-3.5 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-7 min-w-0">
            <Input
              placeholder="Material / Part name *"
              value={newMaterial.name}
              onChange={e => onUpdateNewMaterial({ name: e.target.value })}
              className="h-9 text-sm w-full"
              aria-label="Material or Part name"
            />
          </div>
          <div className="sm:col-span-5 relative flex items-center min-w-0">
            <Input
              placeholder="Serial No. (optional)"
              value={newMaterial.serialNumber || ''}
              onChange={e => {
                setSerialError(false);
                onUpdateNewMaterial({ serialNumber: e.target.value });
              }}
              className="h-9 text-sm font-mono pr-10 w-full"
              aria-label="Serial number optional"
            />
            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              className="absolute right-2 p-1 text-admin-text-muted hover:text-admin-text-primary focus:outline-none cursor-pointer"
              title="Scan Barcode / Serial"
              aria-label="Scan Barcode or Serial"
            >
              <ScanLine size={15} />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-admin-text-secondary">Qty</span>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="1"
                value={qtyInput}
                onChange={e => {
                  const draft = sanitizeNumericDraft(e.target.value);
                  setQtyInput(draft);
                  onUpdateNewMaterial({ qty: draft === '' ? 0 : parseNumericDraft(draft, 0) });
                }}
                onBlur={() => {
                  const normalized = normalizeNumericBlur(qtyInput, { min: 1, fallback: 1, keepEmptyOnBlur: true });
                  setQtyInput(normalized.text);
                  onUpdateNewMaterial({ qty: normalized.text === '' ? 0 : normalized.value });
                }}
                className="h-9 w-20 text-sm text-center"
                aria-label="Quantity"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-admin-text-secondary">Price (₹)</span>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={costInput}
                onChange={e => {
                  const draft = sanitizeNumericDraft(e.target.value);
                  setCostInput(draft);
                  onUpdateNewMaterial({ unitCost: parseNumericDraft(draft, 0) });
                }}
                onBlur={() => {
                  const normalized = normalizeNumericBlur(costInput, { min: 0, fallback: 0, keepEmptyOnBlur: true });
                  setCostInput(normalized.text);
                  onUpdateNewMaterial({ unitCost: normalized.value });
                }}
                className="h-9 w-28 text-sm text-right"
                aria-label="Unit Price"
              />
            </div>
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <span className="font-bold text-sm text-admin-text-primary tabular-nums">
              {formatCurrency(newMaterial.qty * newMaterial.unitCost)}
            </span>
            <Button onClick={handleAddMaterial} isLoading={addingMaterial} size="sm" leftIcon={<Plus size={14} />}>
              Add Part
            </Button>
          </div>
        </div>
      </div>

      <CameraBarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={(scanned) => {
          onUpdateNewMaterial({ serialNumber: scanned });
          setSerialError(false);
          setIsScannerOpen(false);
          showToast(`Scanned serial: ${scanned}`, 'info');
        }}
      />
    </Card>
  );
}

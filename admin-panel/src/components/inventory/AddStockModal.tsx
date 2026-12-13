import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { InventoryWithProduct } from '@repairshop/shared';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { Textarea } from '../common/Textarea';
import { Modal } from '../common/Modal';

export default function AddStockModal({ 
  item, 
  onClose, 
  onSuccess 
}: { 
  item: InventoryWithProduct; 
  onClose: () => void; 
  onSuccess: () => void; 
}) {
  const [quantity, setQuantity] = useState('');
  const [rate, setRate] = useState(() => item.purchase_rate.toString());
  const [notes, setNotes] = useState('');
  const [serialNumbers, setSerialNumbers] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    const qty = Number(quantity);
    const rt = Number(rate);
    
    if (isNaN(qty) || qty <= 0) {
      setError('Quantity must be a positive number');
      return;
    }
    if (isNaN(rt) || rt < 0) {
      setError('Rate cannot be negative');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const { error: rpcErr } = await supabase.rpc('add_stock', {
        p_product_id: item.product_id,
        p_quantity: qty,
        p_rate: rt,
        p_notes: notes || 'Manual stock entry',
        p_serial_numbers: serialNumbers || null
      });

      if (rpcErr) throw new Error(rpcErr.message);

      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Failed to add stock');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={`Add Stock: ${item.products?.name || 'Item'}`}
      size="md"
      closeOnOutsideClick={false}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={loading} isLoading={loading}>
            Add Stock
          </Button>
        </>
      }
    >
      {error && (
        <div role="alert" className="mb-4 p-3 bg-admin-urgent-bg border border-admin-urgent-border text-admin-urgent-fg rounded-md text-sm">
          {error}
        </div>
      )}

      <div className="space-y-4">
        <Input
          id="field-qty"
          label="Quantity to Add *"
          type="number"
          value={quantity}
          onChange={e => setQuantity(e.target.value)}
          placeholder="e.g. 10"
        />
        <Input
          id="field-rate"
          label="Purchase Rate (₹) *"
          type="number"
          value={rate}
          onChange={e => setRate(e.target.value)}
          placeholder="0.00"
        />
        <Input
          id="field-notes"
          label="Notes (Optional)"
          type="text"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Reason for stock entry"
        />
        <Textarea
          id="field-serial"
          label="Serial Number(s) (Optional)"
          value={serialNumbers}
          onChange={e => setSerialNumbers(e.target.value)}
          placeholder="Comma or newline separated"
          rows={3}
        />
      </div>
    </Modal>
  );
}

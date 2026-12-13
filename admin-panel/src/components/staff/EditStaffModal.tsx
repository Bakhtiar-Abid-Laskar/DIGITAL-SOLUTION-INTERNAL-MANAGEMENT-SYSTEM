"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Modal } from "@/components/common/Modal";
import { supabase } from "@/lib/supabase";
import { User } from "@repairshop/shared";
import { useToast } from "@/components/common/ToastProvider";

interface EditStaffModalProps {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function EditStaffModal({ isOpen, user, onClose, onSuccess }: EditStaffModalProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<'admin' | 'receptionist' | 'technician'>("technician");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    if (user && isOpen) {
      setName(user.name || "");
      setPhone(user.phone || "");
      setRole((user.role as any) || "technician");
      setError(null);
    }
  }, [user, isOpen]);

  if (!isOpen || !user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Staff name is required.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: rpcError } = await supabase.rpc("admin_update_staff_details", {
        p_user_id: user.id,
        p_name: name.trim(),
        p_phone: phone.trim() || null,
        p_role: role,
      });

      if (rpcError) throw new Error(rpcError.message);

      showToast(data?.message || `${name.trim()} updated successfully.`, "success");
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to update staff member.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Edit Staff Member"
      description={user.email}
      size="md"
      closeOnOutsideClick={false}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" form="edit-staff-form" variant="primary" isLoading={loading}>
            Save Changes
          </Button>
        </>
      }
    >
      <form id="edit-staff-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="p-3 bg-admin-urgent-bg border border-admin-urgent-border rounded-md text-sm text-admin-urgent-fg">
            {error}
          </div>
        )}

        <Input
          label="Full Name *"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. John Doe"
          required
        />

        <Input
          label="Phone Number"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="e.g. 9876543210"
        />

        <Select
          label="Role *"
          value={role}
          onChange={(e) => setRole(e.target.value as any)}
        >
          <option value="technician">Technician</option>
          <option value="receptionist">Receptionist</option>
          <option value="admin">Administrator</option>
        </Select>
      </form>
    </Modal>
  );
}


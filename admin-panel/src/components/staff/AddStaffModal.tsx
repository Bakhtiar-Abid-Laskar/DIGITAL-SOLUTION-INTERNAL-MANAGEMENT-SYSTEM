import { useState, useReducer } from "react";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Modal } from "@/components/common/Modal";
import { supabase } from "@/lib/supabase";
import { useAppConfig } from "@/context/AppConfigContext";
import { parseEdgeFunctionError } from "@/lib/edgeFunctions";

interface AddStaffModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AddStaffModal({ isOpen, onClose, onSuccess }: AddStaffModalProps) {
  const [state, setState] = useReducer(
    (prev: any, next: any) => ({ ...prev, ...next }),
    {
      loading: false,
      error: null as string | null,
      formData: {
        name: "",
        email: "",
        phone: "",
        role: "technician",
        password: "",
      }
    }
  );

  const { loading, error, formData } = state;
  const { config } = useAppConfig();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ loading: true, error: null });

    try {
      const { data, error: functionError } = await supabase.functions.invoke('admin-create-user', {
        body: {
          email: formData.email,
          password: formData.password,
          name: formData.name,
          phone: formData.phone,
          role: formData.role
        }
      });

      if (functionError) {
        const msg = await parseEdgeFunctionError(functionError, "Failed to create staff member");
        throw new Error(msg);
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setState({ error: err.message || "An unexpected error occurred" });
    } finally {
      setState({ loading: false });
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add New Staff"
      size="md"
      closeOnOutsideClick={false}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" form="add-staff-form" disabled={loading} isLoading={loading}>
            {loading ? "Adding..." : "Add Staff"}
          </Button>
        </>
      }
    >
      <form id="add-staff-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="bg-admin-urgent-bg text-admin-urgent-fg p-3 rounded-md text-sm border border-admin-urgent-border">
            {error}
          </div>
        )}

        <Input
          id="field-wnhk8f"
          label="Full Name *"
          type="text"
          required
          value={formData.name}
          onChange={e => setState({ formData: { ...formData, name: e.target.value } })}
        />

        <Input
          id="field-z1atem"
          label="Email Address *"
          type="email"
          required
          value={formData.email}
          onChange={e => setState({ formData: { ...formData, email: e.target.value } })}
        />

        <Input
          id="field-tms2ab"
          label="Phone Number *"
          type="tel"
          required
          value={formData.phone}
          onChange={e => setState({ formData: { ...formData, phone: e.target.value } })}
        />

        <Select
          id="field-cdatle"
          label="Role"
          value={formData.role}
          onChange={e => setState({ formData: { ...formData, role: e.target.value } })}
        >
          {config.roles.map(r => (
            <option key={r.id} value={r.id}>{r.id.charAt(0).toUpperCase() + r.id.slice(1)}</option>
          ))}
        </Select>

        <Input
          id="field-ixzjsh"
          label="Temporary Password *"
          type="password"
          required
          minLength={6}
          helperText="Must be at least 6 characters."
          value={formData.password}
          onChange={e => setState({ formData: { ...formData, password: e.target.value } })}
        />
      </form>
    </Modal>
  );
}

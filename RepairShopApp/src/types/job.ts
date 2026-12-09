export type JobStatus = 'Received' | 'In Progress' | 'Waiting for Materials' | 'Delay for Customer Response' | 'Other' | 'Completed' | 'Not Repairable' | 'Delivered' | 'Cancelled';

export type JobPriority = 'Normal' | 'High' | 'Urgent';
export type JobType = 'Inhouse' | 'Onsite';
export type DeviceType = string;

export interface Job {
  id: string;
  job_code: string;
  customer_id?: string | null;
  customer_name: string;
  customer_contact: string;
  customer_email: string | null;
  customer_gstin?: string | null;
  customer_address?: string | null;
  customer?: {
    id: string;
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
  } | null;
  serial_number?: string | null;
  device_type_id: DeviceType; // references ui_device_types.id (text)
  reported_issue: string;
  remarks: string | null;
  items_received?: string | null;
  completion_id?: string | null;
  completion_id_verified_at?: string | null;
  other_status_reason?: string | null;
  work_notes: string | null;
  job_type: JobType; // Inhouse | Onsite
  job_type_ref_id?: string | null;
  job_type_ref?: {
    id: string;
    title: string;
    customer_charge_amount?: number;
    technician_incentive?: number;
  } | null;
  snap_technician_incentive?: number;
  priority: JobPriority;
  status: JobStatus;
  receptionist_id: string | null;
  technician_id: string | null;
  created_at: string;
  completed_at: string | null;
  onsite_arrival_selfie_id?: string | null;
  onsite_arrival_selfie_url?: string | null;
  onsite_arrival_at?: string | null;
  onsite_completion_selfie_id?: string | null;
  onsite_completion_selfie_url?: string | null;
  onsite_completion_at?: string | null;
  onsite_pin_verified_at?: string | null;
  onsite_pin_override_by?: string | null;
  onsite_pin_override_at?: string | null;
  onsite_pin_override_reason?: string | null;
}

export interface JobMaterial {
  id: string;
  job_id: string;
  material_name: string;
  serial_number?: string;
  serial_id?: string | null;
  quantity: number;
  qty_taken?: number | null;
  unit_cost: number;
  total_cost: number;
  photo_drive_file_id?: string | null;
  product_id?: string | null;
  checkout_status?: 'checked_out' | 'confirmed';
  usage_confirmed_at?: string | null;
}


export interface NewJobFormValues {
  customer_id?: string | null;
  customer_name: string;
  customer_contact: string;
  customer_email: string;
  customer_gstin?: string;
  customer_address?: string;
  serial_number?: string;
  device_type_id: DeviceType; // references ui_device_types.id (text)

  reported_issue: string;
  remarks: string;
  items_received?: string;
  job_type: JobType; // Inhouse | Onsite
  job_type_ref_id?: string;
  job_type_title?: string;
  customer_charge_amount?: number;
  snap_technician_incentive?: number;
  priority: JobPriority;
  technician_id: string;
}

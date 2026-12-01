"use client";
import React, { useState } from 'react';
import Image from 'next/image';
import { Job } from '@repairshop/shared';
import { Card } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { EmptyState } from "@/components/common/EmptyState";
import { Input } from "@/components/common/Input";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/common/ToastProvider";
import { supabase } from "@/lib/supabase";
import { MapPin, Map, Clock, X, ZoomIn, ShieldCheck, ShieldAlert, KeyRound } from "lucide-react";

interface OnsiteDetailsCardProps {
  onsiteVisits: any[];
  job?: Job;
  onJobUpdated?: () => void;
}

function formatTime(time: string) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true
  }).format(new Date(time));
}

/**
 * Extract Google Drive file ID from any Google Drive URL format:
 *   https://drive.google.com/file/d/FILE_ID/view...
 *   https://drive.google.com/open?id=FILE_ID
 *   https://drive.google.com/uc?id=FILE_ID
 *   or a bare FILE_ID string
 */
function extractDriveFileId(urlOrId: string | null | undefined): string | null {
  if (!urlOrId) return null;
  // Already a raw ID (no slashes/dots in it)
  const byPath = urlOrId.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  if (byPath) return byPath[1];
  const byParam = urlOrId.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  if (byParam) return byParam[1];
  // Bare ID
  if (/^[a-zA-Z0-9_-]{20,}$/.test(urlOrId)) return urlOrId;
  return null;
}

/** Build an embeddable thumbnail URL from a drive link or file ID */
function driveThumbUrl(driveLink: string | null, fileId: string | null, size = 400): string | null {
  const id = extractDriveFileId(driveLink) || extractDriveFileId(fileId);
  if (!id) return null;
  return `https://drive.google.com/thumbnail?id=${id}&sz=w${size}`;
}

export function OnsiteDetailsCard({ onsiteVisits, job, onJobUpdated }: OnsiteDetailsCardProps) {
  const [lightbox, setLightbox] = useState<{ thumbUrl: string; label: string } | null>(null);
  const { role } = useAuth();
  const { showToast } = useToast();
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideSubmitting, setOverrideSubmitting] = useState(false);
  const [pinSending, setPinSending] = useState(false);

  const hasArrival = Boolean(
    job?.onsite_arrival_at ||
      job?.onsite_arrival_selfie_id ||
      (onsiteVisits || []).some((v) => v.arrival_selfie_drive_file_id || v.arrival_time)
  );
  const hasCompletion = Boolean(
    job?.onsite_completion_at ||
      job?.onsite_completion_selfie_id ||
      (onsiteVisits || []).some((v) => v.departure_selfie_drive_file_id || v.departure_time)
  );
  const isPinVerified = Boolean(job?.onsite_pin_verified_at);
  const isPinOverridden = Boolean(job?.onsite_pin_override_at);
  const canAdminOverride =
    role === 'admin' &&
    !!job &&
    job.job_type === 'Onsite' &&
    job.status !== 'Delivered' &&
    hasArrival &&
    hasCompletion &&
    !isPinVerified &&
    !isPinOverridden;

  const canResendPin =
    (role === 'admin' || role === 'receptionist') &&
    !!job &&
    job.job_type === 'Onsite' &&
    job.status !== 'Delivered' &&
    job.status !== 'Completed' &&
    hasArrival &&
    hasCompletion &&
    !isPinVerified &&
    !isPinOverridden;

  const handleSendPin = async () => {
    if (!job || pinSending) return;
    setPinSending(true);
    try {
      const { data, error } = await supabase.functions.invoke('onsite-completion-pin', {
        body: { action: 'generate_and_send', jobId: job.id },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Failed to send completion PIN');
      }
      showToast(`Completion PIN sent to customer (${data.maskedPhone || 'WhatsApp'}).`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to send completion PIN', 'error');
    } finally {
      setPinSending(false);
    }
  };

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!job) return;
    const reason = overrideReason.trim();
    if (reason.length < 5) {
      showToast('Override reason must be at least 5 characters.', 'error');
      return;
    }
    setOverrideSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('onsite-completion-pin', {
        body: { action: 'admin_override', jobId: job.id, reason },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Override failed');
      }
      showToast('Completion PIN overridden and logged.', 'success');
      setShowOverrideModal(false);
      setOverrideReason('');
      onJobUpdated?.();
    } catch (err: any) {
      showToast(err.message || 'Override failed', 'error');
    } finally {
      setOverrideSubmitting(false);
    }
  };

  const pinStatusBanner = job ? (
    <div className="border border-admin-border rounded-lg p-3.5 bg-admin-bg-subtle space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isPinVerified ? (
            <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
          ) : isPinOverridden ? (
            <ShieldAlert size={16} className="text-amber-600 shrink-0" />
          ) : (
            <KeyRound size={16} className="text-admin-text-muted shrink-0" />
          )}
          <span className="text-xs font-semibold uppercase tracking-wide text-admin-text-muted">
            Customer Completion PIN
          </span>
        </div>
        <span
          className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
            isPinVerified
              ? 'bg-emerald-500/15 text-emerald-700'
              : isPinOverridden
                ? 'bg-amber-500/15 text-amber-700'
                : 'bg-slate-500/15 text-admin-text-secondary'
          }`}
        >
          {isPinVerified
            ? `Verified ${formatTime(job.onsite_pin_verified_at!)}`
            : isPinOverridden
              ? `Admin Overridden ${formatTime(job.onsite_pin_override_at!)}`
              : hasCompletion
                ? 'Awaiting Customer PIN'
                : hasArrival
                  ? 'Awaiting Completion Selfie'
                  : 'Awaiting Arrival Selfie'}
        </span>
      </div>

      {isPinOverridden && job.onsite_pin_override_reason && (
        <p className="text-xs text-admin-text-secondary">
          <span className="font-semibold">Override Reason:</span> {job.onsite_pin_override_reason}
        </p>
      )}

      {(canResendPin || canAdminOverride) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {canResendPin && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleSendPin}
              isLoading={pinSending}
              disabled={pinSending}
            >
              Send / Resend Customer PIN
            </Button>
          )}
          {canAdminOverride && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowOverrideModal(true)}
            >
              Override Completion PIN
            </Button>
          )}
        </div>
      )}
    </div>
  ) : null;

  if (!onsiteVisits || onsiteVisits.length === 0) {
    return (
      <Card>
        <div className="p-5 border-b border-admin-border">
          <h3 className="text-base font-semibold leading-none tracking-tight">Onsite Visit Details</h3>
        </div>
        <div className="p-5 space-y-4">
          {pinStatusBanner}
          <EmptyState
            icon={<MapPin size={28} />}
            heading="Onsite Tracking"
            subtext="Onsite check-ins and selfies will appear here once logged by the technician."
            asCard={false}
          />
        </div>
      </Card>
    );
  }

  const openLightbox = (thumbUrl: string, label: string) => setLightbox({ thumbUrl, label });
  const closeLightbox = () => setLightbox(null);

  const renderVisitBlock = (
    title: string,
    time: string | null,
    lat: number | null,
    lng: number | null,
    driveLink: string | null,
    fileId: string | null
  ) => {
    const thumbUrl = driveThumbUrl(driveLink, fileId, 400);
    const mapsLink = (lat && lng) ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : null;
    const hasContent = time || lat || lng || thumbUrl;

    if (!hasContent) {
      return (
        <div className="border border-admin-border rounded-lg p-3 bg-admin-bg-subtle text-admin-text-muted text-sm italic">
          {title} not logged yet.
        </div>
      );
    }

    return (
      <div className="border border-admin-border rounded-lg p-3 bg-admin-bg-subtle space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-admin-text-muted">{title}</p>

        <div className="flex items-start gap-3">
          {/* Info */}
          <div className="flex-1 space-y-2 min-w-0">
            {time && (
              <div className="flex items-center gap-2 text-xs text-admin-text-secondary">
                <Clock size={13} className="shrink-0" />
                <span>{formatTime(time)}</span>
              </div>
            )}
            {mapsLink && (
              <a
                href={mapsLink}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 text-xs text-admin-primary hover:underline"
              >
                <Map size={13} className="shrink-0" />
                <span>{lat?.toFixed(5)}, {lng?.toFixed(5)} — View on Maps</span>
              </a>
            )}
          </div>

          {/* Thumbnail */}
          {thumbUrl && (
            <button
              onClick={() => openLightbox(thumbUrl, title)}
              className="w-16 h-16 rounded-md border border-admin-border overflow-hidden shrink-0 bg-admin-surface group relative"
              title={`View ${title} photo`}
            >
              <Image
                src={thumbUrl}
                alt={title}
                width={64}
                height={64}
                className="w-full h-full object-cover"
                unoptimized
              />
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <ZoomIn size={16} className="text-white" />
              </div>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <Card className="flex flex-col">
        <div className="p-5 border-b border-admin-border">
          <h3 className="text-base font-semibold leading-none tracking-tight">Onsite Visit Details</h3>
        </div>
        <div className="p-5 space-y-5">
          {pinStatusBanner}
          {onsiteVisits.map((visit, index) => (
            <div key={visit.id || index} className="space-y-3">
              {onsiteVisits.length > 1 && (
                <p className="text-sm font-semibold text-admin-text-primary">Visit {index + 1}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {renderVisitBlock(
                  "Arrival",
                  visit.arrival_time,
                  visit.arrival_gps_lat,
                  visit.arrival_gps_lng,
                  visit.arrival_photo_drive_link,
                  visit.arrival_selfie_drive_file_id
                )}
                {renderVisitBlock(
                  "Departure",
                  visit.departure_time,
                  visit.departure_gps_lat,
                  visit.departure_gps_lng,
                  visit.departure_photo_drive_link,
                  visit.departure_selfie_drive_file_id
                )}
              </div>

              {/* Device Photo */}
              {(visit.device_photo_drive_link || visit.device_photo_drive_file_id) && (() => {
                const deviceThumb = driveThumbUrl(visit.device_photo_drive_link, visit.device_photo_drive_file_id, 400);
                return deviceThumb ? (
                  <div className="border border-admin-border rounded-lg p-3 bg-admin-bg-subtle">
                    <p className="text-xs font-semibold uppercase tracking-wide text-admin-text-muted mb-3">Device Photo</p>
                    <button
                      onClick={() => openLightbox(deviceThumb, 'Device Photo')}
                      className="w-20 h-20 rounded-md border border-admin-border overflow-hidden bg-admin-surface group relative"
                      title="View device photo"
                    >
                      <Image
                        src={deviceThumb}
                        alt="Device Photo"
                        width={80}
                        height={80}
                        className="w-full h-full object-cover"
                        unoptimized
                      />
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <ZoomIn size={16} className="text-white" />
                      </div>
                    </button>
                  </div>
                ) : null;
              })()}

              {index < onsiteVisits.length - 1 && <hr className="border-admin-border" />}
            </div>
          ))}
        </div>
      </Card>

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4"
          onClick={closeLightbox}
        >
          <div
            className="relative max-w-2xl w-full bg-admin-surface rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-admin-border">
              <p className="font-semibold text-admin-text-primary">{lightbox.label} Photo</p>
              <button
                onClick={closeLightbox}
                className="p-1 rounded-md hover:bg-admin-bg-subtle transition-colors text-admin-text-muted hover:text-admin-text-primary"
              >
                <X size={18} />
              </button>
            </div>
            {/* Full-size image (use larger sz param) */}
            <div className="bg-black flex items-center justify-center p-2">
              <Image
                src={lightbox.thumbUrl.replace('sz=w400', 'sz=w1200')}
                alt={lightbox.label}
                width={800}
                height={600}
                className="max-w-full max-h-[75vh] object-contain w-auto h-auto"
                unoptimized
              />
            </div>
          </div>
        </div>
      )}

      {/* Admin Override Modal */}
      {showOverrideModal && (
        <div
          className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4"
          onClick={() => !overrideSubmitting && setShowOverrideModal(false)}
        >
          <form
            onSubmit={handleOverrideSubmit}
            className="w-full max-w-md bg-admin-surface border border-admin-border rounded-xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-semibold text-admin-text-primary">Override Completion PIN</h4>
              <button
                type="button"
                onClick={() => !overrideSubmitting && setShowOverrideModal(false)}
                className="p-1 rounded-md text-admin-text-muted hover:text-admin-text-primary"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-admin-text-secondary">
              Use this only when the customer cannot share the WhatsApp PIN (e.g. phone unreachable). This override is permanently logged in the job audit log.
            </p>
            <div>
              <label className="block text-xs font-medium text-admin-text-secondary mb-1">
                Override Reason (Required)
              </label>
              <Input
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Customer phone off; confirmed repair via alternate call"
                disabled={overrideSubmitting}
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowOverrideModal(false)}
                disabled={overrideSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                isLoading={overrideSubmitting}
                disabled={overrideSubmitting || overrideReason.trim().length < 5}
              >
                Confirm Override
              </Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

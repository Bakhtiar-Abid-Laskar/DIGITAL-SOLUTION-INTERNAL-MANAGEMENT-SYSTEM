'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { PageHeader } from '@/components/common/PageHeader';
import { supabase } from '@/lib/supabase';
import { GeofenceSettings } from '@repairshop/shared';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Lock,
  MapPin,
  Radar,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import dynamic from 'next/dynamic';
import { useToast } from '@/components/common/ToastProvider';
import { cn } from '@/lib/utils';

const GeofenceMap = dynamic(() => import('@/components/settings/GeofenceMap'), {
  ssr: false,
  loading: () => (
    <div className="h-[540px] w-full bg-admin-bg-surface rounded-xl animate-pulse flex items-center justify-center text-admin-text-muted border border-admin-border">
      Loading Interactive Map...
    </div>
  ),
});

const RADIUS_PRESETS = [
  { value: 50, label: '50m', hint: 'Strict' },
  { value: 100, label: '100m', hint: 'Tight' },
  { value: 150, label: '150m', hint: 'Balanced' },
  { value: 300, label: '300m', hint: 'Wide' },
  { value: 500, label: '500m', hint: 'Lenient' },
];

export default function GeofenceSettingsPage() {
  const { role, isLoading: authLoading } = useAuth();
  const [setting, setSetting] = useState<GeofenceSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [radius, setRadius] = useState(50);
  const [savingRadius, setSavingRadius] = useState(false);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const { showToast } = useToast();

  const fetchSetting = useCallback(async () => {
    if (role !== 'admin') return;
    try {
      const { data, error } = await supabase
        .from('geofence_settings')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        const centerLat = Number(data.center_lat ?? (data as any).lat ?? 0);
        const centerLng = Number(data.center_lng ?? (data as any).lng ?? 0);
        const radiusMeters = Number(data.radius_meters ?? (data as any).radius ?? 50);

        const mappedSetting: GeofenceSettings = {
          id: data.id,
          center_lat: centerLat,
          center_lng: centerLng,
          radius_meters: radiusMeters,
          lat: centerLat,
          lng: centerLng,
          radius: radiusMeters,
          is_active: data.is_active ?? true,
          updated_at: data.updated_at || new Date().toISOString(),
          created_at: (data as any).created_at || new Date().toISOString(),
        };
        setSetting(mappedSetting);
        setRadius(radiusMeters);
      }
    } catch (e: any) {
      console.error('Error fetching geofence setting:', e);
      showToast(e?.message || 'Failed to load geofence settings', 'error');
    } finally {
      setLoading(false);
    }
  }, [role, showToast]);

  useEffect(() => {
    if (role === 'admin') {
      void fetchSetting();
    }
  }, [role, fetchSetting]);

  const handleSave = async (lat: number, lng: number) => {
    try {
      const payload = {
        center_lat: lat,
        center_lng: lng,
        radius_meters: radius,
        is_active: true,
        updated_at: new Date().toISOString(),
      };

      if (setting?.id) {
        const { error } = await supabase
          .from('geofence_settings')
          .update(payload)
          .eq('id', setting.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('geofence_settings').insert(payload);
        if (error) throw error;
      }
      showToast('Geofence location and radius saved!', 'success');
      await fetchSetting();
    } catch (e: any) {
      console.error('Error saving geofence:', e);
      showToast(e?.message || 'Failed to save geofence location', 'error');
    }
  };

  const handleSaveRadiusOnly = async () => {
    if (!setting?.id) return;
    setSavingRadius(true);
    try {
      const { error } = await supabase
        .from('geofence_settings')
        .update({
          radius_meters: radius,
          updated_at: new Date().toISOString(),
        })
        .eq('id', setting.id);
      if (error) throw error;
      showToast(`Check-in radius updated to ${radius}m!`, 'success');
      await fetchSetting();
    } catch (e: any) {
      console.error('Error saving geofence radius:', e);
      showToast(e?.message || 'Failed to update radius', 'error');
    } finally {
      setSavingRadius(false);
    }
  };

  const savedLat = setting ? (setting.center_lat ?? setting.lat ?? 0) : 0;
  const savedLng = setting ? (setting.center_lng ?? setting.lng ?? 0) : 0;
  const savedRadius = setting ? (setting.radius_meters ?? setting.radius ?? 50) : 50;
  const isRadiusDirty = Boolean(setting?.id && radius !== savedRadius);

  const handleCopySavedCoords = () => {
    const text = `${savedLat.toFixed(6)}, ${savedLng.toFixed(6)}`;
    void navigator.clipboard.writeText(text);
    setCopiedCoords(true);
    showToast('Coordinates copied to clipboard', 'info');
    setTimeout(() => setCopiedCoords(false), 1800);
  };

  if (authLoading) {
    return (
      <div className="h-[520px] w-full bg-admin-bg-surface border border-admin-border rounded-xl animate-pulse" />
    );
  }

  if (role !== 'admin') {
    return (
      <div className="py-16 flex items-center justify-center">
        <EmptyState
          icon={<Lock className="w-12 h-12 text-admin-urgent-fg" />}
          heading="Access Denied"
          subtext="Geofence configuration is restricted to administrators only."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 w-full pb-10">
      <PageHeader
        title="Geofence Settings"
        description="Define the shop GPS center and allowed attendance radius. Staff inside this zone are marked 'At Location'."
      />

      {!setting && !loading && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900 flex items-center gap-2.5">
          <AlertTriangle size={18} className="text-amber-600 shrink-0" />
          <span>
            No geofence location has been configured yet. Search an address, use your current GPS, or click on the map and save.
          </span>
        </div>
      )}

      {/* 2-Column Workspace: Controls Left (4 cols), Interactive Map Right (8 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Sidebar Controls */}
        <div className="xl:col-span-4 space-y-4">
          {/* Card 1: Currently Saved Geofence */}
          <div className="bg-admin-bg-surface border border-admin-border rounded-xl p-5 shadow-subtle space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-admin-accent-dim text-admin-accent-text flex items-center justify-center shrink-0">
                  <MapPin size={16} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-admin-text-primary">Saved Shop Zone</h2>
                  <p className="text-xs text-admin-text-muted">Live attendance boundary</p>
                </div>
              </div>
              <Badge variant={setting ? 'success' : 'warning'}>
                {setting ? 'Active' : 'Unset'}
              </Badge>
            </div>

            {setting ? (
              <>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-lg bg-admin-bg-subtle border border-admin-border min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-admin-text-muted">
                      Coordinates
                    </p>
                    <p className="text-xs font-mono font-semibold text-admin-text-primary mt-1 truncate">
                      {savedLat.toFixed(6)}
                    </p>
                    <p className="text-xs font-mono font-semibold text-admin-text-primary truncate">
                      {savedLng.toFixed(6)}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-admin-bg-subtle border border-admin-border">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-admin-text-muted">
                      Saved Radius
                    </p>
                    <p className="text-xl font-bold text-admin-text-primary mt-1 tabular-nums">
                      {savedRadius}
                      <span className="text-xs font-medium text-admin-text-secondary ml-1">m</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopySavedCoords}
                    leftIcon={copiedCoords ? <Check size={13} /> : <Copy size={13} />}
                    className="flex-1"
                  >
                    {copiedCoords ? 'Copied' : 'Copy Coords'}
                  </Button>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${savedLat},${savedLng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-admin-border bg-admin-bg-surface hover:bg-admin-bg-subtle text-admin-accent-text transition-colors flex-1 whitespace-nowrap"
                  >
                    Google Maps <ExternalLink size={12} />
                  </a>
                </div>
              </>
            ) : (
              <p className="text-xs text-admin-text-secondary py-2">
                Waiting for initial coordinates to be saved.
              </p>
            )}
          </div>

          {/* Card 2: Check-in Radius Slider + Presets */}
          <div className="bg-admin-bg-surface border border-admin-border rounded-xl p-5 shadow-subtle space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-admin-accent-text border border-indigo-200/70 flex items-center justify-center shrink-0">
                  <Radar size={16} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-admin-text-primary">Check-in Radius</h2>
                  <p className="text-xs text-admin-text-muted">Adjust purple ring on map</p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-admin-accent-dim text-admin-accent-text text-sm font-bold tabular-nums">
                {radius} m
              </span>
            </div>

            <div className="space-y-2.5">
              <input
                type="range"
                aria-label="Check-in radius in meters"
                min={50}
                max={2000}
                step={25}
                value={radius}
                onChange={(e) => setRadius(Number(e.target.value))}
                className="w-full accent-admin-accent cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-admin-text-muted font-medium">
                <span>50 m (Strict)</span>
                <span>1,000 m</span>
                <span>2,000 m</span>
              </div>
            </div>

            <fieldset>
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-admin-text-secondary mb-2">
                Quick Presets
              </legend>
              <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Geofence radius quick presets">
                {RADIUS_PRESETS.map((preset) => {
                  const selected = radius === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setRadius(preset.value)}
                      className={cn(
                        'min-h-[44px] py-1.5 px-1 rounded-md border text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent',
                        selected
                          ? 'bg-admin-accent text-white border-admin-accent'
                          : 'bg-admin-bg-subtle text-admin-text-secondary border-admin-border-control hover:text-admin-text-primary hover:bg-admin-bg-hover'
                      )}
                    >
                      <div className="text-xs font-bold leading-tight tabular-nums">{preset.label}</div>
                      <div
                        className={cn(
                          'text-[10px] leading-tight mt-0.5',
                          selected ? 'text-white/90' : 'text-admin-text-secondary'
                        )}
                      >
                        {preset.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {setting?.id && (
              <div className="pt-2 border-t border-admin-border flex items-center justify-between gap-3">
                <span className="text-xs text-admin-text-muted">
                  {isRadiusDirty ? 'Unsaved radius change' : 'Synced with server'}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant={isRadiusDirty ? 'primary' : 'secondary'}
                  onClick={handleSaveRadiusOnly}
                  isLoading={savingRadius}
                  disabled={savingRadius || !isRadiusDirty}
                >
                  {savingRadius ? 'Saving...' : isRadiusDirty ? 'Save Radius' : 'Radius Saved'}
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Right Workspace: Map Picker */}
        <div className="xl:col-span-8 min-w-0">
          {loading ? (
            <div className="h-[580px] w-full bg-admin-bg-surface border border-admin-border rounded-lg skeleton-pulse" />
          ) : (
            <GeofenceMap initialSetting={setting} onSave={handleSave} radius={radius} />
          )}
        </div>
      </div>
    </div>
  );
}

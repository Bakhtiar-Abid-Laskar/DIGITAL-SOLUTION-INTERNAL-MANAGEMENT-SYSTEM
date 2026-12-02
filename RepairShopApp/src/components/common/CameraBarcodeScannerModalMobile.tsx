import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, SafeAreaView, useWindowDimensions, TextInput, Platform, KeyboardAvoidingView } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { X, Zap, ZapOff, ScanLine, ArrowRight } from 'lucide-react-native';
import { colors, radius, spacing, typography } from '../../tokens';
import { AppPressable } from './AppPressable';

interface CameraBarcodeScannerModalMobileProps {
  visible: boolean;
  onClose: () => void;
  onScan: (barcode: string) => void;
  title?: string;
  continuous?: boolean;
  targetCount?: number;
  currentCount?: number;
}

export function CameraBarcodeScannerModalMobile({
  visible,
  onClose,
  onScan,
  title = 'Scan Barcode / Serial',
  continuous = false,
  targetCount,
  currentCount,
}: CameraBarcodeScannerModalMobileProps) {
  const { width } = useWindowDimensions();
  const frameWidth = Math.min((width || 360) * 0.75, 340);
  const frameHeight = frameWidth * 0.55;
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(true);
  const [manualInput, setManualInput] = useState('');

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (!isScanning) return;
    const trimmed = data?.trim();
    if (!trimmed) return;

    setLastScanned(trimmed);
    onScan(trimmed);

    if (!continuous) {
      setIsScanning(false);
      onClose();
    }
  };

  // Hardware barcode scanner support on web
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;

    let buffer = '';
    let lastKeyTime = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const now = performance.now();
      const interval = now - lastKeyTime;
      lastKeyTime = now;

      if (e.key === 'Enter') {
        const text = buffer.trim();
        if (text.length >= 2) {
          e.preventDefault();
          e.stopPropagation();
          handleBarcodeScanned({ data: text });
        }
        buffer = '';
        return;
      }

      if (e.key.length === 1) {
        if (interval > 50) {
          buffer = e.key;
        } else {
          buffer += e.key;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [visible, isScanning]);

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTitleContainer}>
            <ScanLine size={20} color={colors.primary} />
            <View>
              <Text style={styles.headerTitle}>{title}</Text>
              {typeof targetCount === 'number' && typeof currentCount === 'number' && (
                <Text style={styles.counterText}>
                  Scanned: {currentCount} of {targetCount}
                </Text>
              )}
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity 
              style={styles.iconBtn} 
              onPress={() => setTorch((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={torch ? 'Turn flash off' : 'Turn flash on'}
            >
              {torch ? <ZapOff size={20} color={colors.textInverse} /> : <Zap size={20} color={colors.textInverse} />}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconBtn}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close scanner"
            >
              <X size={20} color={colors.textInverse} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Camera Viewfinder */}
        {!permission?.granted ? (
          <View style={styles.permissionBox}>
            <Text style={styles.permissionText}>
              {Platform.OS === 'web'
                ? 'Camera access is unavailable or denied. You can enter or scan the barcode / serial manually below.'
                : 'Camera permission is required to scan barcodes.'}
            </Text>
            {Platform.OS !== 'web' && (
              <TouchableOpacity style={styles.permissionBtn} onPress={requestPermission}>
                <Text style={styles.permissionBtnText}>Grant Permission</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.cameraContainer}>
            <CameraView
              style={StyleSheet.absoluteFillObject}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{
                barcodeTypes: ['code128', 'code39', 'ean13', 'ean8', 'upc_a', 'upc_e', 'qr'],
              }}
              onBarcodeScanned={handleBarcodeScanned}
            />

            {/* Viewfinder Target */}
            <View style={styles.viewfinderOverlay}>
              <View style={[styles.targetFrame, { width: frameWidth, height: frameHeight }]}>
                <View style={[styles.corner, styles.topLeft]} />
                <View style={[styles.corner, styles.topRight]} />
                <View style={[styles.corner, styles.bottomLeft]} />
                <View style={[styles.corner, styles.bottomRight]} />
              </View>

              {lastScanned && (
                <View style={styles.lastScannedBadge}>
                  <Text style={styles.lastScannedLabel}>LAST SCANNED</Text>
                  <Text style={styles.lastScannedCode}>{lastScanned}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Manual Serial Input Row */}
        <View style={styles.manualInputContainer}>
          <TextInput
            style={styles.manualTextInput}
            placeholder="Type serial / barcode manually..."
            placeholderTextColor={colors.textMuted}
            value={manualInput}
            onChangeText={setManualInput}
            onSubmitEditing={() => {
              if (manualInput.trim()) {
                handleBarcodeScanned({ data: manualInput.trim() });
                setManualInput('');
              }
            }}
            returnKeyType="done"
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <AppPressable
            style={styles.manualSubmitBtn}
            accessibilityLabel="Submit manual barcode"
            onPress={() => {
              if (manualInput.trim()) {
                handleBarcodeScanned({ data: manualInput.trim() });
                setManualInput('');
              }
            }}
          >
            <ArrowRight size={18} color={colors.textInverse} />
          </AppPressable>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerHint}>
            {Platform.OS === 'web'
              ? 'Scan with camera, type serial above, or use a USB/Bluetooth barcode reader.'
              : 'Align the barcode or QR code inside the frame to scan automatically.'}
          </Text>
          <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
            <Text style={styles.doneBtnText}>Done</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceDark,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceDark,
    borderBottomWidth: 1,
    borderBottomColor: colors.textSecondary,
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textInverse,
  },
  counterText: {
    fontSize: 11,
    color: colors.textMuted,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: radius.pill,
  },
  cameraContainer: {
    flex: 1,
    position: 'relative',
  },
  viewfinderOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  targetFrame: {
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    borderRadius: radius.md,
  },
  corner: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderColor: colors.primary,
  },
  topLeft: {
    top: -2,
    left: -2,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: radius.md,
  },
  topRight: {
    top: -2,
    right: -2,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: radius.md,
  },
  bottomLeft: {
    bottom: -2,
    left: -2,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: radius.md,
  },
  bottomRight: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: radius.md,
  },
  lastScannedBadge: {
    marginTop: spacing.lg,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  lastScannedLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.textMuted,
  },
  lastScannedCode: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.statusInProgressBg,
    marginTop: 2,
  },
  permissionBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  permissionText: {
    color: colors.textInverse,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  permissionBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  permissionBtnText: {
    color: colors.textInverse,
    fontWeight: '700',
  },
  footer: {
    padding: spacing.md,
    backgroundColor: colors.surfaceDark,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerHint: {
    fontSize: 11,
    color: colors.textMuted,
    flex: 1,
    marginRight: spacing.md,
  },
  doneBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  doneBtnText: {
    color: colors.textInverse,
    fontWeight: '700',
    fontSize: 13,
  },
  manualInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceDark,
    borderTopWidth: 1,
    borderTopColor: colors.textSecondary,
    gap: spacing.sm,
  },
  manualTextInput: {
    flex: 1,
    height: 44,
    backgroundColor: colors.textPrimary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    color: colors.textInverse,
    fontSize: 16,
    borderWidth: 1,
    borderColor: colors.textSecondary,
  },
  manualSubmitBtn: {
    width: 44,
    height: 44,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../../tokens';
import { SkeletonList } from '../../components/common/SkeletonCard';

export default function LoadingScreen() {
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <SkeletonList count={5} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: spacing.sm,
  },
});

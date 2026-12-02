import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Minus, Flame, Zap } from 'lucide-react-native';
import { JobPriority } from '../../types/job';
import { radius, typography, getPriorityCard } from '../../tokens';

const icons: Record<JobPriority, React.ElementType> = {
  'Normal': Minus,
  'High': Flame,
  'Urgent': Zap,
};

export default function PriorityBadge({ priority }: { priority: JobPriority }) {
  const { fill, ink, border } = getPriorityCard(priority);
  const Icon = icons[priority] ?? Minus;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: fill,
          borderColor: border,
        },
      ]}
      accessible={true}
      accessibilityLabel={`Priority: ${priority}`}
    >
      <Icon size={11} color={ink} />
      <Text style={[styles.text, { color: ink }]}>{priority}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    ...typography.label,
    fontSize: 11,
  },
});

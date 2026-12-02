import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Clock, Wrench, Package, CheckCircle2, UserPlus, AlertTriangle } from 'lucide-react-native';
import { radius, typography, getStatusCard, PRIORITY_CARD } from '../../tokens';

const icons: Record<string, React.ElementType> = {
  'Received': Clock,
  'In Progress': Wrench,
  'Waiting for Materials': Package,
  'Completed': CheckCircle2,
  'Not Repairable': AlertTriangle,
  'Delivered': CheckCircle2,
  'Assigned': UserPlus,
  'Urgent': AlertTriangle,
};

export default function StatusBadge({ status, isUrgent = false }: { status: string; isUrgent?: boolean }) {
  const cardColors = isUrgent ? PRIORITY_CARD['Urgent'] : getStatusCard(status);
  const Icon = icons[isUrgent ? 'Urgent' : status] ?? Clock;
  const label = isUrgent ? 'Urgent' : (status === 'Waiting for Materials' ? 'Waiting' : status);

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: cardColors.fill,
          borderColor: cardColors.border,
        },
      ]}
      accessible={true}
      accessibilityLabel={`Status: ${label}`}
    >
      <Icon size={12} color={cardColors.ink} />
      <Text style={[styles.text, { color: cardColors.ink }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    ...typography.label,
    fontSize: 10,
    textTransform: 'uppercase',
  },
});

"use client";

/* eslint-disable react-doctor/prefer-dynamic-import */
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";

interface JobsPieChartProps {
  data: { name: string, value: number, color: string }[];
}

export default function JobsPieChart({ data }: JobsPieChartProps) {
  const total = data.reduce((sum, entry) => sum + Number(entry.value || 0), 0);

  return (
    <figure className="w-full h-full" aria-label={`Jobs distribution chart covering ${total} jobs`}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={80}
            paddingAngle={4}
            dataKey="value"
          >
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ borderRadius: '8px', border: '1px solid var(--color-admin-border)', backgroundColor: 'var(--color-admin-bg-surface)', boxShadow: 'none', color: 'var(--color-admin-text-primary)' }}
            itemStyle={{ color: 'var(--color-admin-text-primary)' }}
          />
        </PieChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        {data.map((d) => `${d.name}: ${d.value}`).join(', ')}
      </figcaption>
    </figure>
  );
}

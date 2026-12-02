"use client";

/* eslint-disable react-doctor/prefer-dynamic-import */
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { GRAVITAS_CHART_SERIES } from "@repairshop/shared";

interface TechPerformanceChartProps {
  data: { name: string, count: number, id: string }[];
}

export default function TechPerformanceChart({ data }: TechPerformanceChartProps) {
  return (
    <figure className="w-full h-full" aria-label="Technician completed jobs bar chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 20 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRAVITAS_CHART_SERIES.grid} />
          <XAxis type="number" stroke={GRAVITAS_CHART_SERIES.axis} fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
          <YAxis dataKey="name" type="category" stroke={GRAVITAS_CHART_SERIES.axis} fontSize={12} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: GRAVITAS_CHART_SERIES.cursor }}
            contentStyle={{
              borderRadius: '8px',
              border: `1px solid ${GRAVITAS_CHART_SERIES.border}`,
              boxShadow: 'none',
              backgroundColor: GRAVITAS_CHART_SERIES.surface,
              color: GRAVITAS_CHART_SERIES.textPrimary,
            }}
          />
          <Bar dataKey="count" fill={GRAVITAS_CHART_SERIES.accent} radius={[0, 4, 4, 0]} barSize={28} />
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        Completed job counts across {data.length} technicians.
      </figcaption>
    </figure>
  );
}

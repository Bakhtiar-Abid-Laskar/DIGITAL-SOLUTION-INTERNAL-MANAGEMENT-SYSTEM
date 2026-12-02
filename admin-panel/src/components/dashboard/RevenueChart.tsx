"use client";

/* eslint-disable react-doctor/prefer-dynamic-import */
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { GRAVITAS_CHART_SERIES } from "@repairshop/shared";

interface RevenueChartProps {
  data: { date: string; revenue: number; invoiceCount?: number }[];
}

export default function RevenueChart({ data }: RevenueChartProps) {
  const totalRevenue = data.reduce((sum, d) => sum + Number(d.revenue || 0), 0);

  return (
    <figure className="w-full h-full" aria-label={`Revenue trend chart, 7-day total ₹${totalRevenue.toLocaleString('en-IN')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRAVITAS_CHART_SERIES.grid} />
          <XAxis
            dataKey="date"
            stroke={GRAVITAS_CHART_SERIES.axis}
            fontSize={12}
            tickLine={false}
            axisLine={false}
            dy={6}
          />
          <YAxis
            stroke={GRAVITAS_CHART_SERIES.axis}
            fontSize={12}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val) => {
              if (val >= 100000) return `₹${(val / 100000).toFixed(val % 100000 === 0 ? 0 : 1)}L`;
              if (val >= 1000) return `₹${Math.round(val / 1000)}k`;
              return `₹${val}`;
            }}
          />
          <Tooltip
            cursor={{ fill: GRAVITAS_CHART_SERIES.cursor }}
            contentStyle={{
              borderRadius: '8px',
              border: `1px solid ${GRAVITAS_CHART_SERIES.border}`,
              boxShadow: 'none',
              backgroundColor: GRAVITAS_CHART_SERIES.surface,
              color: GRAVITAS_CHART_SERIES.textPrimary,
              padding: '8px 12px',
            }}
            formatter={(value: any, _name: any, item: any) => [
              `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.payload.invoiceCount ? ` (${item.payload.invoiceCount} ${item.payload.invoiceCount === 1 ? 'bill' : 'bills'})` : ''}`,
              'Revenue'
            ]}
            labelFormatter={(label) => `Date: ${label}`}
          />
          <Bar
            dataKey="revenue"
            fill={GRAVITAS_CHART_SERIES.accent}
            radius={[4, 4, 0, 0]}
            maxBarSize={44}
          />
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        Daily revenue over the last {data.length} days, totaling ₹{totalRevenue.toLocaleString('en-IN')}.
      </figcaption>
    </figure>
  );
}

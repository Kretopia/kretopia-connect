import { useId } from "react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";

interface FeatureSparklineProps {
  values: number[];
  /** A CSS colour, normally an hsl(var(--token)). */
  color: string;
  /** Spoken in place of the picture, which carries no information a screen reader cannot get from the figure beside it. */
  label?: string;
}

/** A thin trend line with a soft fill, no axes: the shape of the last few buckets beside a figure. Decorative by default. */
export function FeatureSparkline({ values, color, label }: FeatureSparklineProps) {
  const gradientId = useId().replace(/:/g, "");
  const data = values.map((v, i) => ({ i, v }));
  return (
    <div className="h-10 w-full" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#${gradientId})`} isAnimationActive={false} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

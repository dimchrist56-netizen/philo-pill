/**
 * TQ Axis Bars Component
 * Shows TQ axis scores as horizontal bars with values
 */

type TQAxis = 'logic' | 'critique' | 'empathy' | 'wonder';

interface TQAxisBarsProps {
  axes: Partial<Record<TQAxis, number>> | null;
  className?: string;
  showLabels?: boolean;
  showValues?: boolean;
  compact?: boolean;
}

const axisConfig = {
  logic: { label: 'Logic', color: 'bg-blue-500' },
  critique: { label: 'Critique', color: 'bg-red-500' },
  empathy: { label: 'Empathy', color: 'bg-green-500' },
  wonder: { label: 'Wonder', color: 'bg-purple-500' },
};

export function TQAxisBars({
  axes,
  className = '',
  showLabels = true,
  showValues = true,
  compact = false
}: TQAxisBarsProps) {
  if (!axes || Object.keys(axes).length === 0) {
    return null;
  }

  const textSize = compact ? 'text-[10px]' : 'text-xs';
  const barHeight = compact ? 'h-1' : 'h-2';

  return (
    <div className={`space-y-1 ${className}`}>
      {(Object.keys(axisConfig) as TQAxis[]).map((axis) => {
        const value = axes[axis];
        if (value == null || value === 0) return null;

        const config = axisConfig[axis];
        const percentage = Math.min(100, Math.max(0, value * 100)); // Convert 0-1 to 0-100%

        return (
          <div key={axis} className="flex items-center gap-2">
            {showLabels && (
              <span className={`${textSize} text-technoText min-w-[50px] font-medium`}>
                {config.label}
              </span>
            )}
            <div className={`flex-1 ${barHeight} bg-capsule-line rounded-full overflow-hidden`}>
              <div
                className={`${config.color} ${barHeight} rounded-full transition-all duration-300 ease-out`}
                style={{ width: `${percentage}%` }}
              />
            </div>
            {showValues && (
              <span className={`${textSize} text-technoTextSoft min-w-[30px] text-right tabular-nums`}>
                {Math.round(percentage)}%
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
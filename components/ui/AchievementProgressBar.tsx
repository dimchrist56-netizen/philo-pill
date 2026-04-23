/**
 * AchievementProgressBar Component
 * Shows progress towards achievement completion
 */

import React from 'react';
import { useAchievementsOverview } from '../hooks/useAchievementsOverview';

interface AchievementProgressBarProps {
  userId: string | undefined;
  className?: string;
  showPercentage?: boolean;
  showCounts?: boolean;
}

export function AchievementProgressBar({
  userId,
  className,
  showPercentage = true,
  showCounts = true
}: AchievementProgressBarProps) {
  const { completionRate, totalUnlocked, totalAvailable, status } = useAchievementsOverview(userId);

  if (status === 'loading') {
    return (
      <div className={`space-y-2 ${className ?? ''}`}>
        <div className="flex justify-between items-center">
          <div className="h-3 bg-white/10 rounded animate-pulse w-20"></div>
          <div className="h-3 bg-white/10 rounded animate-pulse w-12"></div>
        </div>
        <div className="h-2 bg-white/10 rounded animate-pulse"></div>
      </div>
    );
  }

  if (status === 'error' || totalAvailable === 0) {
    return null;
  }

  const percentage = Math.round(completionRate * 100);

  return (
    <div className={`space-y-2 ${className ?? ''}`}>
      <div className="flex justify-between items-center text-xs">
        <span className="text-white/70">Achievement Progress</span>
        {showPercentage && (
          <span className="text-white/90 font-medium">{percentage}%</span>
        )}
        {showCounts && (
          <span className="text-white/60">
            {totalUnlocked}/{totalAvailable}
          </span>
        )}
      </div>

      <div className="relative h-2 bg-white/10 rounded-full overflow-hidden">
        <div
          className="absolute left-0 top-0 h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full transition-all duration-500 ease-out"
          style={{ width: `${percentage}%` }}
        />
      </div>

      {percentage === 100 && (
        <div className="text-xs text-green-400 font-medium">
          🎉 All achievements unlocked!
        </div>
      )}
    </div>
  );
}
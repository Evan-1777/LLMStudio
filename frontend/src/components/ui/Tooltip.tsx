import { Tooltip as RadixTooltip } from '@radix-ui/themes';
import type { ReactNode } from 'react';

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  delayDuration?: number;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function Tooltip({
  content,
  children,
  delayDuration = 350,
  side = 'top',
}: TooltipProps) {
  return (
    <RadixTooltip content={content} delayDuration={delayDuration} side={side}>
      {children}
    </RadixTooltip>
  );
}

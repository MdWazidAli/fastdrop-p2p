import { Laptop, MonitorSmartphone, Smartphone, Tablet } from 'lucide-react';

import type { DeviceKind } from '@/lib/types';

export function DeviceIcon({
  kind,
  className = 'h-4 w-4',
}: {
  kind: DeviceKind;
  className?: string;
}) {
  switch (kind) {
    case 'phone':
      return <Smartphone className={className} aria-hidden="true" />;
    case 'tablet':
      return <Tablet className={className} aria-hidden="true" />;
    case 'laptop':
      return <Laptop className={className} aria-hidden="true" />;
    default:
      return <MonitorSmartphone className={className} aria-hidden="true" />;
  }
}

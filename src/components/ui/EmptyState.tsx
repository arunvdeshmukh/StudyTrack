import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon: Icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-10 px-4 border border-dashed border-border-subtle rounded-xl bg-bg-card/40">
    <div className="w-10 h-10 rounded-full border border-border-subtle bg-bg-elevated flex items-center justify-center mb-3">
      <Icon className="w-4 h-4 text-text-secondary" />
    </div>
    <h3 className="text-sm font-medium text-text-primary">{title}</h3>
    <p className="text-xs text-text-secondary mt-1 max-w-xs leading-relaxed">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

import React from 'react';
import { useCash } from '../context/CashContext';
import { ToastContainer } from '../design-system';

/**
 * Global application Toast outlet connected to CashContext,
 * powered by the reusable Design System ToastContainer.
 */
export default function Toast() {
  const { toast } = useCash();

  if (!toast) return null;

  return (
    <ToastContainer
      toasts={[
        {
          id: toast.id || 'global-toast',
          message: toast.message,
          variant: toast.type || 'info',
          dismissible: false,
        },
      ]}
      position="bottom-left"
      appearance="soft"
    />
  );
}

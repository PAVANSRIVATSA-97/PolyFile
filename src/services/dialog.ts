/**
 * App-styled replacement for `Alert.alert`. Screens and services call
 * `showDialog` / `confirm` / `toast`; <DialogHost /> (mounted once in the root
 * layout) renders them with the current light/dark theme.
 */

export type DialogTone = 'success' | 'error' | 'warning' | 'info';

export type DialogAction = {
  label: string;
  /** primary = filled button, destructive = red, cancel = plain. */
  style?: 'primary' | 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

export type DialogOptions = {
  title: string;
  message?: string;
  tone?: DialogTone;
  actions?: DialogAction[];
};

export type ToastOptions = { message: string; tone?: DialogTone };

type Host = {
  show: (options: DialogOptions, onDone: () => void) => void;
  toast: (options: ToastOptions) => void;
};

let host: Host | null = null;

export function registerDialogHost(next: Host | null): void {
  host = next;
}

/** Shows a themed dialog. Resolves once it is dismissed (after the pressed action runs). */
export function showDialog(options: DialogOptions): Promise<void> {
  return new Promise((resolve) => {
    if (!host) {
      console.warn('DialogHost not mounted:', options.title, options.message);
      resolve();
      return;
    }
    host.show(options, resolve);
  });
}

/** Yes/no question; resolves true when the confirm action is pressed. */
export function confirm(options: {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let answer = false;
    showDialog({
      title: options.title,
      message: options.message,
      tone: options.destructive ? 'warning' : 'info',
      actions: [
        { label: options.cancelLabel ?? 'Cancel', style: 'cancel' },
        {
          label: options.confirmLabel ?? 'OK',
          style: options.destructive ? 'destructive' : 'primary',
          onPress: () => {
            answer = true;
          },
        },
      ],
    }).then(() => resolve(answer));
  });
}

export function showError(title: string, error: unknown): Promise<void> {
  return showDialog({ title, message: errorMessage(error), tone: 'error' });
}

export function toast(message: string, tone: DialogTone = 'success'): void {
  host?.toast({ message, tone });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

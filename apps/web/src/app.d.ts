// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
  namespace App {
    interface Error {
      message: string;
      code?: string;
      status?: number;
      errorId?: string;
      path?: string;
      endpoint?: string;
      requiredPermission?: string;
      scheduledAt?: string | null;
      timestamp?: string;
    }
  }
}

export {};

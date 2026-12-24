"use client";

import { errorMessage } from "@/lib/errors";

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-black/60 dark:text-white/60">
        {errorMessage(error)}
      </p>
      <button
        onClick={() => retry()}
        className="mt-6 rounded-md border border-black/15 px-3 py-1.5 text-sm hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
      >
        Try again
      </button>
    </main>
  );
}

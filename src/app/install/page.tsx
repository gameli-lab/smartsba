import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Install SmartSBA',
  description: 'Add SmartSBA to your device for quick access.',
}

export default function InstallPage() {
  return (
    <section className="mx-auto w-full max-w-3xl space-y-8 px-4 py-10 sm:px-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight">Install SmartSBA</h1>
        <p className="text-muted-foreground">
          Add SmartSBA to your device from your browser for quick, app-like access.
        </p>
      </header>

      <div className="grid gap-5 sm:grid-cols-2">
        <section className="rounded-xl border bg-card p-5 text-card-foreground">
          <h2 className="text-lg font-semibold">Android or desktop</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Open SmartSBA in Chrome or Edge, open the browser menu, and choose
            “Install app” or “Add to Home screen.” The wording varies by browser.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5 text-card-foreground">
          <h2 className="text-lg font-semibold">iPhone or iPad</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Open SmartSBA in Safari, tap Share, then choose “Add to Home Screen.”
          </p>
        </section>
      </div>

      <aside className="rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
        <h2 className="font-semibold">Using SmartSBA offline</h2>
        <p className="mt-2">
          Previously viewed dashboards and records can be available as read-only
          snapshots on this device. Cached information may be out of date. New
          views and all data changes still require an internet connection.
        </p>
      </aside>
    </section>
  )
}

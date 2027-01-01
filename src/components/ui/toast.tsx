"use client"

import { Toast as ToastPrimitive } from "@base-ui/react/toast"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

/** Announces the outcome of an action; one at a time, politely. */
function ToastProvider({ children }: { children: React.ReactNode }) {
  return (
    <ToastPrimitive.Provider limit={1} timeout={8000}>
      {children}
      <ToastPrimitive.Portal>
        <ToastPrimitive.Viewport
          data-slot="toast-viewport"
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-sm outline-none sm:right-6 sm:bottom-6 sm:left-auto sm:w-96"
        >
          <Toasts />
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Portal>
    </ToastPrimitive.Provider>
  )
}

function Toasts() {
  const { toasts } = ToastPrimitive.useToastManager()
  return toasts.map((toast) => (
    <ToastPrimitive.Root
      key={toast.id}
      toast={toast}
      data-slot="toast"
      className="absolute inset-x-0 bottom-0 rounded-xl bg-foreground text-background shadow-lg transition duration-200 data-ending-style:opacity-0 data-limited:hidden data-starting-style:translate-y-4 data-starting-style:opacity-0 motion-reduce:transition-none"
    >
      <ToastPrimitive.Content className="flex items-center gap-3 py-2.5 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <ToastPrimitive.Title className="text-sm font-medium" />
          <ToastPrimitive.Description className="text-sm opacity-80" />
        </div>
        {toast.actionProps && (
          <ToastPrimitive.Action className="shrink-0 rounded-md px-2 py-1 text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-background/40" />
        )}
        <ToastPrimitive.Close
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-background hover:bg-background/15 hover:text-background dark:hover:bg-background/15"
            />
          }
        >
          <XIcon />
          <span className="sr-only">Dismiss</span>
        </ToastPrimitive.Close>
      </ToastPrimitive.Content>
    </ToastPrimitive.Root>
  ))
}

const useToast = ToastPrimitive.useToastManager

export { ToastProvider, useToast }

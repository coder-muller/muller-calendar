/**
 * The one place the web imports `sonner` from. The `Toaster` itself lives in
 * `@workspace/ui/components/sonner`; screens call `toast.success(...)` and
 * `toast.error(...)` from here, and the toaster mounted by `AppProviders`
 * shows them.
 */
export { toast } from "sonner"

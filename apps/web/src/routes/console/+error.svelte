<script lang="ts">
  import { page } from "$app/stores";
  import DynamicErrorView from "$lib/components/ui/DynamicErrorView.svelte";
</script>

<DynamicErrorView
  zone="console"
  errorInput={{
    status: $page.status,
    code: $page.error?.code,
    message: $page.error?.message,
    path: $page.error?.path || $page.url.pathname,
    endpoint: $page.error?.endpoint,
    errorId: $page.error?.errorId,
    requiredPermission: $page.error?.requiredPermission,
    scheduledAt: $page.error?.scheduledAt,
    timestamp: $page.error?.timestamp
  }}
/>

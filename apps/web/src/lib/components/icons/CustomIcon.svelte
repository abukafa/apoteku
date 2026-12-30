<script lang="ts">
  import {
    CUSTOM_ICON_REGISTRY,
    type CustomIconBaseProps,
    type IconNodeElement
  } from "./registry";

  let {
    name,
    iconNode,
    size = 24,
    color = "currentColor",
    strokeWidth = 2,
    absoluteStrokeWidth = false,
    class: className = "",
    children,
    ...restProps
  }: CustomIconBaseProps = $props();

  let resolvedNodes = $derived<readonly IconNodeElement[]>(
    iconNode ?? (name ? CUSTOM_ICON_REGISTRY[name] : [])
  );

  let computedStrokeWidth = $derived(
    absoluteStrokeWidth
      ? (Number(strokeWidth) * 24) / Number(size || 24)
      : strokeWidth
  );

  let mergedClass = $derived(
    ["custom-icon", name ? `custom-icon-${name}` : "", className]
      .filter(Boolean)
      .join(" ")
  );
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke={color}
  stroke-width={computedStrokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  class={mergedClass}
  {...restProps}
>
  {#each resolvedNodes as [tag, attrs]}
    <svelte:element this={tag} {...attrs} />
  {/each}
  {@render children?.()}
</svg>

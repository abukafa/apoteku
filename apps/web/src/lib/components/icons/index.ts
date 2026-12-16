import type { Component } from "svelte";
import CustomIcon from "./CustomIcon.svelte";
import {
  CUSTOM_ICON_REGISTRY,
  type CustomIconName,
  type CustomIconBaseProps,
  type CustomIconProps
} from "./registry";

/**
 * Membuat komponen ikon Svelte 5 yang dapat dipakai identik dengan lucide-svelte/lucide-react:
 *   import { RupiahSign } from "$lib/components/icons";
 *   <RupiahSign class="w-5 h-5 text-brand-blue" />
 *   <MetricCard icon={RupiahSign} />
 *
 * Menggunakan Proxy atas objek props agar seluruh getter reaktif Svelte 5 (client & SSR)
 * tetap berjalan utuh tanpa memutus reaktivitas.
 */
export function createCustomIcon(name: CustomIconName): Component<CustomIconProps> {
  return ((internal: any, props: CustomIconProps = {}) => {
    const mergedProps = new Proxy(props as Record<string, any>, {
      get(target, prop, receiver) {
        if (prop === "name") return name;
        return Reflect.get(target, prop, receiver);
      },
      has(target, prop) {
        if (prop === "name") return true;
        return Reflect.has(target, prop);
      },
      ownKeys(target) {
        return Array.from(new Set([...Reflect.ownKeys(target), "name"]));
      },
      getOwnPropertyDescriptor(target, prop) {
        if (prop === "name") {
          return { enumerable: true, configurable: true, value: name };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      }
    });

    return (CustomIcon as any)(internal, mergedProps);
  }) as unknown as Component<CustomIconProps>;
}

export { CustomIcon, CUSTOM_ICON_REGISTRY };
export type { CustomIconName, CustomIconBaseProps, CustomIconProps };

// ============================================================================
// DAFTAR EKSPOR IKON CUSTOM (Siap impor seperti lucide-svelte / lucide-react)
// Untuk menambah ikon baru, tambahkan definisi SVG di `./registry.ts` lalu
// ekspor di bawah ini dengan `createCustomIcon("nama-ikon")`.
// ============================================================================

export const RupiahSign = createCustomIcon("rupiah-sign");
export const CircleRupiahSign = createCustomIcon("circle-rupiah-sign");

import type { SVGAttributes } from "svelte/elements";

export type IconNodeElement = [
  tag: "path" | "circle" | "rect" | "line" | "polyline" | "polygon" | "ellipse",
  attrs: Record<string, string | number>
];

/**
 * Registry terpusat untuk seluruh ikon SVG custom Apoteku (grid 24x24, gaya stroke Lucide).
 *
 * Cara menambah ikon baru:
 * 1. Tambahkan entri baru di `CUSTOM_ICON_REGISTRY` dengan daftar elemen SVG-nya.
 * 2. Ekspor komponennya di `index.ts` menggunakan `createCustomIcon("nama-ikon")`.
 */
export const CUSTOM_ICON_REGISTRY = {
  /** Simbol mata uang Rupiah (Rp.) — proporsi luwes mengikuti circle-rupiah-sign + titik */
  "rupiah-sign": [
    ["path", { d: "M2.5 17v-12h4.3a3.2 3.2 0 0 1 0 6.4H2.5", "stroke-width": 2.3 }],
    ["path", { d: "M6.5 11.4l3.5 5.6", "stroke-width": 2.3 }],
    ["path", { d: "M12.5 19.5v-11h3a3.25 3.25 0 0 1 0 6.5h-3", "stroke-width": 2.3 }],
    ["circle", { cx: "21.5", cy: "16.5", r: "1.5", fill: "currentColor", stroke: "none" }]
  ],

  /** Simbol mata uang Rupiah (Rp) di dalam lingkaran (setara CircleDollarSign) */
  "circle-rupiah-sign": [
    ["circle", { cx: "12", cy: "12", r: "10" }],
    ["path", { d: "M7 15.5v-7h2.7a2 2 0 0 1 0 4H7" }],
    ["path", { d: "M9.5 12.5l2 3" }],
    ["path", { d: "M14 17v-6.5h2a2 2 0 0 1 0 4h-2" }]
  ]
} as const satisfies Record<string, readonly IconNodeElement[]>;

export type CustomIconName = keyof typeof CUSTOM_ICON_REGISTRY;

export interface CustomIconBaseProps extends Omit<SVGAttributes<SVGSVGElement>, "name" | "color"> {
  /** Nama ikon yang terdaftar di CUSTOM_ICON_REGISTRY */
  name?: CustomIconName;
  /** Override node SVG manual jika ingin merender path ad-hoc */
  iconNode?: readonly IconNodeElement[];
  /** Ukuran lebar & tinggi SVG dalam px (default: 24, dapat ditimpa class Tailwind w-* h-*) */
  size?: number | string;
  /** Warna stroke SVG (default: currentColor) */
  color?: string;
  /** Ketebalan garis stroke (default: 2, sama dengan Lucide) */
  strokeWidth?: number | string;
  /** Pertahankan ketebalan stroke absolut terhadap ukuran ikon */
  absoluteStrokeWidth?: boolean;
  /** Class Tailwind / CSS custom */
  class?: string;
}

export type CustomIconProps = Omit<CustomIconBaseProps, "name" | "iconNode">;

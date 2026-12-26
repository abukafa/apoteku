<script lang="ts">
  export interface ChartPoint {
    label: string;
    value: number;
  }

  interface Props {
    title: string;
    subtitle?: string;
    unit?: string;
    currentValue: number | string;
    peakLabel?: string;
    color?: "indigo" | "emerald" | "amber" | "sky" | "rose";
    maxDomain?: number;
    points: ChartPoint[];
  }

  let {
    title,
    subtitle = "",
    unit = "%",
    currentValue,
    peakLabel = "",
    color = "indigo",
    maxDomain = 100,
    points = []
  }: Props = $props();

  const PALETTE: Record<string, { stroke: string; fill: string; badge: string }> = {
    indigo: { stroke: "#4F46E5", fill: "#6366F1", badge: "bg-indigo-50 text-indigo-700 border-indigo-200" },
    emerald: { stroke: "#059669", fill: "#10B981", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    amber: { stroke: "#D97706", fill: "#F59E0B", badge: "bg-amber-50 text-amber-700 border-amber-200" },
    sky: { stroke: "#0284C7", fill: "#0EA5E9", badge: "bg-sky-50 text-sky-700 border-sky-200" },
    rose: { stroke: "#E11D48", fill: "#F43F5E", badge: "bg-rose-50 text-rose-700 border-rose-200" }
  };

  const theme = $derived(PALETTE[color] || PALETTE.indigo);
  const gradId = $derived(`tm-grad-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${color}`);

  let hoverIdx = $state<number | null>(null);

  const W = 400;
  const H = 128;
  const PAD_TOP = 10;
  const PAD_BOTTOM = 10;

  const computed = $derived.by(() => {
    const safePts = points.length >= 2 ? points : [{ label: "-", value: 0 }, { label: "-", value: 0 }];
    const effectiveMax = Math.max(
      maxDomain > 0 ? maxDomain : 10,
      ...safePts.map((p) => Number(p.value || 0))
    );
    const usableH = H - PAD_TOP - PAD_BOTTOM;

    const coords = safePts.map((p, idx) => {
      const x = (idx / Math.max(1, safePts.length - 1)) * W;
      const ratio = Math.min(1, Math.max(0, Number(p.value || 0) / effectiveMax));
      const y = PAD_TOP + (1 - ratio) * usableH;
      return {
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        label: p.label,
        value: Number(p.value || 0)
      };
    });

    const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");
    const areaPath = `${linePath} L ${W} ${H} L 0 ${H} Z`;
    const peak = Math.max(...coords.map((c) => c.value));
    const avg = Math.round(coords.reduce((s, c) => s + c.value, 0) / Math.max(1, coords.length));

    return { coords, linePath, areaPath, effectiveMax, peak, avg };
  });

  const hoveredPoint = $derived(
    hoverIdx !== null && computed.coords[hoverIdx] ? computed.coords[hoverIdx] : null
  );
</script>

<div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm flex flex-col gap-2.5 sm:gap-3">
  <div class="flex items-start justify-between gap-2">
    <div class="min-w-0">
      <h3 class="text-xs sm:text-sm font-bold text-slate-900 truncate">{title}</h3>
      {#if subtitle}
        <p class="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 line-clamp-1">{subtitle}</p>
      {/if}
    </div>
    <span class="px-2 sm:px-2.5 py-0.5 rounded-lg text-[11px] sm:text-xs font-black font-mono border shrink-0 {theme.badge}">
      {currentValue}{unit}
    </span>
  </div>

  <!-- Task Manager Style Grid + SVG Area Chart -->
  <div
    class="relative rounded-lg bg-slate-950/[0.025] border border-slate-200/80 p-2 overflow-hidden"
    onmouseleave={() => (hoverIdx = null)}
    role="img"
    aria-label={title}
  >
    <svg viewBox="0 0 {W} {H}" class="w-full h-24 sm:h-32 overflow-visible select-none">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color={theme.fill} stop-opacity="0.34" />
          <stop offset="100%" stop-color={theme.fill} stop-opacity="0.03" />
        </linearGradient>
      </defs>

      <!-- Horizontal Task Manager Grid Lines -->
      {#each [0.25, 0.5, 0.75] as frac}
        {@const gy = PAD_TOP + frac * (H - PAD_TOP - PAD_BOTTOM)}
        <line x1="0" y1={gy} x2={W} y2={gy} stroke="#CBD5E1" stroke-width="0.7" stroke-dasharray="3 3" />
      {/each}
      <!-- Vertical Grid Lines -->
      {#each [0.2, 0.4, 0.6, 0.8] as vfrac}
        {@const gx = vfrac * W}
        <line x1={gx} y1="0" x2={gx} y2={H} stroke="#E2E8F0" stroke-width="0.6" />
      {/each}

      <path d={computed.areaPath} fill="url(#{gradId})" />
      <path d={computed.linePath} fill="none" stroke={theme.stroke} stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />

      {#if hoveredPoint}
        <line x1={hoveredPoint.x} y1="0" x2={hoveredPoint.x} y2={H} stroke={theme.stroke} stroke-width="1" stroke-dasharray="2 2" />
        <circle cx={hoveredPoint.x} cy={hoveredPoint.y} r="4" fill="#FFFFFF" stroke={theme.stroke} stroke-width="2.2" />
      {/if}

      <!-- Invisible hit targets per point -->
      {#each computed.coords as pt, idx}
        {@const sliceW = W / Math.max(1, computed.coords.length)}
        <rect
          role="presentation"
          x={Math.max(0, pt.x - sliceW / 2)}
          y="0"
          width={sliceW}
          height={H}
          fill="transparent"
          onmouseenter={() => (hoverIdx = idx)}
        />
      {/each}
    </svg>

    {#if hoveredPoint}
      <div class="absolute top-2 right-2 px-2 py-1 rounded bg-slate-900/90 text-white text-[10px] font-mono shadow-xs pointer-events-none">
        {hoveredPoint.label} • <strong>{hoveredPoint.value}{unit}</strong>
      </div>
    {/if}
  </div>

  <div class="flex items-center justify-between text-[11px] text-slate-500">
    <span>Rata-rata: <strong class="text-slate-700 font-mono">{computed.avg}{unit}</strong></span>
    <span>Puncak: <strong class="text-slate-700 font-mono">{peakLabel || `${computed.peak}${unit}`}</strong></span>
  </div>
</div>

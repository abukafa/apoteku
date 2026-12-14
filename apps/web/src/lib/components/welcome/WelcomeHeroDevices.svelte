<script lang="ts">
  import {
    BarChart3,
    CheckCircle2,
    LayoutDashboard,
    Monitor,
    Package,
    PieChart,
    ShoppingBag,
    TrendingUp,
    Users
  } from "lucide-svelte";
</script>

<div class="relative mx-auto w-full max-w-[580px] pt-4 pb-6 px-2 sm:px-4 select-none">
  <!-- Soft Brand Accent Shape Behind Devices (Matching Mockup Composition) -->
  <div class="absolute right-0 bottom-0 w-[86%] h-[78%] rounded-3xl bg-gradient-to-br from-[#e0ebff] via-[#f0f5ff] to-[#1d63d8]/15 border border-[#e0ebff] -z-10"></div>
  <div class="absolute right-0 bottom-0 w-44 h-44 rounded-tl-[64px] rounded-br-3xl bg-gradient-to-tl from-[#023075] to-[#1d63d8] opacity-90 -z-10"></div>

  <!-- Floating Mini Icon Badges (Like Mockup) -->
  <div class="hidden sm:flex absolute -top-1 left-12 w-10 h-10 rounded-xl bg-white shadow-lg border border-slate-100 items-center justify-center text-[#1d63d8] z-20">
    <PieChart class="w-5 h-5" />
  </div>
  <div class="hidden sm:flex absolute top-2 right-6 w-10 h-10 rounded-xl bg-white shadow-lg border border-slate-100 items-center justify-center text-[#10b981] z-20">
    <TrendingUp class="w-5 h-5" />
  </div>
  <div class="hidden sm:flex absolute top-28 -left-2 w-9 h-9 rounded-xl bg-white shadow-md border border-slate-100 items-center justify-center text-[#0b409c] z-20">
    <Package class="w-4 h-4" />
  </div>
  <div class="hidden sm:flex absolute bottom-10 left-4 w-9 h-9 rounded-xl bg-white shadow-md border border-slate-100 items-center justify-center text-[#10b981] z-20">
    <CheckCircle2 class="w-4 h-4" />
  </div>
  <div class="hidden sm:flex absolute top-24 -right-1 w-9 h-9 rounded-xl bg-white shadow-md border border-slate-100 items-center justify-center text-[#df1c2d] z-20">
    <Users class="w-4 h-4" />
  </div>

  <!-- PRIMARY LAPTOP MOCKUP: APOTEKU DASHBOARD (/store) -->
  <div class="relative z-10 rounded-2xl bg-slate-900 p-2 sm:p-2.5 shadow-2xl border border-slate-700/80">
    <!-- Top Camera Dot -->
    <div class="flex items-center justify-center pb-1.5">
      <span class="w-1.5 h-1.5 rounded-full bg-slate-600"></span>
    </div>

    <!-- Screen Viewport -->
    <div class="rounded-xl overflow-hidden bg-[#f4f7fc] border border-slate-800 grid grid-cols-12 min-h-[265px] sm:min-h-[300px]">
      <!-- Mini Sidebar -->
      <div class="col-span-3 bg-gradient-to-b from-[#023075] via-[#17468c] to-[#2b5394] text-white p-2.5 flex flex-col justify-between">
        <div class="space-y-2.5">
          <div class="flex items-center gap-1.5 bg-white/95 rounded-lg px-2 py-1.5 shadow-xs">
            <img src="/img/apoteku-logo.png" alt="apoteku.id" class="w-4 h-4 object-contain" />
            <span class="text-[9px] font-black tracking-tight truncate">
              <span class="text-[#023075]">apoteku</span><span class="text-[#10b981]">.id</span>
            </span>
          </div>

          <div class="space-y-1 text-[8px] font-semibold">
            <div class="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-gradient-to-r from-[#df1c2d] to-[#073e92] text-white shadow-xs">
              <LayoutDashboard class="w-2.5 h-2.5 shrink-0" />
              <span class="truncate">Dashboard</span>
            </div>
            <div class="flex items-center gap-1.5 px-2 py-1 text-blue-100/85">
              <Monitor class="w-2.5 h-2.5 shrink-0" />
              <span class="truncate">Kasir POS</span>
            </div>
            <div class="flex items-center gap-1.5 px-2 py-1 text-blue-100/85">
              <Package class="w-2.5 h-2.5 shrink-0" />
              <span class="truncate">Stok FEFO</span>
            </div>
            <div class="flex items-center gap-1.5 px-2 py-1 text-blue-100/85">
              <ShoppingBag class="w-2.5 h-2.5 shrink-0" />
              <span class="truncate">Pembelian PBF</span>
            </div>
            <div class="flex items-center gap-1.5 px-2 py-1 text-blue-100/85">
              <BarChart3 class="w-2.5 h-2.5 shrink-0" />
              <span class="truncate">SIPNAP</span>
            </div>
          </div>
        </div>

        <div class="text-[7px] text-emerald-300 font-bold flex items-center gap-1 px-1">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
          <span>Sync Online</span>
        </div>
      </div>

      <!-- Mini Dashboard Body -->
      <div class="col-span-9 p-3 space-y-2.5">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-[10px] font-black text-[#023075]">Dashboard Store Apotek</div>
            <div class="text-[8px] text-slate-400">Ringkasan Penjualan &amp; Stok Real-Time</div>
          </div>
          <span class="px-2 py-0.5 rounded-full bg-[#e6f4fa] text-[#0077b6] text-[8px] font-bold">
            Pusat
          </span>
        </div>

        <!-- 3 KPI Mini Cards -->
        <div class="grid grid-cols-3 gap-2">
          <div class="bg-white rounded-lg p-2 border border-slate-100 shadow-2xs">
            <div class="text-[7px] text-slate-400 font-semibold">Omzet Hari Ini</div>
            <div class="text-[11px] font-black text-[#023075] mt-0.5">Rp 14,8 Jt</div>
            <div class="text-[7px] font-bold text-[#10b981]">+18.4%</div>
          </div>
          <div class="bg-white rounded-lg p-2 border border-slate-100 shadow-2xs">
            <div class="text-[7px] text-slate-400 font-semibold">Transaksi</div>
            <div class="text-[11px] font-black text-slate-900 mt-0.5">128</div>
            <div class="text-[7px] font-bold text-[#1d63d8]">Shift Pagi</div>
          </div>
          <div class="bg-white rounded-lg p-2 border border-slate-100 shadow-2xs">
            <div class="text-[7px] text-slate-400 font-semibold">Stok Menipis</div>
            <div class="text-[11px] font-black text-[#df1c2d] mt-0.5">6 Item</div>
            <div class="text-[7px] font-bold text-amber-600">Perlu SP</div>
          </div>
        </div>

        <!-- Chart + Recent Table Mini -->
        <div class="grid grid-cols-12 gap-2">
          <div class="col-span-5 bg-white rounded-lg p-2 border border-slate-100">
            <div class="text-[8px] font-bold text-slate-700 mb-1.5">Tren 7 Hari</div>
            <div class="flex items-end gap-1 h-16 pt-2">
              <div class="flex-1 bg-[#e0ebff] rounded-t h-[45%]"></div>
              <div class="flex-1 bg-[#e0ebff] rounded-t h-[65%]"></div>
              <div class="flex-1 bg-[#1d63d8]/60 rounded-t h-[55%]"></div>
              <div class="flex-1 bg-[#1d63d8] rounded-t h-[82%]"></div>
              <div class="flex-1 bg-[#10b981] rounded-t h-[95%]"></div>
            </div>
          </div>
          <div class="col-span-7 bg-white rounded-lg p-2 border border-slate-100 space-y-1">
            <div class="text-[8px] font-bold text-slate-700">Transaksi Terbaru</div>
            <div class="flex justify-between text-[7px] py-1 border-b border-slate-50">
              <span class="font-semibold text-slate-700">Amoxicillin 500mg</span>
              <span class="font-mono font-bold text-[#10b981]">Rp 42.500</span>
            </div>
            <div class="flex justify-between text-[7px] py-1 border-b border-slate-50">
              <span class="font-semibold text-slate-700">Racikan Kapsul Batuk</span>
              <span class="font-mono font-bold text-[#1d63d8]">Rp 85.000</span>
            </div>
            <div class="flex justify-between text-[7px] py-1">
              <span class="font-semibold text-slate-700">Amlodipine 10mg</span>
              <span class="font-mono font-bold text-slate-700">Rp 33.000</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Laptop Base Lip -->
  <div class="mx-auto w-[92%] h-2.5 bg-gradient-to-b from-slate-300 to-slate-400 rounded-b-xl shadow-md"></div>

  <!-- OVERLAPPING TABLET/MOBILE MOCKUP: KASIR POS & FEFO -->
  <div class="hidden sm:block absolute -right-2 -bottom-1 z-20 w-[205px] rounded-2xl bg-slate-900 p-1.5 shadow-2xl border border-slate-700">
    <div class="bg-white rounded-xl overflow-hidden p-2.5 space-y-2">
      <div class="flex items-center justify-between border-b border-slate-100 pb-1.5">
        <div>
          <div class="text-[9px] font-black text-[#023075]">Terminal Kasir POS</div>
          <div class="text-[7px] font-mono text-slate-400">OFFLINE-FIRST &bull; FEFO</div>
        </div>
        <span class="px-1.5 py-0.5 rounded bg-emerald-50 text-[#10b981] text-[7px] font-bold">
          Shift Aktif
        </span>
      </div>

      <div class="space-y-1.5 text-[8px]">
        <div class="p-1.5 rounded-lg bg-[#f8fafc] border border-slate-100 flex justify-between items-center">
          <div>
            <div class="font-bold text-slate-800">Paracetamol 500mg</div>
            <div class="text-[7px] text-[#0077b6] font-mono">Batch PCT25A &bull; ED 08/27</div>
          </div>
          <span class="font-mono font-bold text-slate-900">12rb</span>
        </div>
        <div class="p-1.5 rounded-lg bg-[#f8fafc] border border-slate-100 flex justify-between items-center">
          <div>
            <div class="font-bold text-slate-800">Cefixime 100mg</div>
            <div class="text-[7px] text-[#0077b6] font-mono">Batch CFX24H &bull; ED 05/27</div>
          </div>
          <span class="font-mono font-bold text-slate-900">38rb</span>
        </div>
      </div>

      <div class="pt-1.5 border-t border-slate-100 flex items-center justify-between">
        <span class="text-[8px] font-bold text-slate-500">Total Bayar</span>
        <span class="text-[11px] font-black font-mono text-[#df1c2d]">Rp 50.000</span>
      </div>
      <div class="w-full py-1.5 rounded-lg bg-gradient-to-r from-[#0b409c] to-[#1d63d8] text-white text-center text-[8px] font-bold">
        Bayar &amp; Cetak Struk (F12)
      </div>
    </div>
  </div>
</div>

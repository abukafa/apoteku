<script lang="ts">
  import {
    RefreshCw,
    CheckCircle2,
    Stethoscope,
    Search,
    Truck
  } from "lucide-svelte";
  import type { PriceTier, CartItem } from "../types";
  import { MODE_CONFIG } from "../utils";

  let {
    currentInvoiceNo = "",
    isAutosaving = false,
    lastAutosavedAt = "",
    showModeBar = $bindable(false),
    customerTypeDropdown = "general",
    liveDate = "",
    branchLocations = [],
    selectedLocationId = $bindable(""),
    prescriptionNo = $bindable(""),
    prescriptionNoInputEl = $bindable(null),
    doctorName = "",
    doctorSelectBtnEl = $bindable(null),
    patientName = $bindable(""),
    patientInputEl = $bindable(null),
    customerSelectBtnEl = $bindable(null),
    isPrescriptionMissing = false,
    isDoctorMissing = false,
    isPatientMissing = false,
    isDeliveryPhoneMissing = false,
    isDeliveryAddressMissing = false,
    deliveryRecipientPhone = $bindable(""),
    deliveryAddress = $bindable(""),
    deliveryPhoneInputEl = $bindable(null),
    deliveryAddressInputEl = $bindable(null),
    cart = [],
    shippingCost = 0,
    courierName = "",
    isDisplayKembali = false,
    changeAmount = 0,
    grandTotal = 0,
    selectedPaymentMethod = "CASH",
    onOpenDoctorModal,
    onOpenCustomerModal,
    onOpenShippingModal
  }: {
    currentInvoiceNo?: string;
    isAutosaving?: boolean;
    lastAutosavedAt?: string;
    showModeBar?: boolean;
    customerTypeDropdown?: PriceTier;
    liveDate?: string;
    branchLocations?: { id: string; name: string }[];
    selectedLocationId?: string;
    prescriptionNo?: string;
    prescriptionNoInputEl?: HTMLInputElement | null;
    doctorName?: string;
    doctorSelectBtnEl?: HTMLButtonElement | null;
    patientName?: string;
    patientInputEl?: HTMLInputElement | null;
    customerSelectBtnEl?: HTMLButtonElement | null;
    isPrescriptionMissing?: boolean;
    isDoctorMissing?: boolean;
    isPatientMissing?: boolean;
    isDeliveryPhoneMissing?: boolean;
    isDeliveryAddressMissing?: boolean;
    deliveryRecipientPhone?: string;
    deliveryAddress?: string;
    deliveryPhoneInputEl?: HTMLInputElement | null;
    deliveryAddressInputEl?: HTMLInputElement | null;
    cart?: CartItem[];
    shippingCost?: number;
    courierName?: string;
    isDisplayKembali?: boolean;
    changeAmount?: number;
    grandTotal?: number;
    selectedPaymentMethod?: string;
    onOpenDoctorModal: () => void;
    onOpenCustomerModal: () => void;
    onOpenShippingModal: () => void;
  } = $props();
</script>

<!-- METADATA INFORMATION & HIGH-CONTRAST DIGITAL LED DISPLAY -->
<div class="bg-white rounded-xl p-3 border border-slate-200/90 shadow-2xs flex-shrink-0 grid grid-cols-12 gap-3 items-stretch {MODE_CONFIG[customerTypeDropdown].borderActive}">
  <!-- Col 1: Left Form Fields (Nomor Ref, Tanggal, No. Resep & Dokter, Pasien) -->
  <div class="col-span-12 md:col-span-6 space-y-1.5 text-xs border-r pr-5">
    <div class="grid grid-cols-12 gap-2 items-center">
      <label for="pos-ref-no" class="col-span-3 text-[11px] font-bold text-slate-600">Nomor Ref:</label>
      <div class="col-span-9 flex items-center gap-1.5">
        <input
          id="pos-ref-no"
          type="text"
          readonly
          value={currentInvoiceNo}
          class="flex-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-mono font-bold text-slate-800"
        />
        {#if isAutosaving}
          <span class="flex items-center gap-1 text-[10px] text-blue-700 bg-blue-50 px-2 py-1 rounded-lg border border-blue-200 font-medium shrink-0 animate-pulse" title="Menyimpan draft secara otomatis ke server">
            <RefreshCw class="w-2.5 h-2.5 animate-spin text-blue-600" />
            <span>Menyimpan...</span>
          </span>
        {:else if lastAutosavedAt && cart.length > 0}
          <span class="flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 font-medium shrink-0" title={`Draft tersimpan aman pada ${lastAutosavedAt}`}>
            <CheckCircle2 class="w-2.5 h-2.5 text-emerald-600" />
            <span>Draft Tersimpan</span>
          </span>
        {/if}
        <button
          type="button"
          onclick={() => (showModeBar = !showModeBar)}
          class="px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer hover:opacity-80 active:scale-95 transition-all flex items-center gap-1 {MODE_CONFIG[customerTypeDropdown].badgeBg}"
          title="Klik atau tekan Alt untuk menampilkan pilihan mode transaksi (Alt+1..5)"
        >
          <span>{MODE_CONFIG[customerTypeDropdown].shortName.toUpperCase()}</span>
          <kbd class="text-[8px] opacity-70 font-mono px-1 rounded bg-black/10">Alt</kbd>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-12 gap-2 items-center">
      <label for="pos-live-date" class="col-span-3 text-[11px] font-bold text-slate-600">Waktu:</label>
      <div class="col-span-9 flex items-center gap-1.5">
        <input
          id="pos-live-date"
          type="text"
          readonly
          value={liveDate}
          class="w-32 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-semibold text-slate-700"
        />
        <select
          id="pos-select-location"
          bind:value={selectedLocationId}
          class="w-full bg-white border border-slate-200 rounded-md px-2 py-1 text-xs font-semibold text-slate-800 focus:border-[#1d63d8] focus:outline-none"
        >
          {#each branchLocations as loc}
            <option value={loc.id}>{loc.name}</option>
          {/each}
        </select>
      </div>
    </div>

    <!-- No. Resep & Dokter Lookup (Highlighted saat Mode RESEP) -->
    <div class="grid grid-cols-12 gap-2 items-center">
      <label for="pos-prescription-no" class="col-span-3 text-[11px] font-bold text-slate-600">
        No. Resep/Dr:
      </label>
      <div class="col-span-9 flex items-center gap-1.5">
        <input
          id="pos-prescription-no"
          bind:this={prescriptionNoInputEl}
          type="text"
          bind:value={prescriptionNo}
          placeholder={customerTypeDropdown === "prescription" ? "No. Resep (Wajib)..." : "No. Resep..."}
          class="w-32 rounded-md px-2 py-1 text-xs text-slate-800 focus:outline-none transition-all {isPrescriptionMissing
            ? 'border-2 border-red-500 bg-red-50 text-red-900 font-bold placeholder:text-red-400 ring-1 ring-red-400'
            : customerTypeDropdown === 'prescription'
              ? 'border border-blue-400 font-bold bg-blue-50/30'
              : 'border border-slate-200 bg-white'}"
        />
        <button
          type="button"
          bind:this={doctorSelectBtnEl}
          onclick={onOpenDoctorModal}
          class="flex-1 px-2 py-1 rounded-md border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer {isDoctorMissing
            ? 'border-2 border-red-500 bg-red-50 hover:bg-red-100 text-red-700 ring-1 ring-red-400 font-bold'
            : customerTypeDropdown === 'prescription'
              ? 'bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-900'
              : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'}"
          title="Pilih Dokter Penulis Resep"
        >
          <span class="truncate">{doctorName ? (doctorName.toLowerCase().startsWith('dr') ? doctorName : `dr. ${doctorName}`) : "-- Pilih Dokter --"}</span>
          <Stethoscope class="w-3.5 h-3.5 {isDoctorMissing ? 'text-red-600' : 'text-blue-600'} shrink-0 ml-1" />
        </button>
      </div>
    </div>

    <!-- Pasien Lookup (Highlighted saat Mode MEMBER / RESEP / GROSIR) -->
    <div class="grid grid-cols-12 gap-2 items-center">
      <label for="pos-patient-input" class="col-span-3 text-[11px] font-bold text-slate-600">
        {customerTypeDropdown === "wholesale" ? "Faskes / Instansi:" : "Nama Pasien:"}
      </label>
      <div class="col-span-9 flex items-center gap-1.5">
        <input
          id="pos-patient-input"
          bind:this={patientInputEl}
          type="text"
          bind:value={patientName}
          placeholder={customerTypeDropdown === "prescription" ? "Nama Pasien (Wajib)..." : customerTypeDropdown === "wholesale" ? "Faskes / Instansi..." : "Nama Pasien..."}
          class="flex-1 rounded-md px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none transition-all {isPatientMissing
            ? 'border-2 border-red-500 bg-red-50 text-red-900 placeholder:text-red-400 ring-1 ring-red-400'
            : 'border border-slate-200 bg-white focus:border-[#1d63d8]'}"
        />
        <button
          type="button"
          bind:this={customerSelectBtnEl}
          onclick={onOpenCustomerModal}
          class="px-2 py-1 rounded-md text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer {isPatientMissing && (customerTypeDropdown === 'member' || customerTypeDropdown === 'wholesale' || customerTypeDropdown === 'delivery')
            ? 'bg-red-100 hover:bg-red-200 text-red-800 border-2 border-red-500 ring-2 ring-red-400 animate-pulse'
            : customerTypeDropdown === 'member'
              ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
              : customerTypeDropdown === 'wholesale'
                ? 'bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300'
                : customerTypeDropdown === 'delivery'
                  ? 'bg-orange-100 hover:bg-orange-200 text-orange-900 border border-orange-300'
                  : 'bg-blue-50 hover:bg-blue-100 text-[#0c2e7a] border border-blue-200'}"
          title="Pilih Pelanggan / Pasien (F8)"
        >
          <Search class="w-3.5 h-3.5 {isPatientMissing && (customerTypeDropdown === 'member' || customerTypeDropdown === 'wholesale' || customerTypeDropdown === 'delivery') ? 'text-red-700' : 'text-blue-600'}" />
          <span>F8</span>
        </button>
      </div>
    </div>
  </div>

  <!-- Col 2: Center Controls (Delivery Mode info & Ongkir button) -->
  <div class="{customerTypeDropdown === 'delivery' ? '' : 'hidden'} col-span-12 md:col-span-3 space-y-2 text-xs border-t md:border-t-0 px-2">
    {#if customerTypeDropdown === "delivery"}
      {@const ongkirItem = cart.find(i => i.sku === "SYS-ONGKIR" && !i.isVoided)}
      <div class="bg-orange-50/80 p-2.5 rounded-xl border border-orange-200 space-y-2 animate-fadeIn h-full flex flex-col justify-between">
        <div class="space-y-1.5">
          <input
            type="text"
            bind:this={deliveryPhoneInputEl}
            bind:value={deliveryRecipientPhone}
            placeholder="No. HP / WA Penerima (Wajib)..."
            class="w-full rounded-md px-2 py-1 text-[11px] transition-all {isDeliveryPhoneMissing
              ? 'border-2 border-red-500 bg-red-50 text-red-900 placeholder:text-red-400 ring-1 ring-red-400'
              : 'bg-white border border-orange-200'}"
          />
          <input
            type="text"
            bind:this={deliveryAddressInputEl}
            bind:value={deliveryAddress}
            placeholder="Alamat lengkap antar (Wajib)..."
            class="w-full rounded-md px-2 py-1 text-[11px] transition-all {isDeliveryAddressMissing
              ? 'border-2 border-red-500 bg-red-50 text-red-900 placeholder:text-red-400 ring-1 ring-red-400'
              : 'bg-white border border-orange-200'}"
          />
        </div>

        <div class="grid grid-cols-2 gap-1.5">
          <div class="flex items-center gap-1 text-[11px] text-orange-900 font-semibold ml-2">
            <span>Info Pengantaran</span>
          </div>
          <button
            type="button"
            onclick={onOpenShippingModal}
            class="w-full py-1 px-2 rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1 shadow-2xs cursor-pointer {ongkirItem || shippingCost > 0
              ? 'bg-orange-600 hover:bg-orange-700 text-white'
              : 'bg-white hover:bg-orange-100/80 border border-orange-300 text-orange-900'}"
            title="Atur Kurir dan Masukkan Biaya Ongkir ke Keranjang"
          >
            <Truck class="w-3.5 h-3.5" />
            <span class="truncate">{ongkirItem || shippingCost > 0 ? (courierName || "Ubah Ongkir") : "+ Ongkir / Kurir"}</span>
          </button>
        </div>
      </div>
    {/if}
  </div>

  <!-- Col 3: High-Contrast Big Digital LED Display -->
  <div class="col-span-12 {customerTypeDropdown === 'delivery' ? 'md:col-span-3' : 'md:col-span-6 pl-2'} flex flex-col justify-center">
    <div class="bg-[#071638] rounded-xl p-3 border border-slate-800 shadow-inner text-white flex flex-col justify-between h-full min-h-[95px]">
      <div class="flex items-center justify-between text-xs font-mono font-bold tracking-wider text-slate-300">
        <span>{isDisplayKembali ? "KEMBALIAN" : "TOTAL TAGIHAN"}</span>
        <span class="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
          {selectedPaymentMethod} &bull; {MODE_CONFIG[customerTypeDropdown].shortName}
        </span>
      </div>
      <div class={`text-right font-mono font-black tracking-tight text-3xl sm:text-4xl ${isDisplayKembali ? 'text-amber-600' : 'text-[#10b981]'} drop-shadow-[0_0_12px_rgba(16,185,129,0.4)]`}>
        {isDisplayKembali
          ? changeAmount.toLocaleString("id-ID")
          : grandTotal.toLocaleString("id-ID")}
      </div>
    </div>
  </div>
</div>

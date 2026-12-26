<script lang="ts">
  import { onMount } from "svelte";
  import {
    ALL_ROLES,
    ROLE_LABELS,
    ROLE_PERMISSIONS,
    PERMISSION_DEFINITIONS,
    EXPLICIT_GRANT_PERMISSIONS,
    setRolePermissionOverrides,
    type PermissionKey,
    type UserRole
  } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { Check, Lock, ShieldAlert, Search, Save, RotateCcw, Pencil, X } from "lucide-svelte";

  let categoryFilter = $state("ALL");
  let riskFilter = $state("ALL");
  let search = $state("");

  let isLoading = $state(true);
  let isEditing = $state(false);
  let isSaving = $state(false);

  let defaultsMap = $state<Record<string, readonly string[]>>({ ...ROLE_PERMISSIONS });
  let savedOverrides = $state<Record<string, string[]>>({});
  let draftMatrix = $state<Record<string, string[]>>({});

  const categoryOptions = $derived.by(() => {
    const map = new Map<string, string>();
    for (const def of PERMISSION_DEFINITIONS) {
      if (!map.has(def.category)) map.set(def.category, def.categoryLabel);
    }
    return [
      { value: "ALL", label: "Semua Kategori Izin" },
      ...Array.from(map.entries()).map(([value, label]) => ({ value, label }))
    ];
  });

  const riskOptions = [
    { value: "ALL", label: "Semua Tingkat Risiko" },
    { value: "HIGH_RISK", label: "Risiko Tinggi (High Risk)" },
    { value: "EXPLICIT_GRANT", label: "Wajib Centang Custom (Explicit Grant)" },
    { value: "NON_DELEGABLE", label: "Khusus Owner / Superadmin" }
  ];

  const filteredPermissions = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return PERMISSION_DEFINITIONS.filter((def) => {
      if (categoryFilter !== "ALL" && def.category !== categoryFilter) return false;
      if (riskFilter === "HIGH_RISK" && !def.isHighRisk) return false;
      if (riskFilter === "EXPLICIT_GRANT" && !EXPLICIT_GRANT_PERMISSIONS.includes(def.key)) return false;
      if (riskFilter === "NON_DELEGABLE" && !def.nonDelegable) return false;
      if (q) {
        const hay = `${def.key} ${def.label} ${def.description} ${def.categoryLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  const customizedRolesCount = $derived(Object.keys(savedOverrides).length);

  async function loadMatrix() {
    isLoading = true;
    try {
      const res = await api.console.getRbacMatrix();
      if (res.success && res.data) {
        defaultsMap = res.data.defaults || { ...ROLE_PERMISSIONS };
        savedOverrides = res.data.overrides || {};
        draftMatrix = structuredClone(res.data.effective || {});
        setRolePermissionOverrides(savedOverrides);
      } else {
        alertStore.toast(res.error || "Gagal memuat matriks RBAC.", "danger");
      }
    } catch (err: any) {
      alertStore.toast(err?.message || "Gagal memuat matriks RBAC.", "danger");
    } finally {
      isLoading = false;
    }
  }

  function roleHasPerm(role: UserRole, key: PermissionKey): boolean {
    if (EXPLICIT_GRANT_PERMISSIONS.includes(key)) return false;
    const perms = draftMatrix[role] || [];
    return perms.includes("*") || perms.includes(key);
  }

  function isCellLocked(role: UserRole, key: PermissionKey): boolean {
    if (role === "SUPERADMIN") return true;
    if (EXPLICIT_GRANT_PERMISSIONS.includes(key)) return true;
    if (key === "console:platform:manage") return true;
    return false;
  }

  function isCellModifiedFromDefault(role: UserRole, key: PermissionKey): boolean {
    if (role === "SUPERADMIN" || EXPLICIT_GRANT_PERMISSIONS.includes(key)) return false;
    const defList = defaultsMap[role] || [];
    const defaultHas = defList.includes("*") || defList.includes(key);
    return defaultHas !== roleHasPerm(role, key);
  }

  function toggleCell(role: UserRole, key: PermissionKey) {
    if (!isEditing || isCellLocked(role, key)) return;
    const current = [...(draftMatrix[role] || [])];
    const idx = current.indexOf(key);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(key);
    }
    draftMatrix = { ...draftMatrix, [role]: current };
  }

  async function handleSave() {
    isSaving = true;
    try {
      const overridesPayload: Record<string, string[]> = {};
      for (const r of ALL_ROLES) {
        if (r === "SUPERADMIN") continue;
        overridesPayload[r] = [...(draftMatrix[r] || [])];
      }
      const res = await api.console.updateRbacMatrix(overridesPayload);
      if (res.success && res.data) {
        savedOverrides = res.data.overrides || {};
        draftMatrix = structuredClone(res.data.effective || {});
        setRolePermissionOverrides(savedOverrides);
        isEditing = false;
        alertStore.toast("Standar matriks RBAC kustom berhasil disimpan & diterapkan.", "success");
      } else {
        alertStore.toast(res.error || "Gagal menyimpan matriks RBAC.", "danger");
      }
    } catch (err: any) {
      alertStore.toast(err?.message || "Gagal menyimpan matriks RBAC.", "danger");
    } finally {
      isSaving = false;
    }
  }

  async function handleReset(role?: UserRole) {
    isSaving = true;
    try {
      const res = await api.console.resetRbacMatrix(role);
      if (res.success && res.data) {
        savedOverrides = res.data.overrides || {};
        draftMatrix = structuredClone(res.data.effective || {});
        setRolePermissionOverrides(savedOverrides);
        alertStore.toast(
          role ? `Role ${role} dikembalikan ke standar default.` : "Seluruh matriks RBAC dikembalikan ke standar default.",
          "success"
        );
      } else {
        alertStore.toast(res.error || "Gagal mereset matriks RBAC.", "danger");
      }
    } catch (err: any) {
      alertStore.toast(err?.message || "Gagal mereset matriks RBAC.", "danger");
    } finally {
      isSaving = false;
    }
  }

  function cancelEdit() {
    isEditing = false;
    loadMatrix();
  }

  onMount(() => {
    loadMatrix();
  });
</script>

<div class="space-y-4">
  <!-- Action & Info Bar -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-3.5 sm:p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
    <div class="text-xs text-slate-600 space-y-0.5 min-w-0">
      <div class="font-bold text-slate-900 flex flex-wrap items-center gap-1.5 sm:gap-2">
        <span>Matriks RBAC Core</span>
        {#if customizedRolesCount > 0}
          <span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
            {customizedRolesCount} Kustom
          </span>
        {:else}
          <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
            Default
          </span>
        {/if}
      </div>
      <p class="text-[11px] text-slate-500 line-clamp-2 sm:line-clamp-none">
        Perubahan disimpan sebagai override aktif di RBAC Engine (berlaku untuk seluruh tenant).
        Izin <code>inventory:adjust</code> &amp; <code>SUPERADMIN</code> tetap terkunci demi keamanan.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
      {#if isEditing}
        <button
          type="button"
          onclick={cancelEdit}
          disabled={isSaving}
          class="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
        >
          <X class="w-3.5 h-3.5" />
          <span>Batal</span>
        </button>
        <button
          type="button"
          onclick={handleSave}
          disabled={isSaving}
          class="inline-flex items-center gap-1.5 h-8 px-3 sm:px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
        >
          <Save class="w-3.5 h-3.5" />
          {#if isSaving}
            <span>Simpan...</span>
          {:else}
            <span class="sm:hidden">Simpan</span>
            <span class="hidden sm:inline">Simpan Matriks RBAC</span>
          {/if}
        </button>
      {:else}
        {#if customizedRolesCount > 0}
          <button
            type="button"
            onclick={() => handleReset()}
            disabled={isSaving}
            class="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold"
          >
            <RotateCcw class="w-3.5 h-3.5" />
            <span class="sm:hidden">Reset</span>
            <span class="hidden sm:inline">Reset Semua ke Default</span>
          </button>
        {/if}
        <button
          type="button"
          onclick={() => (isEditing = true)}
          class="inline-flex items-center gap-1.5 h-8 px-3 sm:px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
        >
          <Pencil class="w-3.5 h-3.5" />
          <span class="sm:hidden">Edit</span>
          <span class="hidden sm:inline">Mode Edit Matriks</span>
        </button>
      {/if}
    </div>
  </div>

  <!-- Filter Bar -->
  <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm flex flex-wrap items-center gap-2.5 sm:gap-3">
    <div class="relative w-full sm:flex-1 sm:min-w-[220px]">
      <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        type="text"
        bind:value={search}
        placeholder="Cari kunci izin..."
        class="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
      />
    </div>
    <div class="w-full sm:w-56">
      <Select bind:value={categoryFilter} options={categoryOptions} size="sm" variant="white" />
    </div>
    <div class="w-full sm:w-60">
      <Select bind:value={riskFilter} options={riskOptions} size="sm" variant="white" />
    </div>
    <div class="text-xs text-slate-500 font-medium ml-auto">
      <span class="font-bold text-slate-900">{filteredPermissions.length}</span>/{PERMISSION_DEFINITIONS.length} izin
    </div>
  </div>

  <!-- Matrix Table -->
  <div class="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
    <div class="overflow-x-auto">
      <table class="w-full text-xs text-left">
        <thead class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
          <tr>
            <th class="sticky left-0 z-10 bg-slate-50 px-3 sm:px-4 py-3 min-w-[165px] sm:min-w-[260px] shadow-[1px_0_0_#e2e8f0]">Permission</th>
            {#each ALL_ROLES as r (r)}
              <th class="px-2 sm:px-2.5 py-3 text-center whitespace-nowrap text-[10px] sm:text-[11px]" title={ROLE_LABELS[r]}>
                <div class="flex flex-col items-center gap-0.5">
                  <span>{r}</span>
                  {#if savedOverrides[r]}
                    <button
                      type="button"
                      onclick={() => handleReset(r)}
                      title="Klik untuk reset role ini ke default"
                      class="px-1.5 py-0.2 rounded bg-amber-100 hover:bg-amber-200 text-amber-800 text-[9px] font-bold normal-case"
                    >
                      Kustom ↺
                    </button>
                  {/if}
                </div>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          {#if isLoading}
            <tr>
              <td colspan={ALL_ROLES.length + 1} class="px-4 py-8 text-center text-slate-400">
                Memuat matriks RBAC...
              </td>
            </tr>
          {:else}
            {#each filteredPermissions as def (def.key)}
              {@const isExplicit = EXPLICIT_GRANT_PERMISSIONS.includes(def.key)}
              <tr class="hover:bg-slate-50/70">
                <td class="sticky left-0 z-10 bg-white px-3 sm:px-4 py-2.5 align-top shadow-[1px_0_0_#f1f5f9]">
                  <div class="flex flex-wrap items-center gap-1">
                    <code class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[10px] sm:text-[11px] font-semibold break-all">
                      {def.key}
                    </code>
                    {#if def.isHighRisk}
                      <span class="inline-flex items-center gap-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[9px] font-bold">
                        <ShieldAlert class="w-2.5 h-2.5" /> <span class="sm:hidden">RISK</span><span class="hidden sm:inline">HIGH RISK</span>
                      </span>
                    {/if}
                    {#if isExplicit}
                      <span class="inline-flex items-center gap-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-bold">
                        <Lock class="w-2.5 h-2.5" /> <span class="sm:hidden">EXPLICIT</span><span class="hidden sm:inline">EXPLICIT GRANT</span>
                      </span>
                    {/if}
                    {#if def.nonDelegable}
                      <span class="hidden sm:inline-block px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold">
                        NON-DELEGABLE
                      </span>
                    {/if}
                  </div>
                  <div class="font-semibold text-slate-800 mt-1 text-[11px] sm:text-xs line-clamp-1 sm:line-clamp-none">{def.label}</div>
                  <div class="hidden sm:block text-[11px] text-slate-500">{def.description}</div>
                </td>
                {#each ALL_ROLES as r (r)}
                  {@const allowed = roleHasPerm(r, def.key)}
                  {@const locked = isCellLocked(r, def.key)}
                  {@const modified = isCellModifiedFromDefault(r, def.key)}
                  <td class="px-2.5 py-2.5 text-center align-middle {modified ? 'bg-amber-50/60' : ''}">
                    {#if isEditing && !locked}
                      <input
                        type="checkbox"
                        checked={allowed}
                        onchange={() => toggleCell(r, def.key)}
                        class="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                    {:else if allowed}
                      <span
                        class="inline-flex items-center justify-center w-5 h-5 rounded-full {modified
                          ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                          : 'bg-emerald-100 text-emerald-700'}"
                        title={locked ? "Terkunci oleh kebijakan keamanan" : modified ? "Dikustom dari standar default" : "Aktif"}
                      >
                        <Check class="w-3.5 h-3.5" />
                      </span>
                    {:else}
                      <span class={modified ? "text-amber-600 font-bold" : "text-slate-300"} title={modified ? "Dinonaktifkan dari default" : ""}>
                        —
                      </span>
                    {/if}
                  </td>
                {/each}
              </tr>
            {/each}
          {/if}
        </tbody>
      </table>
    </div>
  </div>
</div>

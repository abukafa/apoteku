<script lang="ts">
  import ModalPenyesuaianStok from "../modals/ModalPenyesuaianStok.svelte";
  import ModalTukarStok from "../modals/ModalTukarStok.svelte";
  import ModalQrOpname from "../modals/ModalQrOpname.svelte";
  import ModalTambahEditObat from "../modals/ModalTambahEditObat.svelte";

  let {
    // Open states (bindable)
    isOpnameModalOpen = $bindable(false),
    isStockSwapModalOpen = $bindable(false),
    isQrModalOpen = $bindable(false),
    isProductModalOpen = $bindable(false),

    // Shared data
    products = [],
    categories = [],
    selectedBranchId = "1",
    canAdjust = false,
    canStockSwap = false,

    // Product modal
    editingProductId = null,
    selectedProductForEdit = null,

    // Opname & Swap modals
    initialOpnameProductId = "",
    initialSwapTargetProductId = "",

    // Callbacks
    onSaveProductSuccess,
    onSaveOpnameSuccess,
    onSaveStockSwapSuccess
  }: {
    isOpnameModalOpen?: boolean;
    isStockSwapModalOpen?: boolean;
    isQrModalOpen?: boolean;
    isProductModalOpen?: boolean;

    products: any[];
    categories: any[];
    selectedBranchId: string;
    canAdjust?: boolean;
    canStockSwap?: boolean;

    editingProductId?: string | null;
    selectedProductForEdit?: any | null;

    initialOpnameProductId?: string;
    initialSwapTargetProductId?: string;

    onSaveProductSuccess: (savedProduct: any, isEdit: boolean) => Promise<void>;
    onSaveOpnameSuccess: (res: any) => Promise<void>;
    onSaveStockSwapSuccess: (res: any) => Promise<void>;
  } = $props();
</script>

<ModalPenyesuaianStok
  bind:open={isOpnameModalOpen}
  {products}
  initialProductId={initialOpnameProductId}
  {selectedBranchId}
  {canAdjust}
  onSuccess={onSaveOpnameSuccess}
/>

<ModalTukarStok
  bind:open={isStockSwapModalOpen}
  {products}
  initialTargetProductId={initialSwapTargetProductId}
  {selectedBranchId}
  canAdjust={canStockSwap}
  onSuccess={onSaveStockSwapSuccess}
/>

<ModalQrOpname
  bind:open={isQrModalOpen}
  {selectedBranchId}
/>

<ModalTambahEditObat
  bind:open={isProductModalOpen}
  {editingProductId}
  product={selectedProductForEdit}
  {categories}
  {selectedBranchId}
  onSuccess={onSaveProductSuccess}
/>

<script lang="ts">
  import ModalPenyesuaianStok from "../modals/ModalPenyesuaianStok.svelte";
  import ModalQrOpname from "../modals/ModalQrOpname.svelte";
  import ModalTambahEditObat from "../modals/ModalTambahEditObat.svelte";

  let {
    // Open states (bindable)
    isOpnameModalOpen = $bindable(false),
    isQrModalOpen = $bindable(false),
    isProductModalOpen = $bindable(false),

    // Shared data
    products = [],
    categories = [],
    selectedBranchId = "1",
    canAdjust = true,

    // Product modal
    editingProductId = null,
    selectedProductForEdit = null,

    // Opname modal
    initialOpnameProductId = "",

    // Callbacks
    onSaveProductSuccess,
    onSaveOpnameSuccess
  }: {
    isOpnameModalOpen?: boolean;
    isQrModalOpen?: boolean;
    isProductModalOpen?: boolean;

    products: any[];
    categories: any[];
    selectedBranchId: string;
    canAdjust?: boolean;

    editingProductId?: string | null;
    selectedProductForEdit?: any | null;

    initialOpnameProductId?: string;

    onSaveProductSuccess: (savedProduct: any, isEdit: boolean) => Promise<void>;
    onSaveOpnameSuccess: (res: any) => Promise<void>;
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

<ModalQrOpname
  bind:open={isQrModalOpen}
/>

<ModalTambahEditObat
  bind:open={isProductModalOpen}
  {editingProductId}
  product={selectedProductForEdit}
  {categories}
  {selectedBranchId}
  onSuccess={onSaveProductSuccess}
/>

<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";
  import {
    formatNumberWithSeparator,
    sanitizeAndFormatNumberInput,
    parseFormattedNumber,
    clampNumericValue,
    computeFormattedCaretPosition
  } from "@apoteku/core";

  interface Props
    extends Omit<
      HTMLInputAttributes,
      "type" | "value" | "class" | "oninput" | "onchange" | "onkeydown" | "onfocus" | "onblur" | "min" | "max" | "step"
    > {
    /** Nilai angka murni (number) yang tersimpan di state & dikirim ke backend */
    value?: number;
    /** Pemisah ribuan custom (default: "."). Contoh: ".", ",", " ", "" */
    thousandSeparator?: string;
    /** Pemisah desimal custom (opsional; default "," jika thousandSeparator === ".", selain itu ".") */
    decimalSeparator?: string;
    /** Izinkan angka desimal (default: false) */
    allowDecimal?: boolean;
    /** Jumlah digit desimal maksimum saat allowDecimal = true (default: 2) */
    maxDecimals?: number;
    /** Izinkan angka negatif (default: false) */
    allowNegative?: boolean;
    /** Batas nilai minimum */
    min?: number;
    /** Batas nilai maksimum */
    max?: number;
    /** Kenaikan/penurunan saat menekan tombol ArrowUp / ArrowDown */
    step?: number;
    /** Nilai angka murni saat input dikosongkan (default: 0) */
    emptyValue?: number;
    /** Tampilkan teks "0" di dalam input saat nilai 0 (default: false — tampilkan placeholder "0" agar user bisa langsung mengetik) */
    showZero?: boolean;
    /** Placeholder default saat input kosong (default: "0") */
    placeholder?: string;
    /** Pilih seluruh teks otomatis saat fokus (default: false) */
    selectOnFocus?: boolean;
    /** Class Tailwind/CSS custom */
    class?: string;
    /** Referensi elemen <input> untuk kontrol fokus dari parent */
    inputEl?: HTMLInputElement | null;
    /** Callback saat nilai angka murni berubah (ketika mengetik / ArrowUp / ArrowDown) */
    oninput?: (value: number) => void;
    /** Callback saat nilai angka murni terkonfirmasi (saat blur / ArrowUp / ArrowDown) */
    onchange?: (value: number) => void;
    onkeydown?: (event: KeyboardEvent & { currentTarget: EventTarget & HTMLInputElement }) => void;
    onfocus?: (event: FocusEvent & { currentTarget: EventTarget & HTMLInputElement }) => void;
    onblur?: (event: FocusEvent & { currentTarget: EventTarget & HTMLInputElement }) => void;
  }

  let {
    value = $bindable(0),
    thousandSeparator = ".",
    decimalSeparator,
    allowDecimal = false,
    maxDecimals = 2,
    allowNegative = false,
    min,
    max,
    step,
    emptyValue = 0,
    showZero = false,
    placeholder = "0",
    selectOnFocus = false,
    class: className = "",
    inputEl = $bindable(null),
    disabled = false,
    readonly = false,
    oninput,
    onchange,
    onkeydown,
    onfocus,
    onblur,
    ...restProps
  }: Props = $props();

  let isFocused = $state(false);
  let displayValue = $state("");

  let formatOpts = $derived({
    thousandSeparator,
    decimalSeparator,
    allowDecimal,
    maxDecimals,
    allowNegative
  });

  function formatDisplay(num: number, opts = formatOpts): string {
    if (!showZero && num === 0) return "";
    return formatNumberWithSeparator(num, opts);
  }

  // Sinkronisasi tampilan saat nilai berubah dari luar atau saat opsi pemisah berubah
  $effect(() => {
    const opts = formatOpts;
    const currentNumeric =
      typeof value === "number" && Number.isFinite(value) ? value : emptyValue;

    if (!isFocused) {
      displayValue = formatDisplay(currentNumeric, opts);
      return;
    }

    const parsedCurrent = parseFormattedNumber(displayValue, opts);
    const effectiveCurrent = parsedCurrent === null ? emptyValue : parsedCurrent;
    if (effectiveCurrent !== currentNumeric) {
      displayValue = formatDisplay(currentNumeric, opts);
    }
  });

  function handleInput(event: Event & { currentTarget: EventTarget & HTMLInputElement }) {
    const input = event.currentTarget;
    const raw = input.value;
    const caretStart = input.selectionStart ?? raw.length;
    const rawBeforeCaret = raw.slice(0, caretStart);

    const { displayValue: sanitizedDisplay, numericValue } = sanitizeAndFormatNumberInput(
      raw,
      formatOpts
    );

    let nextDisplay = sanitizedDisplay;
    let nextNumeric: number;

    if (numericValue === null) {
      nextNumeric = clampNumericValue(emptyValue, min, max);
    } else {
      const clamped = clampNumericValue(numericValue, min, max);
      nextNumeric = clamped;
      // Jika kena batas atas yang melampaui nilai ketikan (mis. melebihi max),
      // sesuaikan tampilan agar selaras dengan nilai murni yang tersimpan.
      if (max !== undefined && numericValue > max) {
        nextDisplay = formatDisplay(clamped, formatOpts);
      }
    }

    // Jangan tampilkan angka "0" literal di dalam input (kecuali sedang mengetik desimal mis. "0," atau showZero = true)
    if (!showZero && nextNumeric === 0 && nextDisplay === "0") {
      nextDisplay = "";
    }

    displayValue = nextDisplay;
    if (input.value !== nextDisplay) {
      input.value = nextDisplay;
    }

    value = nextNumeric;

    const nextCaret = computeFormattedCaretPosition(rawBeforeCaret, nextDisplay, formatOpts);
    if (typeof input.setSelectionRange === "function") {
      try {
        input.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // Abaikan jika browser menolak setSelectionRange pada state tertentu
      }
    }

    oninput?.(nextNumeric);
  }

  function handleFocus(event: FocusEvent & { currentTarget: EventTarget & HTMLInputElement }) {
    isFocused = true;
    if (selectOnFocus) {
      event.currentTarget.select();
    }
    onfocus?.(event);
  }

  function handleBlur(event: FocusEvent & { currentTarget: EventTarget & HTMLInputElement }) {
    isFocused = false;
    const parsed = parseFormattedNumber(displayValue, formatOpts);
    const finalized = clampNumericValue(parsed === null ? emptyValue : parsed, min, max);
    value = finalized;
    displayValue = formatDisplay(finalized, formatOpts);
    onchange?.(finalized);
    onblur?.(event);
  }

  function handleKeydown(event: KeyboardEvent & { currentTarget: EventTarget & HTMLInputElement }) {
    if (!disabled && !readonly && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const delta = (step && step > 0 ? step : 1) * (event.key === "ArrowUp" ? 1 : -1);
      const base = typeof value === "number" && Number.isFinite(value) ? value : emptyValue;
      const nextNumeric = clampNumericValue(base + delta, min, max);
      value = nextNumeric;
      displayValue = formatDisplay(nextNumeric, formatOpts);
      oninput?.(nextNumeric);
      onchange?.(nextNumeric);
    }
    onkeydown?.(event);
  }
</script>

<input
  bind:this={inputEl}
  type="text"
  inputmode={allowDecimal ? "decimal" : "numeric"}
  autocomplete="off"
  data-number-input
  {placeholder}
  {disabled}
  {readonly}
  value={displayValue}
  oninput={handleInput}
  onfocus={handleFocus}
  onblur={handleBlur}
  onkeydown={handleKeydown}
  class={className}
  {...restProps}
/>

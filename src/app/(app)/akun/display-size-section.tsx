"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { DISPLAY_SIZES, DISPLAY_SIZE_LABEL, setDisplaySize, useDisplaySize, type DisplaySize } from "@/lib/display-size";
import { SectionCard } from "./section-card";

const OPTIONS = DISPLAY_SIZES.map((size) => ({ value: size, label: DISPLAY_SIZE_LABEL[size] }));

export function DisplaySizeSection() {
  const size = useDisplaySize();
  const toast = useToast();

  const choose = (next: DisplaySize) => {
    if (next === size) return;
    setDisplaySize(next);
    toast.success(`Ukuran tampilan: ${DISPLAY_SIZE_LABEL[next]}.`);
  };

  return (
    <SectionCard title="Tampilan">
      <SegmentedControl
        showLegend
        legend="Ukuran tampilan"
        hint="Mengatur besar tulisan dan tombol di perangkat ini saja."
        options={OPTIONS}
        value={size}
        onChange={choose}
      />
    </SectionCard>
  );
}

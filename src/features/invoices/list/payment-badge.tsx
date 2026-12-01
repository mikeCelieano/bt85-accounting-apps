import { Ban, CircleCheck, Clock, TriangleAlert, type LucideIcon } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui";
import type { InvoicePaymentStatus } from "@/lib/api";
import { PAYMENT_STATUS_LABEL } from "../labels";

const LOOK: Record<InvoicePaymentStatus, { tone: BadgeTone; icon: LucideIcon }> = {
  unpaid: { tone: "info", icon: Clock },
  overdue: { tone: "danger", icon: TriangleAlert },
  paid: { tone: "success", icon: CircleCheck },
  void: { tone: "neutral", icon: Ban },
};

/** Icon plus word, so the status never depends on colour alone. */
export function PaymentBadge({ status }: { status: InvoicePaymentStatus }) {
  const { tone, icon: Icon } = LOOK[status];
  return (
    <Badge tone={tone}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {PAYMENT_STATUS_LABEL[status]}
    </Badge>
  );
}

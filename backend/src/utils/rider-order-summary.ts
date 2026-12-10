export interface RiderOrderSummaryItem {
  name: string;
  quantity: number;
}

export interface RiderOrderSummaryInput {
  id: string;
  orderNo?: string | null;
  restaurantName?: string | null;
  items?: readonly RiderOrderSummaryItem[] | null;
  deliveryZone?: string | null;
  deliveryFee?: number | null;
}

export interface RiderOrderSummary {
  id: string;
  orderNo?: string;
  restaurantName?: string;
  items?: RiderOrderSummaryItem[];
  deliveryZone?: string;
  deliveryFee?: number;
}

export function toRiderOrderSummary(order: RiderOrderSummaryInput): RiderOrderSummary {
  const summary: RiderOrderSummary = { id: order.id };

  if (order.orderNo != null) summary.orderNo = order.orderNo;
  if (order.restaurantName != null) summary.restaurantName = order.restaurantName;
  if (order.items != null) {
    summary.items = order.items.map(({ name, quantity }) => ({ name, quantity }));
  }
  if (order.deliveryZone != null) summary.deliveryZone = order.deliveryZone;
  if (order.deliveryFee != null) summary.deliveryFee = order.deliveryFee;

  return summary;
}

import {
  DEFAULT_PARCEL,
  MAX_BOX_SIDE_CM,
  MAX_BOX_VOLUME_CM3,
  MAX_BOX_WEIGHT_G,
  MAX_UNITS,
} from "@/features/shipping/core/definitions/parcelLimits";
import { isParcel } from "@/features/shipping/core/rules/parcelBounds";
import type { Parcel, ShippingBox } from "@/features/shipping/core/types/shippingTypes";

// Puts units into boxes, each unit into the first box that still takes its weight and volume.
// A box is as long and as wide as its largest unit, and as high as the units' total volume needs.
export function packParcels(units: Parcel[]): ShippingBox[] {
  const boxes: { weight: number; volume: number; sides: number[] }[] = [];

  for (const unit of units) {
    const sides = [unit.length, unit.width, unit.height].sort((a, b) => b - a);
    const volume = sides[0] * sides[1] * sides[2];
    let box = boxes.find(
      (b) => b.weight + unit.weight <= MAX_BOX_WEIGHT_G && b.volume + volume <= MAX_BOX_VOLUME_CM3
    );
    if (!box) {
      box = { weight: 0, volume: 0, sides: [0, 0, 0] };
      boxes.push(box);
    }
    box.weight += unit.weight;
    box.volume += volume;
    box.sides = box.sides.map((side, i) => Math.max(side, sides[i]));
  }

  return boxes.map(({ weight, volume, sides }) => {
    let [length, width] = sides;
    // Higher than a courier takes at the normal price: two columns side by side, as often as needed.
    while (volume / (length * width) > MAX_BOX_SIDE_CM) {
      width *= 2;
      if (width > length) [length, width] = [width, length];
    }
    const height = Math.max(sides[2], Math.ceil(volume / (length * width)));
    return { weight: weight / 1000, length, width, height };
  });
}

interface BasketItem {
  productId: string;
  quantity: number;
}

interface ProductWithParcel {
  _id: string;
  parcel?: Parcel | null;
}

// The boxes for a basket. Throws a sentence for the buyer when the order is too big to pack.
export function calculatePackages(basketItems: BasketItem[], products: ProductWithParcel[]): ShippingBox[] {
  const units = basketItems.reduce((sum, item) => sum + item.quantity, 0);
  if (units > MAX_UNITS) {
    throw new Error(`One order can hold at most ${MAX_UNITS} items. Please lower a quantity in your basket.`);
  }

  const parcels = new Map(products.map((product) => [product._id, product.parcel]));
  return packParcels(
    basketItems.flatMap(({ productId, quantity }) => {
      const parcel = parcels.get(productId);
      if (isParcel(parcel)) return Array<Parcel>(quantity).fill(parcel);
      console.warn(`[PARCEL CALC] Product ${productId} has no usable parcel data, using DEFAULT_PARCEL`);
      return Array<Parcel>(quantity).fill(DEFAULT_PARCEL);
    })
  );
}

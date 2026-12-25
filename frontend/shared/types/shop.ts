import type { CourseCard, CourseColor, PublicUser, Theme } from './school';

/** Shapes of the shop: the kits and components on sale, and their orders. Prices are in cents. */

export const PRODUCT_CATEGORIES = ['kit', 'component'] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
export const PRODUCT_STATUSES = ['draft', 'public', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const ORDER_STATUSES = ['received', 'confirmed', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** One line of a kit. */
export interface KitLine { slug: string; count: number }

export interface Product {
  id: string;
  slug: string;
  name: string;
  name_fr: string;
  description: string;
  description_fr: string;
  category: ProductCategory;
  /** The part of the workshop it is (app/types/arduino.ts), which gives its picture; empty for a kit. */
  part: string;
  color: CourseColor;
  price: number;
  stock: number;
  /** What a kit holds. */
  contents: KitLine[];
  themes: Theme[];
}

export interface ProductDetail extends Product {
  /** The public courses it is useful for. */
  courses: CourseCard[];
}

export interface AdminProduct extends Product {
  status: ProductStatus;
  order: number;
}

export interface OrderLine {
  product: string;
  slug: string;
  name: string;
  name_fr: string;
  /** Of one piece, when it was ordered. */
  price: number;
  count: number;
}

export interface Delivery {
  name: string;
  phone: string;
  address: string;
  postal: string;
  city: string;
  country: string;
  note: string;
}

export interface Order {
  id: string;
  number: string;
  lines: OrderLine[];
  total: number;
  currency: string;
  status: OrderStatus;
  delivery: Delivery;
  created: string;
}

export interface AdminOrder extends Order {
  buyer: PublicUser & { email: string };
}

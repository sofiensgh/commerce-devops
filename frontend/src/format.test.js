import { describe, expect, test } from "vitest";
import {
  cartTotal,
  formatPrice,
  formatDate,
  toPayload,
  STATUS_LABELS,
} from "./format";
import { formatError, ApiError } from "./api";

describe("cartTotal", () => {
  test("calcule le total d'un panier", () => {
    const products = [
      { id: 1, price: 10 },
      { id: 2, price: 2.5 },
    ];
    expect(
      cartTotal(
        [
          { product_id: "1", quantity: "2" },
          { product_id: 2, quantity: 4 },
        ],
        products,
      ),
    ).toBe(30);
  });

  test("ignore les produits inconnus", () => {
    expect(cartTotal([{ product_id: 99, quantity: 1 }], [])).toBe(0);
  });
});

test("formatPrice affiche des dinars avec les millimes", () => {
  expect(formatPrice(12.345).replace(/\s/g, " ")).toBe("12,345 TND");
});

describe("toPayload", () => {
  const fields = [
    { name: "name", required: true },
    { name: "price", type: "number", required: true },
    { name: "category_id", type: "select-number" },
    { name: "description" },
  ];

  test("convertit les nombres et met null les champs optionnels vides", () => {
    expect(
      toPayload(
        { name: "A", price: "9.9", category_id: "", description: "" },
        fields,
      ),
    ).toEqual({ name: "A", price: 9.9, category_id: null, description: null });
  });
});

test("formatError détaille les erreurs de validation", () => {
  const err = new ApiError(400, "Données invalides", ["name est obligatoire"]);
  expect(formatError(err)).toBe("Données invalides : name est obligatoire");
});

test("tous les statuts ont un libellé", () => {
  expect(Object.keys(STATUS_LABELS)).toEqual([
    "PENDING",
    "PAID",
    "SHIPPED",
    "CANCELLED",
  ]);
});

test("formatDate affiche un tiret quand la date est vide", () => {
  expect(formatDate(null)).toBe("—");
});

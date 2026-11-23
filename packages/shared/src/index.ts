import { z } from "zod";
export type { Database, Json } from "./database.types";

export const accountTypeSchema = z.enum(["business", "natural_person"]);
export const companyRoleSchema = z.enum(["owner", "admin", "courier"]);

export type AccountType = z.infer<typeof accountTypeSchema>;
export type CompanyRole = z.infer<typeof companyRoleSchema>;

export const orderStatusSchema = z.enum([
  "pending",
  "picked_up",
  "in_transit",
  "delivered",
  "not_delivered",
  "cancelled",
]);

export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const orderContactSchema = z.object({
  customerName: z.string().trim().min(1, "Escribe el nombre del cliente."),
  customerPhone: z.string().trim().min(1, "Escribe el teléfono del cliente."),
  address: z.string().trim().min(1, "Escribe la dirección."),
  neighborhood: z.string().trim().optional(),
  city: z.string().trim().min(1, "Escribe la ciudad."),
  deliveryInstructions: z.string().trim().optional(),
  description: z.string().trim().min(1, "Describe el pedido."),
  amountToCollect: z.number().finite().min(0),
});

export const nonDeliveryReasonSchema = z.enum([
  "customer_unresponsive",
  "customer_absent",
  "wrong_address",
  "customer_rejected",
  "product_issue",
  "other",
]);

export const nonDeliveryInputSchema = z
  .object({
    reason: nonDeliveryReasonSchema,
    note: z.string().trim().optional(),
  })
  .superRefine((value, context) => {
    if (value.reason === "other" && !value.note) {
      context.addIssue({
        code: "custom",
        path: ["note"],
        message: "Agrega una observación cuando el motivo sea “Otro”.",
      });
    }
  });

export function getAccountExperience(
  accountType: AccountType,
  companyRole?: CompanyRole,
): "business_web" | "courier_mobile" | "personal_mobile" | "access_denied" {
  if (accountType === "natural_person") return "personal_mobile";
  if (companyRole === "owner" || companyRole === "admin") return "business_web";
  if (companyRole === "courier") return "courier_mobile";
  return "access_denied";
}
